# 🚀 RepoPilot AI
### Understand Any Codebase. Instantly.

**RepoPilot AI** is an AI-powered repository intelligence and software engineering assistant that helps developers understand, analyze, and navigate complex codebases.

It validates public and private GitHub repositories, performs safe static code analysis, builds cross-file symbol indexes and dependency graphs, visualizes software architecture, identifies security and technical-debt hotspots, estimates blast radius, and answers codebase questions using evidence-grounded Retrieval-Augmented Generation (RAG).

> **Core principle:** Analyze repository code without executing untrusted source code.

---

## ✨ Key Features

### 1. Safe GitHub Repository Ingestion
- Supports public and private GitHub repositories.
- Validates GitHub repository URLs, including branch-specific URLs.
- Protects against SSRF and unauthorized hosts.
- Supports optional user-scoped GitHub PAT and OAuth authentication.
- Performs bounded repository scanning with file-count and size limits.
- Supports incremental analysis using commit SHA.

### 2. Multi-Language Code Intelligence

Extracts code structure and relationships across **7 programming languages**.

| Language | Parsing Technology |
|---|---|
| Python | Python AST |
| JavaScript | Tree-sitter |
| TypeScript | Tree-sitter |
| Java | Tree-sitter |
| C | Tree-sitter |
| C++ | Tree-sitter |
| Go | Tree-sitter |

Extracted information includes:
- Modules and files
- Classes and functions
- Methods and docstrings
- Imports and inheritance
- Function call sites

### 3. Cross-File Symbol Index & Dependency Graph
- Resolves symbol definitions and cross-file references.
- Tracks confidence and provenance:
  - `verified`
  - `heuristic`
  - `unresolved`
- Builds file and module dependency graphs.
- Supports BFS and DFS traversal.
- Detects dependency cycles.
- Computes topological ordering.

### 4. Interactive Architecture Studio

Explore repository architecture through multiple visualization modes:

- **Layers:** View the system as architectural layers.
- **Cluster:** Explore related modules through orbital clusters.
- **Cards:** Browse architecture components.
- **Tree:** Navigate repository structure.

**Architecture Health Gauge**

A 0–100 architecture score derived from:
- Dependency cycles
- Confirmed security findings
- Technical-debt indicators

**Architecture Layers**
- Presentation
- Entry & Bootstrap
- Coordination & API
- Services & Engines
- Persistence & Models
- Modules
- Test Suites

**Blast Radius Inspector**

Select a module to inspect:
- Downstream impact percentage
- Affected files
- Inbound and outbound connections
- Extracted symbols
- Detected patterns
- Related security findings

### 5. Security Analysis & Code Review
- Static security scanning.
- Separates `confirmed_pattern` from `potential_risk`.
- Supports SARIF 2.1.0 export.
- Identifies technical-debt hotspots.
- Provides heuristic code review.
- Analyzes pull-request changes and potential impact.
- Suggests relevant tests using `pytest` and `vitest`.
- Generates Markdown documentation.

### 6. Evidence-Grounded AI Chat (RAG)
- Hybrid semantic and lexical code retrieval.
- Retrieves relevant indexed code chunks.
- Uses file and line citations in generated answers.
- Supports OpenAI-compatible chat and embedding APIs.
- Isolates repository content using `<untrusted_repository_data>` delimiters to reduce prompt-injection risks.

### 7. User Profile, Admin & Appearance
- User authentication and profile management.
- Customizable profile and preferences.
- Light and dark themes.
- Encrypted GitHub token vault.
- Admin workspace and user oversight.

---

## 🔄 End-to-End Workflow

```mermaid
flowchart TD
    A["1. GitHub Repository URL"] --> B["2. URL & SSRF Validation"]
    B --> C["3. Bounded Repository Scanner"]
    C --> D["4. AST / Tree-sitter Parsing"]
    D --> E["5. Symbol Index & Dependency Graph"]
    E --> F["6. Architecture Studio & Blast Radius"]
    E --> G["7. Security, Debt & Code Review"]
    E --> H["8. Code Chunking & Hybrid RAG"]
    H --> I["9. Evidence-Grounded AI Chat & Documentation"]
```

### Workflow Explanation

