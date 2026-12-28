import subprocess
import time
import uuid
from collections.abc import Iterator
from contextlib import suppress
from typing import Any

import pytest
from pymongo import MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

from prism.store.database import get_client
from tests.jobs import create_indexes

IMAGE = "mongo:8.0"
START_SECONDS = 60


def _docker(*arguments: str) -> str:
    done = subprocess.run(  # noqa: S603
        ["docker", *arguments],  # noqa: S607
        check=True,
        capture_output=True,
        text=True,
    )
    return done.stdout.strip()


def _wait_until_ready(uri: str) -> None:
    """Also makes it a replica set of one, because transactions need one."""
    deadline = time.monotonic() + START_SECONDS
    options: dict[str, Any] = {"directConnection": True, "serverSelectionTimeoutMS": 1_000}
    members = [{"_id": 0, "host": "localhost:27017"}]
    while time.monotonic() < deadline:
        with MongoClient[dict[str, Any]](uri, **options) as client, suppress(PyMongoError):
            if client.admin.command("hello")["isWritablePrimary"]:
                return
            # Refused while it already is one and only waits to become the primary.
            client.admin.command("replSetInitiate", {"_id": "rs0", "members": members})
        time.sleep(0.2)
    raise TimeoutError("MongoDB was not ready in time")


@pytest.fixture(scope="session")
def mongo_server() -> Iterator[str]:
    """A throwaway MongoDB on a random port. Never the one named in .env."""
    container = _docker("run", "--rm", "-d", "-p", "127.0.0.1:0:27017", IMAGE, "--replSet", "rs0")
    try:
        port = _docker("port", container, "27017/tcp").rsplit(":", 1)[1]
        uri = f"mongodb://127.0.0.1:{port}"
        _wait_until_ready(uri)
        yield uri
    finally:
        _docker("stop", container)


@pytest.fixture
def database(mongo_server: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Database]:
    """An empty database. The service's own client points at it too."""
    uri = f"{mongo_server}/prism_test_{uuid.uuid4().hex[:8]}?directConnection=true"
    monkeypatch.setenv("MONGODB_URI", uri)
    get_client.cache_clear()
    client = get_client()
    database = client.get_default_database()
    yield database
    client.drop_database(database.name)
    client.close()
    get_client.cache_clear()


@pytest.fixture
def jobs_database(database: Database) -> Database:
    create_indexes(database)
    return database
