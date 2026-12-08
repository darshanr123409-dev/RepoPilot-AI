-- RepoPilot AI Full Relational + pgvector Schema (19 Core Tables)
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(100) NOT NULL UNIQUE,
    full_name VARCHAR(255) DEFAULT '',
    hashed_password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'developer',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    preferences_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS repositories (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    full_name VARCHAR(512) NOT NULL,
    github_url VARCHAR(1024) NOT NULL,
    default_branch VARCHAR(255) NOT NULL DEFAULT 'main',
    last_commit_sha VARCHAR(64),
    description TEXT DEFAULT '',
    primary_language VARCHAR(100),
    is_private BOOLEAN NOT NULL DEFAULT FALSE,
    stars_count INTEGER NOT NULL DEFAULT 0,
    forks_count INTEGER NOT NULL DEFAULT 0,
    frameworks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    manifests_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    entry_points_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    readme_excerpt TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_user_repo_url UNIQUE (user_id, github_url)
);
CREATE INDEX IF NOT EXISTS ix_repositories_user_id ON repositories(user_id);

CREATE TABLE IF NOT EXISTS repository_analyses (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    branch VARCHAR(255) NOT NULL DEFAULT 'main',
    commit_sha VARCHAR(64),
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    progress_pct INTEGER NOT NULL DEFAULT 0,
    current_stage VARCHAR(100) NOT NULL DEFAULT 'queued',
    file_count INTEGER NOT NULL DEFAULT 0,
    total_lines INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER NOT NULL DEFAULT 0,
    language_breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_analyses_repo_id ON repository_analyses(repository_id);
CREATE INDEX IF NOT EXISTS ix_analyses_user_id ON repository_analyses(user_id);

CREATE TABLE IF NOT EXISTS repository_files (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    path VARCHAR(1024) NOT NULL,
    language VARCHAR(64) NOT NULL DEFAULT 'text',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    line_count INTEGER NOT NULL DEFAULT 0,
    sha VARCHAR(128) DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    is_test BOOLEAN NOT NULL DEFAULT FALSE,
    is_entry_point BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_repo_files_repo_path ON repository_files(repository_id, path);
CREATE INDEX IF NOT EXISTS ix_repo_files_analysis ON repository_files(analysis_id);

CREATE TABLE IF NOT EXISTS code_symbols (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    file_id VARCHAR(36) NOT NULL REFERENCES repository_files(id) ON DELETE CASCADE,
    file_path VARCHAR(1024) NOT NULL,
    symbol_type VARCHAR(64) NOT NULL,
    name VARCHAR(255) NOT NULL,
    qualified_name VARCHAR(512) NOT NULL,
    language VARCHAR(64) NOT NULL,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    signature TEXT DEFAULT '',
    docstring TEXT DEFAULT '',
    provenance VARCHAR(50) NOT NULL DEFAULT 'verified',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_symbols_repo_analysis ON code_symbols(repository_id, analysis_id);

CREATE TABLE IF NOT EXISTS architecture_nodes (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    node_key VARCHAR(512) NOT NULL,
    label VARCHAR(255) NOT NULL,
    node_type VARCHAR(64) NOT NULL,
    layer VARCHAR(64) NOT NULL,
    file_path VARCHAR(1024),
    provenance VARCHAR(50) NOT NULL DEFAULT 'verified',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_arch_nodes_analysis ON architecture_nodes(analysis_id);

CREATE TABLE IF NOT EXISTS architecture_edges (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    source_node_key VARCHAR(512) NOT NULL,
    target_node_key VARCHAR(512) NOT NULL,
    edge_type VARCHAR(64) NOT NULL,
    provenance VARCHAR(50) NOT NULL DEFAULT 'statically_inferred',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    evidence TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_arch_edges_analysis ON architecture_edges(analysis_id);

CREATE TABLE IF NOT EXISTS dependencies (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    source_file VARCHAR(1024) NOT NULL,
    target_module VARCHAR(512) NOT NULL,
    resolved_file VARCHAR(1024),
    dependency_type VARCHAR(64) NOT NULL DEFAULT 'import',
    is_external BOOLEAN NOT NULL DEFAULT FALSE,
    provenance VARCHAR(50) NOT NULL DEFAULT 'verified',
    confidence DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    line_number INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_dependencies_analysis ON dependencies(analysis_id);

CREATE TABLE IF NOT EXISTS code_chunks (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    file_id VARCHAR(36) NOT NULL REFERENCES repository_files(id) ON DELETE CASCADE,
    file_path VARCHAR(1024) NOT NULL,
    language VARCHAR(64) NOT NULL,
    symbol_name VARCHAR(255),
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    content TEXT NOT NULL,
    token_estimate INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_code_chunks_repo_analysis ON code_chunks(repository_id, analysis_id);

CREATE TABLE IF NOT EXISTS embeddings (
    id VARCHAR(36) PRIMARY KEY,
    chunk_id VARCHAR(36) NOT NULL REFERENCES code_chunks(id) ON DELETE CASCADE,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    model_name VARCHAR(128) NOT NULL,
    dimensions INTEGER NOT NULL DEFAULT 1536,
    embedding vector(1536) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_embeddings_repo_id ON embeddings(repository_id);

CREATE TABLE IF NOT EXISTS conversations (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL DEFAULT 'Repository Q&A',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_conversations_repo_user ON conversations(repository_id, user_id);

CREATE TABLE IF NOT EXISTS messages (
    id VARCHAR(36) PRIMARY KEY,
    conversation_id VARCHAR(36) NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL,
    content TEXT NOT NULL,
    citations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_messages_conversation ON messages(conversation_id);

CREATE TABLE IF NOT EXISTS generated_documentation (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doc_type VARCHAR(64) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    provenance_notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_docs_repo_type ON generated_documentation(repository_id, doc_type);

CREATE TABLE IF NOT EXISTS test_suggestions (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    target_file VARCHAR(1024) NOT NULL,
    framework VARCHAR(64) NOT NULL,
    priority VARCHAR(32) NOT NULL DEFAULT 'medium',
    coverage_status VARCHAR(64) NOT NULL DEFAULT 'uncovered',
    rationale TEXT NOT NULL,
    edge_cases_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    generated_code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_test_suggestions_repo ON test_suggestions(repository_id);

CREATE TABLE IF NOT EXISTS code_review_findings (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) REFERENCES repository_analyses(id) ON DELETE CASCADE,
    severity VARCHAR(32) NOT NULL,
    category VARCHAR(64) NOT NULL,
    file_path VARCHAR(1024) NOT NULL,
    line_start INTEGER NOT NULL DEFAULT 1,
    line_end INTEGER NOT NULL DEFAULT 1,
    evidence TEXT NOT NULL,
    explanation TEXT NOT NULL,
    suggested_fix TEXT NOT NULL,
    provenance VARCHAR(50) NOT NULL DEFAULT 'statically_inferred',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_review_findings_repo ON code_review_findings(repository_id);

CREATE TABLE IF NOT EXISTS security_findings (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    rule_id VARCHAR(100) NOT NULL,
    severity VARCHAR(32) NOT NULL,
    finding_status VARCHAR(64) NOT NULL DEFAULT 'potential_risk',
    file_path VARCHAR(1024) NOT NULL,
    line_start INTEGER NOT NULL DEFAULT 1,
    line_end INTEGER NOT NULL DEFAULT 1,
    evidence TEXT NOT NULL,
    explanation TEXT NOT NULL,
    remediation TEXT NOT NULL,
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_security_findings_repo ON security_findings(repository_id);

CREATE TABLE IF NOT EXISTS technical_debt_findings (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    analysis_id VARCHAR(36) NOT NULL REFERENCES repository_analyses(id) ON DELETE CASCADE,
    metric_name VARCHAR(100) NOT NULL,
    metric_value DOUBLE PRECISION NOT NULL,
    severity VARCHAR(32) NOT NULL,
    file_path VARCHAR(1024) NOT NULL,
    line_start INTEGER NOT NULL DEFAULT 1,
    line_end INTEGER NOT NULL DEFAULT 1,
    explanation TEXT NOT NULL,
    suggestion TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_debt_findings_repo ON technical_debt_findings(repository_id);

CREATE TABLE IF NOT EXISTS pull_requests (
    id VARCHAR(36) PRIMARY KEY,
    repository_id VARCHAR(36) NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    pr_number INTEGER NOT NULL,
    title VARCHAR(512) NOT NULL,
    author VARCHAR(255) NOT NULL DEFAULT '',
    state VARCHAR(32) NOT NULL DEFAULT 'open',
    head_branch VARCHAR(255) NOT NULL DEFAULT '',
    base_branch VARCHAR(255) NOT NULL DEFAULT '',
    changed_files_count INTEGER NOT NULL DEFAULT 0,
    additions INTEGER NOT NULL DEFAULT 0,
    deletions INTEGER NOT NULL DEFAULT 0,
    analysis_report_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    analyzed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_repo_pr_number UNIQUE (repository_id, pr_number)
);
CREATE INDEX IF NOT EXISTS ix_pull_requests_repo ON pull_requests(repository_id);

CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(128) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id VARCHAR(100),
    ip_address VARCHAR(64),
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_audit_logs_user ON audit_logs(user_id);