1. **Validate Repository:** Verify repository URL, configured HTTPS GitHub host, repository existence, branch, and visibility.
2. **Register & Scan:** Fetch the Git tree within configured file-count and size limits. Skip binary files and ignored directories.
3. **Parse & Index:** Extract functions, classes, imports, calls, and docstrings across seven languages without executing repository code.
4. **Build Dependency Graphs:** Resolve internal imports, identify external packages, detect dependency cycles, and persist graph nodes and edges.
5. **Explore Architecture:** Browse architecture visualizations, inspect file-level blast radius, and explore source files.
6. **Analyze Quality & Security:** Run security scans, technical-debt analysis, code review, PR impact analysis, test suggestions, and documentation generation.
7. **Chat with the Codebase:** Retrieve relevant code chunks and generate evidence-grounded answers with file and line citations.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS |
| State Management | Zustand, TanStack Query |
| Routing & API | React Router, Axios |
| Visualization | React Flow (`@xyflow/react`), Lucide React |
| Validation | Zod |
| Backend | Python 3.12+, FastAPI, Pydantic v2 |
| Database ORM | SQLAlchemy Async, Alembic |
| HTTP Client | HTTPX |
| Code Parsing | Python AST, Tree-sitter |
| AI & RAG | OpenAI-compatible Chat & Embeddings API |
| Retrieval | Hybrid Vector + Lexical Search |
| Database | SQLite, PostgreSQL 16, pgvector |
| Testing | Pytest, Vitest, React Testing Library, Playwright |
| Code Quality | Ruff, ESLint, TypeScript |

---

## 📁 Project Structure

```text
RepoPilot-AI/
│
├── backend/
│   ├── alembic/                  # Database migrations
│   ├── app/
│   │   ├── ai/                   # RAG, chunking, embeddings
│   │   ├── api/v1/endpoints/     # FastAPI endpoints
│   │   ├── config/               # Application configuration
│   │   ├── core/                 # Logging, exceptions, rate limits
│   │   ├── database/             # Database setup and sessions
│   │   ├── dependency_engine/    # Dependency graph algorithms
│   │   ├── generators/           # Docs and test generators
│   │   ├── impact_engine/        # Blast radius and PR analysis
│   │   ├── models/               # SQLAlchemy models
│   │   ├── parser/                # AST and Tree-sitter parsers
│   │   ├── scanner/               # GitHub repository scanner
│   │   ├── schemas/               # Pydantic schemas
│   │   ├── security/              # Auth, SSRF, prompt guard, token vault
│   │   ├── security_engine/       # Security scanner and SARIF
│   │   ├── services/              # Business logic and orchestration
│   │   ├── technical_debt/        # Maintainability analysis
│   │   └── workers/               # Background analysis jobs
│   │
│   ├── tests/
│   │   ├── fixtures/
│   │   ├── integration/
│   │   └── unit/
│   ├── Dockerfile
│   └── pyproject.toml
│
├── frontend/
│   ├── src/
│   │   ├── components/            # Reusable UI components
│   │   ├── pages/                 # Application pages
│   │   ├── services/              # API services
│   │   ├── store/                 # Zustand state management
│   │   ├── styles/                # Tailwind styles
│   │   ├── types/                 # TypeScript types
│   │   └── utils/                 # Shared utilities
│   ├── tests/
│   ├── Dockerfile
│   ├── package.json
│   └── vite.config.ts
│
├── tests/
│   ├── benchmark/                 # Intelligence benchmarks
│   ├── e2e/                       # Playwright tests
│   └── integration/               # Integration tests
│
├── .env.example
└── docker-compose.yml
```

---

## ⚙️ Installation & Setup

### Prerequisites

- Python 3.12+
- Node.js 20+
- npm
- Git
- Docker Desktop (optional, for PostgreSQL setup)

### Option 1: Local Development (SQLite)

**Step 1: Clone the repository**

```bash
git clone https://github.com/YOUR_USERNAME/RepoPilot-AI.git
cd RepoPilot-AI
```

**Step 2: Configure environment variables**

Copy `.env.example` to `backend/.env`.

Configure the required settings in `backend/.env`. Add your own `OPENAI_API_KEY` for live AI chat and embeddings. Add `GITHUB_TOKEN` if you need higher GitHub API rate limits. These credentials must stay server-side; never put them in frontend variables or commit them.

