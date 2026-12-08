from functools import lru_cache
from typing import Any

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Centralized application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "RepoPilot AI"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    @field_validator("debug", mode="before")
    @classmethod
    def _parse_debug_flag(cls, value: Any) -> bool:
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "on", "debug"}
        return bool(value)

    # Security & JWT
    secret_key: str = Field(
        default="repopilot-local-dev-secret-change-before-production-32chars",
        min_length=16,
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174"
    )

    # Database (defaults to local SQLite when Postgres env var is not supplied)
    database_url: str = "sqlite+aiosqlite:///./repopilot_local.db"
    database_sync_url: str = "sqlite:///./repopilot_local.db"

    # OpenAI / OpenAI-compatible LLM Pipeline (single source of truth)
    openai_api_key: str = ""
    openai_base_url: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dimensions: int = 1536
    ai_request_timeout_seconds: int = 45
    ai_max_context_tokens: int = 6000
    ai_max_output_tokens: int = 1500
    ai_retrieval_top_k: int = 8
    ai_similarity_threshold: float = 0.15

    # GitHub Scanner Controls & OAuth
    github_token: str = ""
    github_oauth_client_id: str = ""
    github_oauth_client_secret: str = ""
    github_oauth_redirect_uri: str = "http://localhost:8000/api/v1/auth/github/callback"
    github_request_timeout_seconds: int = 15
    scanner_max_files: int = 250
    scanner_max_file_size_bytes: int = 262144
    scanner_max_total_bytes: int = 10485760

    # Rate Limiting
    rate_limit_requests_per_minute: int = 120

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def has_openai_key(self) -> bool:
        key = self.openai_api_key.strip()
        return bool(key and not key.startswith("sk-your-"))

    @property
    def has_github_oauth(self) -> bool:
        return bool(self.github_oauth_client_id.strip() and self.github_oauth_client_secret.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
