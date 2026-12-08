# Implementation plan

## Delivered

- Authenticated user and repository workspace with owner-level access checks and audit records.
- Safe public GitHub scanning and asynchronous analysis progress.
- Seven language parsers, dependency/architecture graph, reachability and impact/test discovery.
- Evidence-grounded chat, static security/debt findings, code review, docs/tests suggestions, and PR analysis.
- PostgreSQL/pgvector models and migrations plus SQLite development mode.
- Responsive React pages for auth, dashboard, exploration, analysis, findings, and generation workflows.

## Production follow-ups

1. Replace in-process FastAPI background tasks with a durable queue and resumable jobs.
2. Add GitHub OAuth for private repositories only after consent, token encryption, scoped permissions, and revocation are in place.
3. Add Playwright end-to-end tests and parser regression fixtures across supported languages.
4. Add observability, retention controls, deployment hardening, and load testing.
5. Evaluate RAG citation precision, retrieval recall, injection resistance, latency, and cost against a versioned question set.

Static analysis and impact outputs are best-effort signals and are not guarantees.
