# Database Operations & Schema Notes

## Structure
- `init.sql` — Enables `vector` and `uuid-ossp` extensions on container boot.
- `schemas/schema.sql` — Canonical 19-table PostgreSQL + pgvector DDL.
- `migrations/` — Alembic migration scripts managed via `backend/alembic.ini`.
- `seeds/seed.sql` — Safe baseline seed record without plaintext credentials.
- `scripts/verify_schema.py` — Verifies that all 19 SQLAlchemy models match expected table names.

## Applying Migrations
```bash
cd backend
alembic upgrade head
```
