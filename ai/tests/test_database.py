from collections.abc import Iterator

import pytest

from prism.store.database import get_client, get_database


@pytest.fixture(autouse=True)
def fresh_client(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("MONGODB_URI", "mongodb://localhost:1/fromAddress")
    monkeypatch.delenv("MONGODB_DB", raising=False)
    get_client.cache_clear()
    yield
    get_client().close()
    get_client.cache_clear()


def test_uses_the_database_named_in_the_address() -> None:
    assert get_database().name == "fromAddress"


def test_mongodb_db_wins_over_the_address(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONGODB_DB", "prodDB")

    assert get_database().name == "prodDB"
