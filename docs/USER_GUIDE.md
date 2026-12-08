# User guide

1. Start PostgreSQL/API and the frontend as described in the root README, or use Docker Compose.
2. Create an account or sign in. For an AI provider key, configure `OPENAI_API_KEY` on the backend; deterministic retrieval responses remain available without it.
3. Submit an HTTPS public GitHub repository URL. Optional `/tree/{branch}` URLs select a branch.
4. The repository is added to your workspace and analysis runs asynchronously. Watch the analysis page for progress.
5. Browse files and architecture, inspect dependencies and findings, ask cited questions, run review/security/debt analysis, generate test or documentation drafts, and inspect public pull requests.

Generated suggestions are previews. RepoPilot does not execute generated tests or write changes/comments to GitHub. Security and maintainability findings are static signals and need human review.
