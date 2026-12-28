import pytest

from prism.store import database


def test_missing_uri_names_the_variable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MONGODB_URI", raising=False)
    database.get_client.cache_clear()

    with pytest.raises(RuntimeError, match="MONGODB_URI"):
        database.get_client()


def test_ping_is_false_when_the_server_is_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MONGODB_URI", "mongodb://127.0.0.1:1/x?serverSelectionTimeoutMS=50")
    database.get_client.cache_clear()

    assert database.ping() is False

    database.get_client().close()
    database.get_client.cache_clear()
