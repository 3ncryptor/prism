"""A small job type used only by tests, and helpers to add and compare jobs.

Run as a program (`python -m tests.jobs`) it is a runner that a test can kill.
"""

import sys
import time
import uuid
from typing import Any

from pymongo import ASCENDING
from pymongo.database import Database

from prism.jobs.queue import JobQueue, JobRecord
from prism.jobs.results import save_result
from prism.jobs.runner import Step, run_jobs
from prism.store.database import get_database

TEST_LEASE_SECONDS = 1.0


def count_step(job: JobRecord) -> Step:
    """Writes one result per number, then a total made from the saved progress."""
    done = job.progress.get("done", 0)
    total = job.progress.get("total", 0)
    results = get_database()["testResults"]
    if done == job.payload["count"]:
        save_result(results, {"run": job.key, "n": "total"}, {"value": total}, job)
        return Step.finish()
    save_result(results, {"run": job.key, "n": done}, {"value": done * done}, job)
    time.sleep(job.payload.get("pause", 0))
    return Step.next("counting", {"done": done + 1, "total": total + done * done})


TEST_HANDLERS = {"test.count": count_step}


def create_indexes(database: Database) -> None:
    """The jobQueue indexes are copied from lib/db/indexes.ts, which creates the real ones."""
    jobs = database["jobQueue"]
    jobs.create_index("key", unique=True)
    jobs.create_index([("state", ASCENDING), ("runAfter", ASCENDING), ("leaseUntil", ASCENDING)])
    jobs.create_index("slot", unique=True, partialFilterExpression={"slot": {"$type": "number"}})
    database["testResults"].create_index([("run", ASCENDING), ("n", ASCENDING)], unique=True)


def add_job(database: Database, job_type: str = "test.count", **payload: Any) -> str:  # noqa: ANN401
    """Adds a job as the web app would. Returns its key."""
    job = JobRecord(
        id=uuid.uuid4().hex, key=f"test:{uuid.uuid4().hex}", type=job_type, payload=payload
    )
    database["jobQueue"].insert_one(job.model_dump(by_alias=True))
    times = dict.fromkeys(("runAfter", "createdAt", "updatedAt"), "$$NOW")
    database["jobQueue"].update_one({"key": job.key}, [{"$set": times}])
    return job.key


def read_job(database: Database, key: str) -> dict[str, Any]:
    job = database["jobQueue"].find_one({"key": key})
    assert job is not None
    return job


def read_results(database: Database, key: str) -> dict[Any, int]:
    rows = list(database["testResults"].find({"run": key}))
    values = {row["n"]: row["value"] for row in rows}
    assert len(rows) == len(values), "a result was written twice"
    return values


if __name__ == "__main__":
    queue = JobQueue(get_database()["jobQueue"], lease_seconds=TEST_LEASE_SECONDS)
    print("ready", flush=True)
    run_jobs(queue, TEST_HANDLERS, should_stop=lambda: False)
    sys.exit(0)
