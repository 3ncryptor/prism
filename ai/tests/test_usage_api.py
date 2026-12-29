"""GET /internal/usage on a real MongoDB. Spec: buildPlan.md section 28, O7."""

import json
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from main import create_app
from prism.gateway.quota import pacific_day
from prism.gateway.roles import Models
from tests.signing import SECRET, signed_headers

pytestmark = pytest.mark.integration
PATH = "/internal/usage"
JUDGE = Models().judge
LIMIT = {
    "requestsPerMinute": 10,
    "tokensPerMinute": 100,
    "requestsPerDay": 10_000,
    "tokensPerDay": None,
}


@pytest.fixture
def service(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> TestClient:  # noqa: ARG001
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    for name in ("MODEL_JUDGE", "MODEL_EXTRACT", "MODEL_ASSIST", "AI_MODE", "AI_LIMITS"):
        monkeypatch.delenv(name, raising=False)
    return TestClient(create_app())


def get(client: TestClient, role: str = "ADMIN") -> Any:
    return client.get(PATH, headers=signed_headers("GET", PATH, b"", actor=("officer-1", role)))


def test_todays_use_beside_the_part_prism_may_use(
    jobs_database: Database, service: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_LIMITS", json.dumps({JUDGE: LIMIT}))
    today = pacific_day(datetime.now(UTC))
    jobs_database["aiQuota"].insert_many(
        [
            {"_id": f"{JUDGE}:{day}", "model": JUDGE, "day": day, "requests": n, "tokens": 5}
            for day, n in ((today, 160), ("2020-01-01", 900))
        ]
    )

    usage = get(service).json()

    assert usage["state"] == "ON"
    judge = next(model for model in usage["models"] if model["roles"] == ["judge"])
    assert (judge["requests"], judge["requestLimit"], judge["tokenLimit"]) == (160, 8000, None)
    assert [m["requestLimit"] for m in usage["models"] if m is not judge] == [None, None]


@pytest.mark.parametrize(
    ("name", "value", "state"),
    [("AI_MODE", "off", "OFF"), ("AI_LIMITS", "not json", "NOT_SET"), ("AI_MODE", "on", "NOT_SET")],
)
def test_it_says_why_ai_is_not_used(
    service: TestClient, monkeypatch: pytest.MonkeyPatch, name: str, value: str, state: str
) -> None:
    monkeypatch.setenv(name, value)
    assert get(service).json()["state"] == state


def test_only_an_officer_sees_it(service: TestClient) -> None:
    assert get(service, role="STUDENT").status_code == 403
