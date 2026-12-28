"""Does this MongoDB support what Prism needs? Used in features 0.6 (local) and 7.4 (Atlas Free).

Writes made-up data to a new database, checks each feature, then drops that database:

    MONGODB_URI=... uv run python -m checks.search
"""

import json
import sys
import time
import uuid
from collections.abc import Callable
from typing import Any

import numpy as np
from bson.binary import Binary, BinaryVectorDtype
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from pymongo.operations import SearchIndexModel

from prism.store.database import get_client

ITEMS = 10_000
STUDENTS = 500
VECTOR_SIZE = 384
TOPICS = ["React", "Kubernetes", "PostgreSQL", "PyTorch", "Figma", "Kafka", "Excel", "Docker"]
QUERIES = 20
TOP = 10
INDEX_WAIT_SECONDS = 120
# How far items spread around their topic. Real vectors also form groups; pure noise would not.
SPREAD = 0.06

type Items = Collection[dict[str, Any]]


def to_binary(vector: np.ndarray) -> Binary:
    return Binary.from_vector(vector.tolist(), BinaryVectorDtype.FLOAT32)


def make_items() -> tuple[np.ndarray, list[dict[str, Any]]]:
    rng = np.random.default_rng(7)
    centres = rng.normal(size=(len(TOPICS), VECTOR_SIZE))
    centres /= np.linalg.norm(centres, axis=1, keepdims=True)
    topic = rng.integers(len(TOPICS), size=ITEMS)
    vectors = centres[topic] + rng.normal(scale=SPREAD, size=(ITEMS, VECTOR_SIZE))
    vectors = (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).astype(np.float32)
    documents = [
        {
            "_id": f"p{i}",
            "studentId": f"s{i % STUDENTS}",
            "text": f"Built project {i} with {TOPICS[topic[i]]}",
            "isPublished": bool(i % 5),
            "batch": 2028 if i % 3 else 2027,
            "vector": to_binary(vectors[i]),
        }
        for i in range(ITEMS)
    ]
    return vectors, documents


def create_indexes(items: Items) -> float:
    start = time.perf_counter()
    filters = [{"type": "filter", "path": path} for path in ("isPublished", "batch")]
    vector = {
        "type": "vector",
        "path": "vector",
        "numDimensions": VECTOR_SIZE,
        "similarity": "dotProduct",
    }
    items.create_search_indexes(
        [
            SearchIndexModel(name="words", definition={"mappings": {"dynamic": True}}),
            SearchIndexModel(
                name="meaning", type="vectorSearch", definition={"fields": [vector, *filters]}
            ),
        ]
    )
    while time.perf_counter() - start < INDEX_WAIT_SECONDS:
        if all(index.get("queryable") for index in items.list_search_indexes()):
            return time.perf_counter() - start
        time.sleep(1)
    raise TimeoutError("Search indexes were not ready in time")


def vector_stage(vector: np.ndarray, limit: int = TOP) -> dict[str, Any]:
    return {
        "$vectorSearch": {
            "index": "meaning",
            "path": "vector",
            "queryVector": to_binary(vector),
            "numCandidates": limit * 20,
            "limit": limit,
            "filter": {"isPublished": True, "batch": 2028},
        }
    }


def word_stage(word: str) -> dict[str, Any]:
    return {"$search": {"index": "words", "text": {"query": word, "path": "text"}}}


def check_words(items: Items) -> str:
    found = list(items.aggregate([word_stage("Kubernetes"), {"$limit": TOP}]))
    if len(found) != TOP or any("Kubernetes" not in item["text"] for item in found):
        raise ValueError("$search returned the wrong items")
    return f"{TOP} of {TOP} right"


def check_vectors(items: Items, vectors: np.ndarray, documents: list[dict[str, Any]]) -> str:
    allowed = np.array([d["isPublished"] and d["batch"] == 2028 for d in documents])
    shared, times = 0, []
    for i in range(QUERIES):
        exact = np.argsort(-np.where(allowed, vectors @ vectors[i], -2))[:TOP]
        start = time.perf_counter()
        found = list(items.aggregate([vector_stage(vectors[i]), {"$project": {"_id": 1}}]))
        times.append((time.perf_counter() - start) * 1000)
        shared += len({f"p{n}" for n in exact} & {item["_id"] for item in found})
        if any(not allowed[int(item["_id"][1:])] for item in found):
            raise ValueError("$vectorSearch ignored a filter")
    recall = shared / (QUERIES * TOP)
    return f"filters respected, recall {recall:.0%} of exact, median {np.median(times):.0f} ms"


def check_both(items: Items, vectors: np.ndarray) -> str:
    """The two lists that fuse.py merges. $rankFusion is not used: 8.0 can refuse it (D89)."""
    start = time.perf_counter()
    by_words = [word_stage("Kafka"), {"$match": {"isPublished": True}}, {"$limit": 50}]
    found = [list(items.aggregate(p)) for p in ([vector_stage(vectors[0], 50)], by_words)]
    if [len(part) for part in found] != [50, 50]:
        raise ValueError("One of the two searches returned too few items")
    return f"{(time.perf_counter() - start) * 1000:.0f} ms"


def check_transaction(items: Items) -> str:
    client = items.database.client
    with client.start_session() as session:
        with session.start_transaction():
            items.update_one({"_id": "p0"}, {"$set": {"text": "changed"}}, session=session)
            items.update_one({"_id": "p1"}, {"$set": {"text": "changed"}}, session=session)
        session.start_transaction()
        items.update_one({"_id": "p2"}, {"$set": {"text": "changed"}}, session=session)
        session.abort_transaction()
    if items.count_documents({"text": "changed"}) != 2:
        raise ValueError("The transaction was not all-or-nothing")
    return "commits together, undoes together"


def main() -> int:
    client = get_client()
    database = client[f"prism_check_{uuid.uuid4().hex[:8]}"]
    items = database["proofItems"]
    vectors, documents = make_items()
    checks: dict[str, Callable[[], str]] = {
        "search indexes ready": lambda: f"{create_indexes(items):.0f} s",
        "$search": lambda: check_words(items),
        "$vectorSearch": lambda: check_vectors(items, vectors, documents),
        "both searches": lambda: check_both(items, vectors),
        "transaction": lambda: check_transaction(items),
    }
    failed = 0
    try:
        start = time.perf_counter()
        items.insert_many(documents)
        size = database.command("collStats", "proofItems")["size"] / 1e6
        seconds = time.perf_counter() - start
        report = {
            "server": client.server_info()["version"],
            "insert": f"{ITEMS} items, {size:.0f} MB, {seconds:.1f} s",
        }
        for name, check in checks.items():
            try:
                report[name] = f"ok: {check()}"
            except (PyMongoError, ValueError, TimeoutError) as error:
                failed += 1
                report[name] = f"FAILED: {type(error).__name__}: {error}"
        json.dump(report, sys.stdout, indent=2)
        print()
    finally:
        client.drop_database(database.name)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
