from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "RepoPilot AI"
    github_token: str = ""
    github_api_base: str = "https://api.github.com"
    cors_origins: str = "http://localhost:5173"
    max_files: int = 500
    max_file_bytes: int = 300_000
    max_total_bytes: int = 12_000_000
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
