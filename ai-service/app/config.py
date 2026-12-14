import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    port: int = int(os.getenv("PORT", "8001"))
    city_id: str = os.getenv("CITY_ID", "mumbai")
    service_name: str = "goldenhour-ai"
    version: str = "0.1.0"


settings = Settings()

