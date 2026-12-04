from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_timeout_ms: int = Field(default=30_000, ge=1_000, le=120_000)
    gemini_retry_attempts: int = Field(default=3, ge=1, le=5)
    internal_service_key: str = ""
    min_cluster_samples: int = 15
    host: str = "0.0.0.0"
    port: int = 8000

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
