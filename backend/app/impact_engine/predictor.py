from collections import defaultdict
from pathlib import PurePosixPath
from typing import Any

from app.dependency_engine.graph import DependencyGraphEngine


class ImpactPredictor:
    """Predicts direct, transitive, symbol, API, and test impact for a modified file or symbol."""

    def analyze_impact(
        self,
        *,
        target_file: str,
        symbol_name: str | None,
        all_files: list[dict[str, Any]],
        dependencies: list[dict[str, Any]],
        symbols: list[dict[str, Any]],
        architecture_edges: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        forward_adj: dict[str, set[str]] = defaultdict(set)
        reverse_adj: dict[str, set[str]] = defaultdict(set)
        evidence: list[str] = []
        dependent_symbols: set[str] = set()

        for dep in dependencies:
            src = dep.get("source_file", "")
            dst = dep.get("resolved_file")
            if src and dst and src != dst:
                forward_adj[src].add(dst)
                reverse_adj[dst].add(src)
                if dst == target_file:
                    evidence.append(f"{src}:{dep.get('line_number', 1)} imports {dep.get('target_module')}")

        # Incorporate symbol-level call, inheritance, and test edges from the Knowledge Graph
        test_edge_sources: set[str] = set()
        for edge in architecture_edges or []:
            src = edge.get("source_node_key", "")
            dst = edge.get("target_node_key", "")
            etype = edge.get("edge_type", "")
            ev = edge.get("evidence", "")
            if src and dst and src != dst:
                forward_adj[src].add(dst)
                reverse_adj[dst].add(src)
                if dst == target_file:
                    if etype == "tests":
                        test_edge_sources.add(src)
                    if symbol_name:
                        if symbol_name in ev:
                            evidence.append(ev)
                            dependent_symbols.add(f"{src} ({etype}: {ev})")
                    elif ev and ev not in evidence:
                        evidence.append(ev)

        direct_dependents = sorted(reverse_adj.get(target_file, set()))
        transitive_all = DependencyGraphEngine.bfs_reachable(target_file, reverse_adj)
        transitive_dependents = [f for f in transitive_all if f not in set(direct_dependents)]
        direct_dependencies = sorted(forward_adj.get(target_file, set()))

        impacted_set = {target_file, *direct_dependents, *transitive_dependents}
        related_apis = sorted(
            {
                f"{s['name']} ({s['file_path']}:{s['start_line']})"
                for s in symbols
                if s.get("symbol_type") == "api_endpoint" and s.get("file_path") in impacted_set
            }
        )

        # Breaking-change risk heuristics grounded in static symbols and fan-in
        breaking_risks: list[str] = []
        target_syms = [s for s in symbols if s.get("file_path") == target_file]
        if any(s.get("symbol_type") == "api_endpoint" for s in target_syms):
            breaking_risks.append("Target file defines public API endpoint(s); route or payload changes may break clients.")
        if any(s.get("symbol_type") == "database_model" for s in target_syms):
            breaking_risks.append("Target file defines database model(s); schema changes may require Alembic migrations.")
        if len(direct_dependents) >= 3:
            breaking_risks.append(
                f"High fan-in module: {len(direct_dependents)} direct dependent files import or call into {target_file}."
            )

        # Map potentially affected tests via graph reachability, test edges, and filename similarity
        target_stem = PurePosixPath(target_file).stem.lower()
        affected_tests: list[dict[str, str]] = []
        seen_tests: set[str] = set()
        for f in all_files:
            if not f.get("is_test"):
                continue
            path = f["path"]
            if (path in test_edge_sources or path in impacted_set) and path not in seen_tests:
                seen_tests.add(path)
                affected_tests.append(
                    {
                        "test_file": path,
                        "priority": "high",
                        "reason": "Direct call/import dependency on target module."
                        if path in test_edge_sources
                        else "Imports or transitively depends on target module.",
                    }
                )
            elif target_stem and target_stem in PurePosixPath(path).stem.lower() and path not in seen_tests:
                seen_tests.add(path)
                affected_tests.append(
                    {
                        "test_file": path,
                        "priority": "medium",
                        "reason": f"Test filename matches module stem '{target_stem}'.",
                    }
                )

        graph_nodes = [{"id": target_file, "role": "target", "label": PurePosixPath(target_file).name}]
        for d in direct_dependents[:20]:
            graph_nodes.append({"id": d, "role": "direct_dependent", "label": PurePosixPath(d).name})
        for t in transitive_dependents[:20]:
            graph_nodes.append({"id": t, "role": "transitive_dependent", "label": PurePosixPath(t).name})

        graph_edges = []
        for d in direct_dependents[:20]:
            graph_edges.append({"source": d, "target": target_file, "type": "direct_import"})
        for t in transitive_dependents[:20]:
            for parent in reverse_adj.get(t, set()):
                if parent in impacted_set:
                    graph_edges.append({"source": t, "target": parent, "type": "transitive_import"})
                    break

        confidence = 0.90 if (direct_dependents and dependent_symbols) else (0.85 if direct_dependents else 0.65)
        return {
            "target_file": target_file,
            "symbol_name": symbol_name,
            "disclaimer": (
                "Impact results are static predictions based on parsed import, call, inheritance, and test graphs, "
                "not runtime execution guarantees."
            ),
            "confidence": confidence,
            "direct_dependents": direct_dependents,
            "transitive_dependents": transitive_dependents,
            "direct_dependencies": direct_dependencies,
            "dependent_symbols": sorted(dependent_symbols)[:25],
            "breaking_change_risks": breaking_risks,
            "related_api_endpoints": related_apis,
            "potentially_affected_tests": affected_tests,
            "impact_graph": {"nodes": graph_nodes, "edges": graph_edges},
            "evidence": evidence[:25]
            or ["No direct static importers or callers found inside scanned repository files."],
        }
