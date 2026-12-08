from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.security.token_vault import sanitize_user_preferences

ProvenanceType = Literal["verified", "statically_inferred", "ai_hypothesized"]


# --- Auth & User Schemas ---
class UserRegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    full_name: str = Field(default="", max_length=120)
    password: str = Field(min_length=8, max_length=128)


class UserLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class UserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=120)
    username: str | None = Field(default=None, min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    preferences_json: dict[str, Any] | None = None
    delete_preference_keys: list[str] | None = None
    current_password: str | None = None
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


class UserDeleteRequest(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class GithubTokenRequest(BaseModel):
    token: str = Field(min_length=10, max_length=512)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    username: str
    full_name: str
    role: str
    is_active: bool
    preferences_json: dict[str, Any]
    created_at: datetime

    @field_validator("preferences_json", mode="before")
    @classmethod
    def _sanitize_prefs(cls, value: Any) -> dict[str, Any]:
        return sanitize_user_preferences(value if isinstance(value, dict) else {})


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class AdminUserItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    username: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class AdminUsersResponse(BaseModel):
    users: list[AdminUserItem]
    total: int
    offset: int
    limit: int


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class AdminActivityItem(BaseModel):
    id: str
    username: str | None
    action: str
    resource_type: str
    resource_id: str | None
    created_at: datetime


class AdminOverviewResponse(BaseModel):
    users_total: int
    active_users: int
    disabled_users: int
    repositories_total: int
    analyses_total: int
    recent_activity: list[AdminActivityItem]


class AdminAnalysisSummary(BaseModel):
    id: str
    status: str
    progress_pct: int
    file_count: int
    total_lines: int
    branch: str
    commit_sha: str | None
    language_breakdown_json: dict[str, int]
    created_at: datetime


class AdminWorkspaceItem(BaseModel):
    id: str
    user_id: str
    owner_username: str
    owner_email: str
    owner_full_name: str
    full_name: str
    github_url: str
    description: str
    default_branch: str
    primary_language: str | None
    is_private: bool
    created_at: datetime
    updated_at: datetime
    latest_analysis: AdminAnalysisSummary | None


class AdminWorkspaceListResponse(BaseModel):
    workspaces: list[AdminWorkspaceItem]
    total: int
    offset: int
    limit: int


class AdminUserProfileResponse(BaseModel):
    user: UserResponse
    stats: dict[str, int]
    workspaces: list[AdminWorkspaceItem]
    recent_activity: list[AdminActivityItem]


class AdminWorkspaceDetailResponse(BaseModel):
    workspace: AdminWorkspaceItem
    analyses: list[AdminAnalysisSummary]
    feature_counts: dict[str, int]


# --- Repository Schemas ---
class RepositoryValidateRequest(BaseModel):
    github_url: str = Field(min_length=10, max_length=1024)
    branch: str | None = Field(default=None, max_length=120)


class RepositoryValidateResponse(BaseModel):
    valid: bool
    owner: str
    repo: str
    branch: str
    canonical_url: str
    full_name: str
    description: str = ""
    primary_language: str | None = None
    is_private: bool = False
    stars_count: int = 0
    forks_count: int = 0
    default_branch: str = "main"


class RepositoryCreateRequest(BaseModel):
    github_url: str = Field(min_length=10, max_length=1024)
    branch: str | None = None


class RepositoryAnalysisSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    repository_id: str
    branch: str
    commit_sha: str | None = None
    status: str
    progress_pct: int
    current_stage: str
    file_count: int
    total_lines: int
    total_bytes: int
    language_breakdown_json: dict[str, Any]
    summary_json: dict[str, Any]
    error_message: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    created_at: datetime


class RepositoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner: str
    name: str
    full_name: str
    github_url: str
    default_branch: str
    last_commit_sha: str | None = None
    description: str
    primary_language: str | None = None
    is_private: bool = False
    stars_count: int
    forks_count: int
    frameworks_json: list[str]
    manifests_json: list[str]
    entry_points_json: list[str]
    readme_excerpt: str
    created_at: datetime
    updated_at: datetime
    latest_analysis: RepositoryAnalysisSummary | None = None


class PaginatedRepositoriesResponse(BaseModel):
    items: list[RepositoryResponse]
    total: int
    page: int
    page_size: int


class AnalyzeRequest(BaseModel):
    branch: str | None = None
    run_sync: bool = False


# --- File & Symbol Schemas ---
class FileListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    path: str
    language: str
    size_bytes: int
    line_count: int
    is_test: bool
    is_entry_point: bool


class SymbolResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    file_path: str
    symbol_type: str
    name: str
    qualified_name: str
    language: str
    start_line: int
    end_line: int
    signature: str
    docstring: str
    provenance: str
    confidence: float


class FileDetailResponse(FileListItem):
    content: str
    symbols: list[SymbolResponse] = []


# --- Architecture & Dependencies ---
class ArchitectureNodeResponse(BaseModel):
    id: str
    node_key: str
    label: str
    node_type: str
    layer: str
    file_path: str | None = None
    provenance: str
    confidence: float
    metadata_json: dict[str, Any]


class ArchitectureEdgeResponse(BaseModel):
    id: str
    source_node_key: str
    target_node_key: str
    edge_type: str
    provenance: str
    confidence: float
    evidence: str


class ArchitectureGraphResponse(BaseModel):
    repository_id: str
    analysis_id: str | None = None
    nodes: list[ArchitectureNodeResponse]
    edges: list[ArchitectureEdgeResponse]
    limitations: list[str]


class DependencyGraphResponse(BaseModel):
    repository_id: str
    analysis_id: str | None = None
    total_edges: int
    internal_edges: int
    external_edges: int
    cycles: list[list[str]]
    topological_order: list[str]
    has_cycles: bool
    nodes: list[str]
    edges: list[dict[str, Any]]
    limitations: list[str]


# --- Impact Analysis ---
class ImpactAnalysisRequest(BaseModel):
    file_path: str = Field(min_length=1, max_length=1024)
    symbol_name: str | None = None


class ImpactAnalysisResponse(BaseModel):
    target_file: str
    symbol_name: str | None = None
    disclaimer: str
    confidence: float
    direct_dependents: list[str]
    transitive_dependents: list[str]
    direct_dependencies: list[str]
    dependent_symbols: list[str] = []
    breaking_change_risks: list[str] = []
    related_api_endpoints: list[str]
    potentially_affected_tests: list[dict[str, str]]
    impact_graph: dict[str, Any]
    evidence: list[str]


# --- AI Chat ---
class ChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=4000)
    conversation_id: str | None = None


class Citation(BaseModel):
    file_path: str
    start_line: int
    end_line: int
    symbol_name: str | None = None
    score: float
    snippet: str


class ChatMessageResponse(BaseModel):
    id: str
    role: str
    content: str
    citations: list[Citation] = []
    evidence_summary: dict[str, Any] = {}
    created_at: datetime


class ChatResponse(BaseModel):
    conversation_id: str
    answer: str
    citations: list[Citation]
    evidence_summary: dict[str, Any]
    model_used: str
    grounded: bool
    confidence_score: float = 0.0
    confidence_label: str = "low"


class ConversationResponse(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[ChatMessageResponse] = []


# --- Code Review, Security, Technical Debt ---
class CodeReviewRequest(BaseModel):
    file_path: str | None = None
    diff_text: str | None = None


class CodeReviewFindingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    severity: str
    category: str
    file_path: str
    line_start: int
    line_end: int
    evidence: str
    explanation: str
    suggested_fix: str
    provenance: str


class SecurityFindingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    rule_id: str
    severity: str
    finding_status: str
    file_path: str
    line_start: int
    line_end: int
    evidence: str
    explanation: str
    remediation: str
    confidence: float


class TechnicalDebtFindingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    metric_name: str
    metric_value: float
    severity: str
    file_path: str
    line_start: int
    line_end: int
    explanation: str
    suggestion: str


# --- Test Suggestions & Documentation ---
class TestSuggestionRequest(BaseModel):
    file_path: str | None = None
    framework: Literal["auto", "pytest", "vitest"] = "auto"


class TestSuggestionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    target_file: str
    framework: str
    priority: str
    coverage_status: str
    rationale: str
    edge_cases_json: list[str]
    generated_code: str


class DocumentationGenerateRequest(BaseModel):
    doc_type: Literal["readme", "architecture", "api", "onboarding", "agents", "module"]
    target_file: str | None = None


class DocumentationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    doc_type: str
    title: str
    content: str
    version: int
    provenance_notes: str
    created_at: datetime


# --- Pull Requests ---
class PullRequestAnalyzeRequest(BaseModel):
    pr_number: int = Field(ge=1)


class PullRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    pr_number: int
    title: str
    author: str
    state: str
    head_branch: str
    base_branch: str
    changed_files_count: int
    additions: int
    deletions: int
    analysis_report_json: dict[str, Any]
    analyzed_at: datetime | None = None
