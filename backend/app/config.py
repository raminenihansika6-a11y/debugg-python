from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    database_url: str = "sqlite:///./debugg.db"
    secret_key: str = "change-me-in-production"  # set SECRET_KEY in the environment
    access_token_minutes: int = 60 * 24
    # Dev (admin) account is created from env vars, never hardcoded in the client.
    dev_email: str = ""
    dev_password: str = ""



settings = Settings()
