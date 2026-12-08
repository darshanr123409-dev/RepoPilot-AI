from collections import defaultdict, deque
from dataclasses import dataclass, field
from pathlib import PurePosixPath
from typing import Any

from app.parser.symbol_index import CrossFileSymbolIndex, SymbolIndexResult
from app.parser.types import FileParseResult

GRAPH_LIMITATIONS = [
    "Static import resolution cannot capture dynamic imports (e.g., importlib, computed require()).",
    "Call edges are statically inferred by identifier matching and do not prove runtime execution order.",
    "Cross-language HTTP calls between frontend and backend are inferred only when explicit route strings match.",
]


@dataclass
class ResolvedDependency:
    source_file: str
    target_module: str
    resolved_file: str | None
    dependency_type: str
    is_external: bool
    provenance: str
    confidence: float
    line_number: int


@dataclass
class GraphAnalysisResult:
    nodes: list[str]
    edges: list[ResolvedDependency]
    cycles: list[list[str]]
    topological_order: list[str]
    architecture_nodes: list[dict[str, Any]]
    architecture_edges: list[dict[str, Any]]
    symbol_index: SymbolIndexResult | None = None
    depth_by_file: dict[str, int] = field(default_factory=dict)
    coupling_metrics: dict[str, dict[str, int]] = field(default_factory=dict)
    limitations: list[str] = field(default_factory=lambda: list(GRAPH_LIMITATIONS))

    @property
    def has_cycles(self) -> bool:
        return bool(self.cycles)


def _classify_layer(file_path: str, is_test: bool, is_entry: bool, symbol_types: set[str]) -> tuple[str, str]:
    lower = file_path.lower()
    if is_test:
        return "test", "test"
    if is_entry:
        return "entry_point", "entry_point"
    if "api_endpoint" in symbol_types or any(
        k in lower for k in ("/api/", "/routes/", "/routers/", "endpoints", "controller")
    ):
        return "api", "api_endpoint"
    if "database_model" in symbol_types or any(
        k in lower for k in ("/models/", "schema", "entity", "database")
    ):
        return "model", "database_model"
    if any(k in lower for k in ("frontend/", "/components/", "/pages/", "/features/", ".tsx", ".jsx")):
        return "frontend", "component"
    if any(k in lower for k in ("/services/", "/engine/", "/analyzer/", "/ai/", "/workers/", "service")):
        return "service", "service"
    return "module", "module"


