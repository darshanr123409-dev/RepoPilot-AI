# Architecture

RepoPilot is a React/TypeScript client and FastAPI service backed by SQLAlchemy. PostgreSQL with pgvector is the deployment target; local development defaults to SQLite. The API provides JWT authentication and scopes stored repositories, analyses, and derived findings to their owner.

```text
React application
  ├── public landing and account flows
  └── authenticated repository workspace
        └── FastAPI /api/v1
              ├── repository validation and bounded GitHub scanner
              ├── background analysis pipeline
              │     ├── Python AST and Tree-sitter parsers
              │     ├── dependency graph, impact, security and debt engines
              │     └── code chunks, embeddings and grounded chat
              ├── review, test/doc generation and pull request analysis
              └── SQLAlchemy models → PostgreSQL/pgvector or SQLite
```

The analysis worker uses FastAPI background tasks in this release; a durable distributed queue is a deployment follow-up. The separate public scan endpoint returns a bounded deterministic report without persisting it. GitHub OAuth and private repository access are not implemented. Import edges carry provenance and do not imply runtime call behavior.

## Scanner limits

The authenticated analysis pipeline uses configurable file count, per-file size, total bytes, request timeout, and GitHub rate limit controls in `backend/app/config/settings.py`. The public report scanner has separate conservative limits in `backend/app/core/config.py`. Neither executes repository code. Tree-sitter and AST parsing can fail on unsupported syntax and report parse limitations.