**Step 3: Start the backend**

```powershell
cd backend

python -m venv .venv
.venv\Scripts\Activate.ps1

pip install -e .

uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Step 4: Start the frontend**

Open another terminal:

```bash
cd frontend

npm install
npm run dev -- --host localhost --port 5173
```

**Step 5: Open the application**

- Frontend: http://localhost:5173
- Backend API: http://127.0.0.1:8000
- API documentation: http://127.0.0.1:8000/docs

The Vite development server proxies `/api/*` requests to the backend.

### Option 2: Docker Compose (PostgreSQL + pgvector)

Run the full-stack application using:

```bash
docker compose up --build
```

Services:

| Service | Address |
|---|---|
| Frontend | http://localhost:5173 |
| Backend API | http://127.0.0.1:8000 |
| API Documentation | http://127.0.0.1:8000/docs |
| Database | PostgreSQL 16 + pgvector |

---

## 🔐 Environment Variables

See `.env.example` for the complete configuration.

| Variable | Purpose |
|---|---|
| `SECRET_KEY` | JWT signing and token vault encryption |
| `DATABASE_URL` | Database connection |
| `OPENAI_API_KEY` | AI chat and embeddings |
| `OPENAI_CHAT_MODEL` | Chat model; default: `gpt-4o-mini` |
| `OPENAI_EMBEDDING_MODEL` | Embedding model; default: `text-embedding-3-small` |
| `GITHUB_TOKEN` | Optional GitHub API authentication |
| `GITHUB_OAUTH_CLIENT_ID` | Optional GitHub OAuth client ID |
| `GITHUB_OAUTH_CLIENT_SECRET` | Optional GitHub OAuth secret |
| `CORS_ORIGINS` | Allowed frontend origins |

**Production note:** Use a strong, unique `SECRET_KEY` and configure HTTPS before deployment.

---

## 🧪 Testing & Code Quality

### Backend

```powershell
cd backend

ruff check app tests
pytest tests/unit -v
pytest tests/integration/test_api_workflow.py -v
```

### Frontend

```bash
cd frontend

npx tsc --noEmit
npm run lint
npm test -- --run
npm run build
```

### Benchmarks

```powershell
cd backend

python ..\tests\benchmark\eval_intelligence.py
python ..\tests\benchmark\benchmark_parser_graph.py
```

### End-to-End Tests

```bash
npx playwright test
```

---

## 🛡️ Security & Trust Boundaries

RepoPilot AI is designed with a security-first analysis workflow.

- **No Code Execution:** Repository source code is analyzed statically and never executed.
- **SSRF Protection:** Repository requests are restricted to the configured HTTPS GitHub host.
- **Bounded Scanning:** File-count, file-size, and request-time limits help control resource usage.
- **Prompt-Injection Isolation:** Retrieved repository snippets are treated as untrusted data in LLM prompts.
- **Credential Protection:** User GitHub tokens are encrypted at rest and are not returned to the frontend.

---

## 🚧 Roadmap & Future Improvements

- [ ] Validate PostgreSQL + pgvector deployment and Alembic migrations end-to-end.
- [ ] Benchmark live LLM responses and RAG citation accuracy.
- [ ] Validate private repository scanning with scoped GitHub credentials.
- [ ] Expand Playwright and frontend component test coverage.
- [ ] Add GitHub Actions CI/CD workflows.
- [ ] Improve production rate limiting with Redis or an external rate-limit service.
- [ ] Harden production deployment with HTTPS and secure configuration.

---

## ⚠️ Limitations

- Static analysis may produce false positives or miss complex runtime behavior.
- Symbol resolution can include heuristic or unresolved references.
- Architecture health and blast-radius scores are estimates derived from static indicators.
- AI-generated reviews, suggestions, and documentation should be verified by developers.
- Repository code is not executed during analysis.

---

## 🤝 Contributing

Contributions, bug reports, and feature suggestions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement and test your changes.
4. Submit a pull request with a clear description.

---

## 📄 License

Add your preferred open-source license here (for example, MIT) and include the corresponding `LICENSE` file before publishing.

---

<p align="center">
  **RepoPilot AI — Understand your codebase. Navigate its architecture. Build with confidence.**
</p>