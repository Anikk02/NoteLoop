from pathlib import Path
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

class Settings(BaseSettings):
    database_url: str
    cors_origins: str = "http://localhost:5173,http://localhost:8081"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"
    gemini_live_model: str = "gemini-4-live"
    jwt_secret: str = "local-development-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 720
    database_pool_size: int = 5
    database_max_overflow: int = 10
    database_pool_timeout_seconds: int = 30
    database_pool_recycle_seconds: int = 1800

    @field_validator("database_url", mode="before")
    @classmethod
    def use_psycopg3_driver(cls, value: str) -> str:
        # Hosted Postgres providers commonly give a generic URL, which SQLAlchemy
        # otherwise interprets as a request for the uninstalled psycopg2 driver.
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return "postgresql+psycopg://" + value.removeprefix("postgres://")
            if value.startswith("postgresql://"):
                return "postgresql+psycopg://" + value.removeprefix("postgresql://")
        return value

    model_config = SettingsConfigDict(env_file=ROOT_ENV_FILE, extra="ignore")

settings = Settings()
