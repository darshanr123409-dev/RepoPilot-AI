# Contributing to RepoPilot AI

## Development Workflow

1. Create a feature branch from `main`.
2. Keep frontend (`frontend/`), backend (`backend/`), and database (`database/`) changes cleanly separated.
3. Follow code quality checks before opening a pull request:
   - Python: `ruff check app tests` and `pytest`
   - TypeScript/React: `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`
4. Add unit or integration tests (and parser fixtures under `backend/tests/fixtures/` when extending language support).
5. Update relevant documentation in `docs/` when adding endpoints, tables, or security controls.
