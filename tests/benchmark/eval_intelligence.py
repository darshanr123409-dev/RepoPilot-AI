"""Curated benchmark suite measuring parser precision, cross-file resolution, impact F1, and RAG Recall@10."""
import asyncio
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine  # noqa: E402

from app.ai.retrieval.hybrid import HybridRetriever  # noqa: E402
from app.dependency_engine.graph import DependencyGraphEngine  # noqa: E402
from app.impact_engine.predictor import ImpactPredictor  # noqa: E402
from app.models.models import Base, Repository, RepositoryAnalysis, User  # noqa: E402
from app.parser.registry import ParserRegistry  # noqa: E402
from app.scanner.github_client import ScannedFile, ScannedRepositoryPayload  # noqa: E402
from app.workers.analysis_worker import execute_analysis_with_session  # noqa: E402

CURATED_REPO_FILES = [
    (
        "app/models.py",
        "python",
        "class UserAccount:\n    def __init__(self, email: str):\n        self.email = email\n",
        False,
        False,
    ),
    (
        "app/auth.py",
        "python",
        "from app.models import UserAccount\n\ndef authenticate_user(email: str) -> UserAccount:\n    return UserAccount(email)\n",
        False,
        False,
    ),
    (
        "app/routes.py",
        "python",
        "from fastapi import APIRouter\nfrom app.auth import authenticate_user\n\nrouter = APIRouter()\n\n@router.post('/login')\ndef login_handler(email: str):\n    return authenticate_user(email)\n",
        False,
        True,
    ),
    (
        "tests/test_auth.py",
        "python",
        "from app.auth import authenticate_user\n\ndef test_authenticate_user():\n    acc = authenticate_user('a@b.com')\n    assert acc.email == 'a@b.com'\n",
        True,
        False,
    ),
    (
        "frontend/api.ts",
        "typescript",
        "export interface LoginResponse { token: string; }\nexport function submitLogin(email: string): string { return email; }\n",
        False,
        False,
    ),
]


