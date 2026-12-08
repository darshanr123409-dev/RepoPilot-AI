# API

The versioned REST API is mounted at `/api/v1`. FastAPI's interactive OpenAPI reference is available at `/docs`.

## Public endpoints

- `GET /health` — service and database readiness.
- `POST /repositories/analyze` — bounded, non-persistent report for a public GitHub URL. The body is `{"url":"https://github.com/owner/repository"}`. Branch URLs using `/tree/{branch}` are accepted.

## Authentication

- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, and `PATCH /auth/me`.
- Protected endpoints use `Authorization: Bearer <access_token>`.

## Repository workspace

- `POST /repositories/validate`, `POST /repositories`, `GET /repositories`, `GET /repositories/{id}`, and `DELETE /repositories/{id}`.
- `POST /repositories/{id}/analyze` queues or runs an analysis; `GET /repositories/{id}/analysis` reports progress/history.
- `GET /repositories/{id}/structure`, `/files`, `/architecture`, and `/dependencies` expose analyzed structure and graphs.
- `POST /repositories/{id}/chat` answers repository questions with citations.
- `POST /repositories/{id}/impact-analysis`, `/code-review`, `/security-analysis`, `/technical-debt`, `/test-suggestions`, `/documentation`, and `/pull-requests/analyze` provide focused analysis and generation operations. Corresponding GET endpoints expose stored results.

Responses are validated with Pydantic schemas and documented by OpenAPI. Long-running analysis returns `202 Accepted` and stores progress. Repository content is untrusted; the API does not execute it or post comments to GitHub.