def resolve_import_to_file(
    source_file: str, target_module: str, all_files: set[str], language: str
) -> str | None:
    """Resolve an import specifier to a file within the repository when statically determinable."""
    src_dir = PurePosixPath(source_file).parent

    if language == "python":
        if target_module.startswith("."):
            dots = len(target_module) - len(target_module.lstrip("."))
            rel_mod = target_module.lstrip(".")
            base = src_dir
            for _ in range(max(0, dots - 1)):
                base = base.parent
            parts = rel_mod.split(".") if rel_mod else []
            candidate_base = base.joinpath(*parts) if parts else base
        else:
            parts = target_module.split(".")
            # Check direct path or under backend/ or src/
            candidates_roots = [PurePosixPath(*parts)]
            if len(parts) > 1:
                candidates_roots.append(PurePosixPath("backend", *parts))
                candidates_roots.append(PurePosixPath("src", *parts))
            for root in candidates_roots:
                for suffix in (".py", "/__init__.py"):
                    c = f"{root.as_posix()}{suffix}"
                    if c in all_files:
                        return c
            return None

        for suffix in (".py", "/__init__.py"):
            c = f"{candidate_base.as_posix()}{suffix}"
            if c in all_files:
                return c
        return None

    if language in {"javascript", "typescript"} and target_module.startswith("."):
        joined = (src_dir / target_module).as_posix()
        # Normalize .. segments manually
        norm_parts: list[str] = []
        for p in joined.split("/"):
            if p in ("", "."):
                continue
            if p == "..":
                if norm_parts:
                    norm_parts.pop()
            else:
                norm_parts.append(p)
        base = "/".join(norm_parts)
        for ext in ("", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"):
            cand = f"{base}{ext}"
            if cand in all_files:
                return cand
        return None

    if language in {"c", "cpp"}:
        cand = (src_dir / target_module).as_posix()
        if cand in all_files:
            return cand
        for f in all_files:
            if f.endswith(f"/{target_module}") or f == target_module:
                return f
        return None

    if language in {"html", "css"}:
        cleaned = target_module.lstrip("./")
        joined = (src_dir / target_module).as_posix() if src_dir.as_posix() != "." else cleaned
        for cand in (joined, cleaned, target_module):
            if cand in all_files:
                return cand
        for f in all_files:
            if f.endswith(f"/{cleaned}") or f == cleaned:
                return f
        return None

    if language == "go":
        suffix = target_module.split("/")[-1]
        for f in all_files:
            if f.endswith(".go") and f"/{suffix}/" in f:
                return f
        return None

    return None


class DependencyGraphEngine:
    """Builds and analyzes repository dependency and architecture graphs."""

    def build_graph(
        self,
        file_meta: dict[str, dict[str, Any]],
        parse_results: list[FileParseResult],
    ) -> GraphAnalysisResult:
        all_files = set(file_meta.keys())
        resolved_edges: list[ResolvedDependency] = []
        adj: dict[str, set[str]] = defaultdict(set)

        for pr in parse_results:
            for imp in pr.imports:
                target_file = resolve_import_to_file(pr.file_path, imp.target_module, all_files, pr.language)
                is_external = target_file is None
                resolved_edges.append(
                    ResolvedDependency(
                        source_file=pr.file_path,
                        target_module=imp.target_module,
                        resolved_file=target_file,
                        dependency_type="import",
                        is_external=is_external,
                        provenance="verified" if target_file else "statically_inferred",
                        confidence=1.0 if target_file else 0.9,
                        line_number=imp.line_number,
                    )
                )
                if target_file and target_file != pr.file_path:
                    adj[pr.file_path].add(target_file)

        nodes = sorted(all_files)
        cycles = self.detect_cycles(nodes, adj)
        topo = self.topological_sort(nodes, adj)

        # Build cross-file symbol index (calls, inheritance, symbol imports, tests, orphans)
        symbol_index = CrossFileSymbolIndex().build(
            parse_results=parse_results,
            resolved_imports_by_file=adj,
            file_meta=file_meta,
        )

        # Compute fan-in / fan-out coupling and BFS depth from entry points
        fan_in: dict[str, int] = defaultdict(int)
        fan_out: dict[str, int] = defaultdict(int)
        for src, targets in adj.items():
            fan_out[src] = len(targets)
            for dst in targets:
                fan_in[dst] += 1

        coupling_metrics = {
            path: {
                "fan_in": fan_in[path],
                "fan_out": fan_out[path],
                "total_coupling": fan_in[path] + fan_out[path],
            }
            for path in nodes
        }

        roots = [p for p in nodes if file_meta[p].get("is_entry_point")] or [
            p for p in nodes if fan_in[p] == 0
        ]
        depth_by_file: dict[str, int] = {}
        dq: deque[tuple[str, int]] = deque((r, 0) for r in roots)
        for r in roots:
            depth_by_file[r] = 0
        while dq:
            curr, d = dq.popleft()
            for nxt in sorted(adj.get(curr, set())):
                if nxt not in depth_by_file:
                    depth_by_file[nxt] = d + 1
                    dq.append((nxt, d + 1))

        # Build architecture nodes and multi-typed edges (imports, calls, inherits, tests)
        parse_by_file = {pr.file_path: pr for pr in parse_results}
        arch_nodes: list[dict[str, Any]] = []
        for path in nodes:
            meta = file_meta[path]
            pr = parse_by_file.get(path)
            sym_types = {s.symbol_type for s in pr.symbols} if pr else set()
            layer, node_type = _classify_layer(
                path,
                bool(meta.get("is_test")),
                bool(meta.get("is_entry_point")),
                sym_types,
            )
            arch_nodes.append(
                {
                    "node_key": path,
                    "label": PurePosixPath(path).name,
                    "node_type": node_type,
                    "layer": layer,
                    "file_path": path,
                    "provenance": "verified",
                    "confidence": 1.0,
                    "metadata_json": {
                        "language": meta.get("language", "text"),
                        "line_count": meta.get("line_count", 0),
                        "symbol_count": len(pr.symbols) if pr else 0,
                        "symbols": [s.name for s in pr.symbols[:10]] if pr else [],
                        "exports": pr.exports[:10] if pr else [],
                        "fan_in": fan_in[path],
                        "fan_out": fan_out[path],
                        "depth": depth_by_file.get(path),
                    },
                }
            )

        arch_edges: list[dict[str, Any]] = []
        seen_edge_keys: set[tuple[str, str, str]] = set()
        for edge in resolved_edges:
            if edge.resolved_file and edge.resolved_file != edge.source_file:
                key = (edge.source_file, edge.resolved_file, "imports")
                if key not in seen_edge_keys:
                    seen_edge_keys.add(key)
                    arch_edges.append(
                        {
                            "source_node_key": edge.source_file,
                            "target_node_key": edge.resolved_file,
                            "edge_type": "imports",
                            "provenance": edge.provenance,
                            "confidence": edge.confidence,
                            "evidence": f"{edge.source_file}:{edge.line_number} imports {edge.target_module}",
                        }
                    )

        for ref in symbol_index.references:
            if ref.source_file != ref.target_file and ref.ref_type in {"calls", "inherits", "tests"}:
                key = (ref.source_file, ref.target_file, ref.ref_type)
                if key not in seen_edge_keys:
                    seen_edge_keys.add(key)
                    arch_edges.append(
                        {
                            "source_node_key": ref.source_file,
                            "target_node_key": ref.target_file,
                            "edge_type": ref.ref_type,
                            "provenance": ref.provenance,
                            "confidence": ref.confidence,
                            "evidence": (
                                f"{ref.source_file}:{ref.line_number} {ref.source_symbol} "
                                f"{ref.ref_type} {ref.target_symbol}"
                            ),
                        }
                    )

        return GraphAnalysisResult(
            nodes=nodes,
            edges=resolved_edges,
            cycles=cycles,
            topological_order=topo,
            architecture_nodes=arch_nodes,
            architecture_edges=arch_edges,
            symbol_index=symbol_index,
            depth_by_file=depth_by_file,
            coupling_metrics=coupling_metrics,
        )

    @staticmethod
    def bfs_reachable(start: str, adj: dict[str, set[str]]) -> list[str]:
        visited: set[str] = {start}
        order: list[str] = []
        queue: deque[str] = deque([start])
        while queue:
            curr = queue.popleft()
            for nxt in sorted(adj.get(curr, set())):
                if nxt not in visited:
                    visited.add(nxt)
                    order.append(nxt)
                    queue.append(nxt)
        return order

    @staticmethod
    def dfs_reachable(start: str, adj: dict[str, set[str]]) -> list[str]:
        visited: set[str] = {start}
        order: list[str] = []

        def dfs(curr: str) -> None:
            for nxt in sorted(adj.get(curr, set())):
                if nxt not in visited:
                    visited.add(nxt)
                    order.append(nxt)
                    dfs(nxt)

        dfs(start)
        return order

    @staticmethod
    def detect_cycles(nodes: list[str], adj: dict[str, set[str]]) -> list[list[str]]:
        state: dict[str, int] = {}  # 0=unvisited, 1=visiting, 2=visited
        stack: list[str] = []
        cycles: list[list[str]] = []

        def dfs(u: str) -> None:
            state[u] = 1
            stack.append(u)
            for v in sorted(adj.get(u, set())):
                st = state.get(v, 0)
                if st == 0:
                    dfs(v)
                elif st == 1 and v in stack:
                    idx = stack.index(v)
                    cycle = stack[idx:] + [v]
                    if len(cycles) < 20:
                        cycles.append(cycle)
            stack.pop()
            state[u] = 2

        for node in nodes:
            if state.get(node, 0) == 0:
                dfs(node)
        return cycles

    @staticmethod
    def topological_sort(nodes: list[str], adj: dict[str, set[str]]) -> list[str]:
        indegree: dict[str, int] = {n: 0 for n in nodes}
        for u in nodes:
            for v in adj.get(u, set()):
                if v in indegree:
                    indegree[v] += 1

        queue: deque[str] = deque(sorted(n for n, deg in indegree.items() if deg == 0))
        order: list[str] = []
        while queue:
            u = queue.popleft()
            order.append(u)
            for v in sorted(adj.get(u, set())):
                if v in indegree:
                    indegree[v] -= 1
                    if indegree[v] == 0:
                        queue.append(v)
        return order