async def run_benchmarks() -> dict:
    registry = ParserRegistry()
    # 1. Parser Precision across curated symbols
    expected_symbols = {
        "app/models.py": {"UserAccount"},
        "app/auth.py": {"authenticate_user"},
        "app/routes.py": {"login_handler"},
        "tests/test_auth.py": {"test_authenticate_user"},
        "frontend/api.ts": {"LoginResponse", "submitLogin"},
    }
    parsed_list = []
    tp_sym = 0
    total_expected = 0
    for path, lang, content, _, _ in CURATED_REPO_FILES:
        pr = registry.parse_file(path, content, lang)
        parsed_list.append(pr)
        found = {s.name for s in pr.symbols}
        exp = expected_symbols[path]
        tp_sym += len(found & exp)
        total_expected += len(exp)
    parser_recall = round(tp_sym / max(1, total_expected), 4)

    # 2. Cross-file resolution & Knowledge Graph
    file_meta = {
        path: {"language": lang, "line_count": len(content.splitlines()), "is_test": is_t, "is_entry_point": is_e}
        for path, lang, content, is_t, is_e in CURATED_REPO_FILES
    }
    graph = DependencyGraphEngine().build_graph(file_meta, parsed_list)
    internal_edges = [e for e in graph.edges if not e.is_external]
    resolved_rate = round(
        sum(1 for e in internal_edges if e.resolved_file) / max(1, len(internal_edges)), 4
    )

    # 3. Impact Analysis F1 (target: app/auth.py, symbol: authenticate_user)
    ground_truth_affected = {"app/routes.py", "tests/test_auth.py"}
    impact = ImpactPredictor().analyze_impact(
        target_file="app/auth.py",
        symbol_name="authenticate_user",
        all_files=[{"path": p, "is_test": t} for p, _, _, t, _ in CURATED_REPO_FILES],
        dependencies=[
            {
                "source_file": e.source_file,
                "target_module": e.target_module,
                "resolved_file": e.resolved_file,
                "line_number": e.line_number,
            }
            for e in graph.edges
        ],
        symbols=[
            {"file_path": pr.file_path, "symbol_type": s.symbol_type, "name": s.name, "start_line": s.start_line}
            for pr in parsed_list
            for s in pr.symbols
        ],
        architecture_edges=graph.architecture_edges,
    )
    predicted_affected = set(impact["direct_dependents"] + impact["transitive_dependents"])
    tp_imp = len(predicted_affected & ground_truth_affected)
    prec_imp = tp_imp / max(1, len(predicted_affected))
    rec_imp = tp_imp / max(1, len(ground_truth_affected))
    f1_imp = round((2 * prec_imp * rec_imp) / max(1e-9, prec_imp + rec_imp), 4)

    # 4. RAG Retrieval Recall@10 + Incremental Scan Check
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "bench.db"
        engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
        session_maker = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        async with session_maker() as db:
            user = User(email="bench@repopilot.dev", username="bench", hashed_password="x")
            db.add(user)
            await db.flush()
            repo = Repository(
                user_id=user.id,
                owner="bench",
                name="demo",
                full_name="bench/demo",
                github_url="https://github.com/bench/demo",
            )
            db.add(repo)
            await db.flush()
            analysis = RepositoryAnalysis(repository_id=repo.id, user_id=user.id, branch="main")
            db.add(analysis)
            await db.commit()

            payload = ScannedRepositoryPayload(
                owner="bench",
                repo="demo",
                full_name="bench/demo",
                branch="main",
                commit_sha="sha1",
                description="bench",
                primary_language="Python",
                stars_count=1,
                forks_count=0,
                files=[
                    ScannedFile(
                        path=p,
                        language=l,
                        size_bytes=len(c),
                        line_count=len(c.splitlines()),
                        sha=f"sha-{idx}",
                        content=c,
                        is_test=t,
                        is_entry_point=e,
                    )
                    for idx, (p, l, c, t, e) in enumerate(CURATED_REPO_FILES)
                ],
                language_breakdown={"python": 4, "typescript": 1},
            )
            t0 = time.perf_counter()
            await execute_analysis_with_session(
                db, repository_id=repo.id, analysis_id=analysis.id, scanned_override=payload
            )
            first_ms = (time.perf_counter() - t0) * 1000

            # Second incremental run with same SHAs
            analysis2 = RepositoryAnalysis(repository_id=repo.id, user_id=user.id, branch="main")
            db.add(analysis2)
            await db.commit()
            t1 = time.perf_counter()
            done2 = await execute_analysis_with_session(
                db, repository_id=repo.id, analysis_id=analysis2.id, scanned_override=payload
            )
            inc_ms = (time.perf_counter() - t1) * 1000

            queries = [
                ("Where is authenticate_user implemented?", "app/auth.py"),
                ("Which route handles login_handler?", "app/routes.py"),
                ("Where is UserAccount defined?", "app/models.py"),
                ("Which test validates authenticate_user?", "tests/test_auth.py"),
            ]
            retriever = HybridRetriever()
            hits = 0
            for q, expected_file in queries:
                res = await retriever.retrieve(
                    db, repository_id=repo.id, analysis_id=done2.id, query=q, top_k=10
                )
                if any(r.file_path == expected_file for r in res):
                    hits += 1
            recall_at_10 = round(hits / len(queries), 4)
            reused_chunks = done2.summary_json.get("reused_chunks_count", 0)

        await engine.dispose()

    return {
        "parser_symbol_recall": parser_recall,
        "cross_file_import_resolution": resolved_rate,
        "impact_f1": f1_imp,
        "rag_recall_at_10": recall_at_10,
        "first_scan_ms": round(first_ms, 1),
        "incremental_scan_ms": round(inc_ms, 1),
        "reused_chunks_on_incremental": reused_chunks,
    }


if __name__ == "__main__":
    results = asyncio.run(run_benchmarks())
    for k, v in results.items():
        print(f"{k}: {v}")
