from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "goldenhour-ai"
    assert data["city_id"] == "mumbai"


def test_ai_status() -> None:
    response = client.get("/ai/status")
    assert response.status_code == 200
    data = response.json()
    assert "triage-nlp" in data["modules"]

