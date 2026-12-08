# Deployment

For local development, follow the root README. FastAPI serves on port 8000 and Vite on port 5173. The Docker Compose frontend is Nginx on port 5173; the API and pgvector PostgreSQL are internal services, with API port 8000 published for local access.

Set `CORS_ORIGINS` to exact frontend origins. Provide a strong `SECRET_KEY`, a PostgreSQL `DATABASE_URL` using `postgresql+asyncpg`, and a matching `DATABASE_SYNC_URL` using `postgresql+psycopg`. `OPENAI_API_KEY` and `GITHUB_TOKEN` are optional and must remain server-side. Set `VITE_API_BASE_URL` at frontend build time if the API is not served at `http://localhost:8000/api/v1`.

Before production, configure HTTPS and trusted proxy headers, secrets management, backups, database migrations, log retention, monitoring, a durable task queue, and deployment-specific abuse/rate controls. The current analysis worker uses in-process FastAPI background tasks and is not durable across process restarts.
