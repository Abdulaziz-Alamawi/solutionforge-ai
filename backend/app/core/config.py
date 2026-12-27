import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def default_data_dir() -> Path:
    override = os.environ.get("SOLUTIONFORGE_DATA_DIR")
    if override:
        return Path(override).expanduser().resolve()
    local = os.environ.get("LOCALAPPDATA")
    if local:
        return Path(local) / "SolutionForgeAI"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "solutionforge-ai"


DATA_DIR = default_data_dir()
BACKEND_DIR = Path(__file__).resolve().parents[2]


class ModelPrice(BaseModel):
    input: float = Field(ge=0)
    output: float = Field(ge=0)
    cached_input: float | None = Field(default=None, ge=0)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(DATA_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: Literal["development", "test", "production"] = "development"
    data_dir: Path = DATA_DIR
    secret_key: SecretStr = SecretStr("")
    initial_setup_token: SecretStr = SecretStr("")
    database_url: str = ""
    frontend_url: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    log_level: str = "INFO"

    session_cookie_name: str = "sf_session"
    session_hours: int = Field(default=24, ge=1, le=720)
    cookie_secure: bool = False
    require_email_verification: bool = False
    trusted_proxy: bool = False

    ai_provider: Literal["openai"] = "openai"
    openai_api_key: SecretStr = SecretStr("")
    ai_timeout_seconds: float = Field(default=120, gt=0)
    ai_max_retries: int = Field(default=2, ge=0, le=5)
    model_config_path: Path = BACKEND_DIR / "config" / "models.json"
    ai_model_fast: str = ""
    ai_model_standard: str = ""
    ai_model_advanced: str = ""
    ai_model_embedding: str = ""
    ai_agent_models: str = "{}"
    ai_model_prices: str = "{}"

    storage_backend: Literal["local", "s3"] = "local"
    storage_path: str = ""
    s3_bucket: str = ""
    s3_endpoint_url: str = ""
    s3_region: str = "auto"
    s3_access_key_id: SecretStr = SecretStr("")
    s3_secret_access_key: SecretStr = SecretStr("")
    max_upload_mb: int = Field(default=15, ge=1, le=100)
    max_documents_per_project: int = Field(default=20, ge=1, le=200)
    ocr_enabled: bool = True
    tesseract_cmd: str = "tesseract"

    research_provider: Literal["none", "tavily", "brave"] = "none"
    tavily_api_key: SecretStr = SecretStr("")
    brave_search_api_key: SecretStr = SecretStr("")
    research_cache_hours: int = Field(default=168, ge=0)

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    smtp_starttls: bool = True

    trial_days: int = Field(default=14, ge=1)
    trial_projects: int = Field(default=2, ge=0)
    trial_analyses: int = Field(default=3, ge=0)

    max_revisions: int = Field(default=2, ge=0, le=5)
    max_agent_executions: int = Field(default=60, ge=1)
    max_workflow_seconds: int = Field(default=1800, ge=10)
    max_parallel_agents: int = Field(default=3, ge=1, le=10)
    max_concurrent_workflows: int = Field(default=2, ge=1, le=20)
    workflow_cost_limit_usd: float = Field(default=3.0, gt=0)
    project_cost_limit_usd: float = Field(default=6.0, gt=0)
    user_cost_limit_usd: float = Field(default=10.0, gt=0)
    global_cost_limit_usd: float = Field(default=100.0, gt=0)
    global_daily_cost_limit_usd: float = Field(default=20.0, gt=0)
    user_token_limit: int = Field(default=2_000_000, ge=1)
    qa_min_score: float = Field(default=70, ge=0, le=100)

    rate_limit_enabled: bool = True
    auth_rate_limit: int = Field(default=10, ge=1)
    api_rate_limit: int = Field(default=300, ge=1)
    ai_rate_limit: int = Field(default=10, ge=1)
    workers_enabled: bool = True

    @model_validator(mode="after")
    def validate_settings(self) -> "Settings":
        if self.database_url.startswith("postgres://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgres://") :]
        elif self.database_url.startswith("postgresql://"):
            self.database_url = "postgresql+psycopg://" + self.database_url[len("postgresql://") :]
        if not self.database_url:
            raise ValueError("DATABASE_URL is not configured. Run scripts/setup_local.py or set DATABASE_URL.")
        secret = self.secret_key.get_secret_value()
        if len(secret) < 32:
            raise ValueError("SECRET_KEY must contain at least 32 characters.")
        setup_token = self.initial_setup_token.get_secret_value()
        if setup_token and not 32 <= len(setup_token) <= 200:
            raise ValueError("INITIAL_SETUP_TOKEN must contain between 32 and 200 characters.")
        if self.environment == "production":
            if not self.cookie_secure:
                raise ValueError("COOKIE_SECURE must be true in production.")
            if not self.database_url.startswith("postgresql"):
                raise ValueError("Production requires PostgreSQL.")
            if not self.frontend_url.startswith("https://"):
                raise ValueError("FRONTEND_URL must use HTTPS in production.")
            if "*" in self.allowed_origins:
                raise ValueError("Wildcard CORS origins are not allowed in production.")
        if self.storage_backend == "s3" and not self.s3_bucket:
            raise ValueError("S3_BUCKET is required when STORAGE_BACKEND=s3.")
        for name in ("ai_agent_models", "ai_model_prices"):
            value = json.loads(getattr(self, name) or "{}")
            if not isinstance(value, dict):
                raise ValueError(f"{name.upper()} must be a JSON object.")
        return self

    @property
    def allowed_origins(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        front = self.frontend_url.rstrip("/")
        if front and front not in origins:
            origins.append(front)
        return origins

    @property
    def files_dir(self) -> Path:
        return Path(self.storage_path) if self.storage_path else self.data_dir / "storage"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
