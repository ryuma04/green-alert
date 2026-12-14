from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.config import settings

app = FastAPI(
    title="Golden-Hour AI Service",
    description="Clinical triage extraction, Mumbai corridor ETA prediction, readiness decay, and hospital ranking.",
    version=settings.version,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:8080"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    city_id: str
    timestamp: str


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.service_name,
        version=settings.version,
        city_id=settings.city_id,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@app.get("/ai/status")
def ai_status() -> dict:
    return {
        "service": settings.service_name,
        "city_id": settings.city_id,
        "modules": [
            "triage-nlp",
            "corridor-eta-predictor",
            "readiness-staleness-model",
            "multi-objective-hospital-ranker",
        ],
    }

