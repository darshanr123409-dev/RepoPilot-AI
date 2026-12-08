"""Lightweight parser and dependency graph throughput benchmark."""
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.dependency_engine.graph import DependencyGraphEngine  # noqa: E402
from app.parser.registry import ParserRegistry  # noqa: E402


def main() -> None:
    registry = ParserRegistry()
    files = {
        f"pkg/mod_{i}.py": (
            f"from pkg.mod_{(i + 1) % 50} import fn_{(i + 1) % 50}\n"
            f"def fn_{i}(x: int) -> int:\n"
            f"    if x > 0:\n"
            f"        return x + 1\n"
            f"    return 0\n"
        )
        for i in range(50)
    }
    meta = {
        p: {"language": "python", "line_count": 5, "is_test": False, "is_entry_point": p.endswith("mod_0.py")}
        for p in files
    }

    t0 = time.perf_counter()
    parsed = [registry.parse_file(p, code, "python") for p, code in files.items()]
    graph = DependencyGraphEngine().build_graph(meta, parsed)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    print(f"Parsed 50 Python files + graph ({len(graph.edges)} edges, {len(graph.cycles)} cycles) in {elapsed_ms:.1f}ms")


if __name__ == "__main__":
    main()
