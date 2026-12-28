import subprocess
import time
from collections.abc import Iterator

import pytest
from pymongo import MongoClient
from pymongo.errors import PyMongoError


def run(*command: str) -> str:
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout.strip()  # noqa: S603


@pytest.fixture(scope="session")
def mongo_uri() -> Iterator[str]:
    """A throwaway MongoDB, reachable only from this machine. Never the one in .env."""
    container = run("docker", "run", "--rm", "-d", "-p", "127.0.0.1::27017", "mongo:8.0")
    try:
        port = run("docker", "port", container, "27017").rsplit(":", 1)[1]
        uri = f"mongodb://127.0.0.1:{port}/gateway_test"
        wait_until_up(uri)
        yield uri
    finally:
        run("docker", "stop", "-t", "1", container)


def wait_until_up(uri: str) -> None:
    deadline = time.monotonic() + 60
    with MongoClient(uri, serverSelectionTimeoutMS=500) as client:
        while True:
            try:
                client.admin.command("ping")
                return
            except PyMongoError:
                if time.monotonic() > deadline:
                    raise
                time.sleep(0.3)
