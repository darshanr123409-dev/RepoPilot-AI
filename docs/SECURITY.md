# Security and privacy

- Only `https://github.com/{owner}/{repo}` input is accepted. The service uses a configured HTTPS GitHub API host and disallows redirects.
- Repository code and text are untrusted input. RepoPilot never imports or executes scanned code.
- File count, per-file size, aggregate bytes, HTTP timeout, and concurrent content requests are bounded.
- A GitHub token is optional and must remain server-side in `GITHUB_TOKEN`; never put it in a Vite variable.
- CORS defaults to local development origins and can be set through `CORS_ORIGINS`.
- Authenticated workspace data is scoped to the current user. A stateless public scan endpoint is available for bounded, non-persistent reports.
- Findings are heuristic signals, not a complete security review. False positives and missed issues are possible.
- The authenticated analysis service stores selected source text and analysis artifacts in the configured database. Delete repository records to cascade-delete associated data; define operational retention and backup policy for production.

Before public deployment, configure exact CORS origins and strong secrets, add a durable isolated worker, define server-side retention controls, and review operational logging and abuse controls. GitHub OAuth/private repositories are not implemented.
