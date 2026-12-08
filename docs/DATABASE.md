# Database

SQLAlchemy models are defined in `backend/app/models/models.py`; API contracts are kept in `backend/app/schemas/`. Alembic migrations live in `database/migrations/versions`, and `database/init.sql` documents required extensions.

The service supports PostgreSQL with pgvector and uses SQLite by default for local development and tests. User-owned repository and analysis records are related by foreign keys; APIs check ownership before returning repository data. Local mode can initialize tables from model metadata; production deployments should apply migrations and back up the database.

The schema stores repository metadata, selected source-file contents, symbols, graph edges, embeddings/chunks, conversations, findings, generated artifacts, and audit events. Define retention and deletion policy before operating on sensitive repositories. Do not store access tokens from GitHub OAuth; private repository OAuth is not implemented.
