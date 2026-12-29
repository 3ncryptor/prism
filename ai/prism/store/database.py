import logging
import os
from functools import lru_cache
from typing import Any

from pymongo import MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

DEFAULT_DATABASE = "prism"
SERVER_WAIT_MS = 5_000

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_client() -> MongoClient[dict[str, Any]]:
    """One client per process. It keeps its own pool of connections."""
    uri = os.environ.get("MONGODB_URI")
    if not uri:
        raise RuntimeError("Missing required environment variable: MONGODB_URI")
    # An option written in the URI wins over the default given here.
    if "serverSelectionTimeoutMS" in uri:
        return MongoClient(uri)
    return MongoClient(uri, serverSelectionTimeoutMS=SERVER_WAIT_MS)


def get_database() -> Database[dict[str, Any]]:
    """MONGODB_DB picks the database, so staging and production can share a cluster."""
    name = os.environ.get("MONGODB_DB")
    if name:
        return get_client()[name]
    return get_client().get_default_database(DEFAULT_DATABASE)


def ping() -> bool:
    try:
        get_database().command("ping")
    except (PyMongoError, RuntimeError) as error:
        # The type only: a driver message can contain the server address.
        logger.error("Database check failed: %s", type(error).__name__)
        return False
    return True
