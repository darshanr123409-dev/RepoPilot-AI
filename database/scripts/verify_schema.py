"""Verify that SQLAlchemy metadata declares all 19 required RepoPilot tables."""
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.models.models import Base  # noqa: E402

EXPECTED_TABLES = {
    "users",
    "repositories",
    "repository_analyses",
    "repository_files",
    "code_symbols",
    "architecture_nodes",
    "architecture_edges",
    "dependencies",
    "code_chunks",
    "embeddings",
    "conversations",
    "messages",
    "generated_documentation",
    "test_suggestions",
    "code_review_findings",
    "security_findings",
    "technical_debt_findings",
    "pull_requests",
    "audit_logs",
}


def main() -> int:
    actual = set(Base.metadata.tables.keys())
    missing = EXPECTED_TABLES - actual
    if missing:
        print(f"ERROR: Missing tables: {sorted(missing)}")
        return 1
    print(f"OK: Verified all {len(EXPECTED_TABLES)} database tables in SQLAlchemy metadata.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
