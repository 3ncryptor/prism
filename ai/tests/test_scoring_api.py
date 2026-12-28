import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from main import create_app
from tests.signing import SECRET, signed_headers

PATH = "/internal/scoring"

pytestmark = pytest.mark.integration


@pytest.fixture
def client(database: Database, monkeypatch: pytest.MonkeyPatch) -> TestClient:  # noqa: ARG001
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    return TestClient(create_app())


def test_shows_the_shipped_numbers_until_a_release_changes_them(
    client: TestClient, database: Database
) -> None:
    first = client.get(PATH, headers=signed_headers("GET", PATH)).json()
    assert (first["version"], first["groups"]["strong"]) == (1, 75)

    values = {"version": 2, "groups": {"strong": 80}}
    database["settings"].insert_one({"status": "active", "values": values})
    second = client.get(PATH, headers=signed_headers("GET", PATH)).json()
    assert (second["version"], second["groups"]["strong"]) == (2, 80)


def test_is_for_officers(client: TestClient) -> None:
    headers = signed_headers("GET", PATH, actor=("s1", "STUDENT"))
    assert client.get(PATH, headers=headers).status_code == 403
