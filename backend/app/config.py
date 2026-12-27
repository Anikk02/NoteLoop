from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"

class Settings(BaseSettings):
    database_url: str
    cors_origins: str = "http://localhost:5173,http://localhost:8081"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"
    gemini_live_model: str = "gemini-live-1"
    jwt_secret: str = "local-development-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 720
    model_config = SettingsConfigDict(env_file=ROOT_ENV_FILE, extra="ignore")

settings = Settings()
