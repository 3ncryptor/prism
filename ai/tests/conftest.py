import subprocess
import time
import uuid
from collections.abc import Iterator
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
    deadline = time.monotonic() + START_SECONDS
    while True:
        try:
            with MongoClient[dict[str, Any]](uri, serverSelectionTimeoutMS=1_000) as client:
                client.admin.command("ping")
                return
        except PyMongoError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.5)


@pytest.fixture(scope="session")
def mongo_server() -> Iterator[str]:
    """A throwaway MongoDB on a random port. Never the one named in .env."""
    container = _docker("run", "--rm", "-d", "-p", "127.0.0.1:0:27017", IMAGE)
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
