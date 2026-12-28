from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from tests.signing import SECRET, signed_headers
from tests.test_security import BODY, PATH, make_client

pytestmark = pytest.mark.integration


@pytest.fixture
def client(database: Database, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    return make_client()


def test_only_one_of_many_copies_of_a_call_is_accepted(
    client: TestClient, database: Database
) -> None:
    headers = signed_headers("POST", PATH, BODY)

    with ThreadPoolExecutor(8) as pool:
        sent = [pool.submit(client.post, PATH, content=BODY, headers=headers) for _ in range(24)]
    statuses = [call.result().status_code for call in sent]

    assert sorted(statuses) == [200] + [401] * 23
    assert database["nonces"].count_documents({}) == 1
