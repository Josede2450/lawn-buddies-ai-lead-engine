"""Application configuration loaded from environment variables (.env supported).

No secret has a usable production default: JWT_SECRET must be provided, and the
app refuses to start with the placeholder value outside of test mode.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent

PLACEHOLDER_SECRET = "change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Lawn Buddies — AI Lead Engine"
    environment: str = "development"  # development | test | production

    # Network: bind to localhost by default.
    api_host: str = "127.0.0.1"
    api_port: int = 8000
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"])

    # Storage
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'lawn_buddies.db').as_posix()}"

    # Auth
    jwt_secret: str = PLACEHOLDER_SECRET
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 120
    cookie_name: str = "lb_session"
    cookie_secure: bool = False  # set True behind HTTPS

    # Local AI (Ollama)
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:7b"
    ollama_fallback_model: str = "qwen2.5:3b"
    ollama_embed_model: str = "nomic-embed-text"
    ollama_timeout_seconds: float = 120.0
    ollama_max_retries: int = 2  # bounded: total attempts = 1 + retries
    llm_temperature: float = 0.0

    # Limits
    max_upload_bytes: int = 1_000_000
    max_import_rows: int = 1000
    max_message_chars: int = 5000
    capture_rate_limit_per_minute: int = 10
    login_rate_limit_per_minute: int = 5

    # Paths
    knowledge_base_dir: Path = PROJECT_ROOT / "knowledge_base"
    sample_data_dir: Path = PROJECT_ROOT / "sample_data"
    evaluation_data_dir: Path = PROJECT_ROOT / "evaluation_data"
    reports_dir: Path = PROJECT_ROOT / "reports"

    # Background worker (disabled in unit tests so processing is explicit)
    enable_worker: bool = True

    @property
    def is_test(self) -> bool:
        return self.environment == "test"


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.jwt_secret == PLACEHOLDER_SECRET and not settings.is_test:
        raise RuntimeError(
            "JWT_SECRET is not configured. Run scripts/setup (or copy .env.example to .env "
            "and set JWT_SECRET to a long random value)."
        )
    return settings
