import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    response = client.get("/internal/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_api_description_is_not_served(path: str) -> None:
    assert client.get(path).status_code == 404


def test_api_description_can_be_generated_offline() -> None:
    assert "/internal/health" in app.openapi()["paths"]
