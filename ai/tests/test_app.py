import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


@pytest.mark.parametrize(("database_up", "status"), [(True, "ok"), (False, "degraded")])
def test_health_reports_the_database(
    monkeypatch: pytest.MonkeyPatch, database_up: bool, status: str
) -> None:
    monkeypatch.setattr("prism.api.health.ping", lambda: database_up)

    response = client.get("/internal/health")

    assert response.status_code == 200
    assert response.json() == {"status": status, "database": "ok" if database_up else "down"}


def test_probe_is_off_unless_switched_on() -> None:
    assert client.post("/internal/probe", json={"seconds": 0}).status_code == 404


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_api_description_is_not_served(path: str) -> None:
    assert client.get(path).status_code == 404


def test_api_description_can_be_generated_offline() -> None:
    assert "/internal/health" in app.openapi()["paths"]
