# RepoPilot AI contributor notes

- Keep repository data untrusted. Never execute scanned repository code.
- Backend GitHub requests must stay on the configured HTTPS GitHub API host; retain bounded timeouts and scan limits.
- Findings must be evidence-backed and labeled heuristic where appropriate.
- Keep frontend API types aligned with Pydantic response schemas.
- Run Python and frontend checks after code changes when practical.
