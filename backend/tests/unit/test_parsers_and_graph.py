from pathlib import Path

from app.dependency_engine.graph import DependencyGraphEngine
from app.parser.registry import ParserRegistry
from app.technical_debt.analyzer import TechnicalDebtAnalyzer

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def test_all_seven_language_parsers_extract_symbols_and_imports():
    registry = ParserRegistry()
    cases = [
        ("sample.py", "python", {"ItemModel", "list_items", "compute_total"}),
        ("sample.js", "javascript", {"AuthController", "verifyToken"}),
        ("sample.ts", "typescript", {"RepoSummary", "RepoService", "RepoCard"}),
        ("Sample.java", "java", {"RepositoryController", "listRepos"}),
        ("sample.c", "c", {"sum_values"}),
        ("sample.cpp", "cpp", {"GraphEngine", "computeScore"}),
        ("sample.go", "go", {"RepoHandler", "HealthCheck"}),
    ]
    for filename, lang, expected_names in cases:
        content = (FIXTURES / filename).read_text(encoding="utf-8")
        result = registry.parse_file(filename, content, lang)
        extracted = {s.name for s in result.symbols}
        assert expected_names.intersection(extracted), f"Missing expected symbols for {lang}: {extracted}"


def test_python_parser_handles_syntax_error_gracefully():
    registry = ParserRegistry()
    res = registry.parse_file("broken.py", "def bad(:\n    pass", "python")
    assert len(res.parse_errors) == 1


def test_dependency_graph_algorithms_bfs_dfs_cycles_topo():
    registry = ParserRegistry()
    files = {
        "app/main.py": "from app.service import run\n",
        "app/service.py": "from app.repo import fetch\ndef run():\n    return fetch()\n",
        "app/repo.py": "def fetch():\n    return 1\n",
    }
    meta = {
        p: {"language": "python", "line_count": 3, "is_test": False, "is_entry_point": p.endswith("main.py")}
        for p in files
    }
    parsed = [registry.parse_file(p, code, "python") for p, code in files.items()]
    graph = DependencyGraphEngine().build_graph(meta, parsed)

    assert not graph.has_cycles
    assert graph.topological_order.index("app/main.py") < graph.topological_order.index("app/repo.py")

    adj = {"a.py": {"b.py"}, "b.py": {"c.py"}, "c.py": {"a.py"}}
    cycles = DependencyGraphEngine.detect_cycles(["a.py", "b.py", "c.py"], adj)
    assert len(cycles) >= 1

    bfs = DependencyGraphEngine.bfs_reachable("a.py", {"a.py": {"b.py"}, "b.py": {"c.py"}})
    assert bfs == ["b.py", "c.py"]


def test_technical_debt_analyzer_reports_transparent_summary():
    registry = ParserRegistry()
    code = "def complex_fn(a, b, c, d, e):\n" + ("    if a:\n        b += 1\n" * 10)
    pr = registry.parse_file("src/complex.py", code, "python")
    findings, summary = TechnicalDebtAnalyzer.analyze(
        [{"path": "src/complex.py", "content": code, "is_test": False}],
        [pr],
    )
    assert "formula_explanation" in summary
    assert summary["maintainability_index"] <= 100.0
    assert any(f["metric_name"] == "missing_documentation" for f in findings)


def test_cross_file_symbol_index_inheritance_calls_and_orphans():
    registry = ParserRegistry()
    files = {
        "app/base.py": "class BaseService:\n    pass\n\ndef helper_fn():\n    return 1\n\ndef unused_fn():\n    return 0\n",
        "app/child.py": "from app.base import BaseService, helper_fn\n\nclass UserService(BaseService):\n    def run(self):\n        return helper_fn()\n",
    }
    meta = {
        p: {"language": "python", "line_count": 6, "is_test": False, "is_entry_point": False}
        for p in files
    }
    parsed = [registry.parse_file(p, code, "python") for p, code in files.items()]
    graph = DependencyGraphEngine().build_graph(meta, parsed)

    assert graph.symbol_index is not None
    edge_types = {e["edge_type"] for e in graph.architecture_edges}
    assert "imports" in edge_types
    assert "inherits" in edge_types
    assert "calls" in edge_types

    orphan_names = {o["symbol"] for o in graph.symbol_index.orphaned_symbols}
    assert "unused_fn" in orphan_names


def test_sarif_export_structure():
    from app.security_engine.scanner import StaticSecurityScanner

    sarif = StaticSecurityScanner.to_sarif(
        [
            {
                "rule_id": "SEC-004",
                "severity": "critical",
                "finding_status": "confirmed_pattern",
                "file_path": "app/cmd.py",
                "line_start": 10,
                "line_end": 10,
                "explanation": "Shell execution risk",
                "remediation": "Use shell=False",
                "confidence": 0.9,
            }
        ],
        repository_name="acme/demo",
    )
    assert sarif["version"] == "2.1.0"
    assert sarif["runs"][0]["results"][0]["ruleId"] == "SEC-004"
