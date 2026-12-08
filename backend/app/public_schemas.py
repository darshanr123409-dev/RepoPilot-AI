from pydantic import BaseModel, Field


class RepositoryRequest(BaseModel):
    url: str = Field(min_length=12, max_length=500)


class RepositoryMetadata(BaseModel):
    owner: str
    name: str
    full_name: str
    description: str | None = None
    html_url: str
    default_branch: str
    stars: int
    forks: int
    language: str | None = None
    updated_at: str | None = None


class Finding(BaseModel):
    title: str
    category: str
    severity: str
    path: str
    line: int | None = None
    evidence: str
    recommendation: str


class Symbol(BaseModel):
    name: str
    kind: str
    path: str
    line: int


class RepositoryAnalysis(BaseModel):
    id: str
    repository: RepositoryMetadata
    commit_sha: str
    scanned_at: str
    total_files: int
    analyzed_files: int
    total_bytes: int
    languages: dict[str, int]
    frameworks: list[str]
    entry_points: list[str]
    readme_excerpt: str | None
    file_tree: list[str]
    symbols: list[Symbol]
    dependencies: dict[str, list[str]]
    findings: list[Finding]
    limitations: list[str]
