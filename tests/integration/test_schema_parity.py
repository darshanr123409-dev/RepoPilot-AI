"""Cross-stack schema parity check ensuring SQLAlchemy metadata matches schema.sql."""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.models.models import Base  # noqa: E402


def test_sql_schema_and_orm_models_match_19_tables():
    schema_sql = (ROOT / "database" / "schemas" / "schema.sql").read_text(encoding="utf-8")
    sql_tables = set(re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", schema_sql))
    orm_tables = set(Base.metadata.tables.keys())
    assert len(orm_tables) == 19
    assert sql_tables == orm_tables
