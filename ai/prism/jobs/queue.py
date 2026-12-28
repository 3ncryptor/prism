"""Jobs in MongoDB: claim with a lease, save, release, retry (buildPlan.md sections 5.3 and 19.1).

The web app adds jobs (lib/db/repositories/jobQueueRepository.ts) and this module moves
them on. All times come from the database clock, so two machines can't disagree.
"""

import random
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from pymongo import ASCENDING, ReturnDocument
from pymongo.collection import Collection
from pymongo.errors import DuplicateKeyError

LEASE_SECONDS = 60.0
MAX_ATTEMPTS = 3
MAX_RUNNERS = 2
RETRY_BASE_SECONDS = 5
RETRY_GROWTH = 4

type Changes = dict[str, Any]


class LeaseLostError(Exception):
    """Another runner has this job now. Stop working on it and write nothing more."""


class JobRecord(BaseModel):
    """One document in `jobQueue`. A new job has these defaults, and times set by the database."""

    model_config = ConfigDict(alias_generator=to_camel, validate_by_name=True, frozen=True)

    id: str = Field(alias="_id")
    key: str
    type: str
    payload: dict[str, Any] = {}
    student_id: str | None = None
    state: Literal["WAITING", "RUNNING", "DONE", "FAILED"] = "WAITING"
    stage: str | None = None
    progress: dict[str, Any] = {}
    # Tries of the current step. A saved step starts the count again.
    attempts: int = 0
    claim: int = 0
    lease_until: datetime | None = None
    slot: int | None = None
    run_after: datetime | None = None
    wait_reason: str | None = None
    error: dict[str, str] | None = None
    restart_asked_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
    finished_at: datetime | None = None


def retry_delay(attempt: int, chance: float) -> float:
    """Seconds to wait after failed try number `attempt`. `chance` is 0 to 1, so jobs spread out."""
    return RETRY_BASE_SECONDS * RETRY_GROWTH ** (attempt - 1) * (0.5 + chance)


def _from_now(seconds: float) -> dict[str, Any]:
    milliseconds = round(seconds * 1000)
    return {"$dateAdd": {"startDate": "$$NOW", "unit": "millisecond", "amount": milliseconds}}


def _is_past(field: str) -> dict[str, Any]:
    return {"$expr": {"$lte": [f"${field}", "$$NOW"]}}


def _plain(value: object) -> dict[str, Any]:
    """Data, not an instruction: MongoDB would read a text such as "$stage" as a field."""
    return {"$literal": value}


def _put_back(run_after: object, reason: str | None = None) -> Changes:
    return {
        "state": "WAITING",
        "leaseUntil": None,
        "slot": None,
        "runAfter": run_after,
        "waitReason": _plain(reason),
    }


def _failed(code: str, message: str) -> Changes:
    return {
        "state": "FAILED",
        "leaseUntil": None,
        "slot": None,
        "error": _plain({"code": code, "message": message}),
        "finishedAt": "$$NOW",
    }


class JobQueue:
    def __init__(
        self, jobs: Collection[dict[str, Any]], lease_seconds: float = LEASE_SECONDS
    ) -> None:
        self._jobs = jobs
        self.lease_seconds = lease_seconds

    def claim(self) -> JobRecord | None:
        """Takes one job, or nothing if none is ready or enough runners are at work."""
        self._fail_jobs_that_stop_their_runner()
        # Expired jobs first. They still hold a runner slot, so they must not be left behind.
        expired = {"state": "RUNNING", **_is_past("leaseUntil")}
        return self._take(expired, "leaseUntil", {}) or self._take_waiting()

    def _take_waiting(self) -> JobRecord | None:
        waiting = {"state": "WAITING", **_is_past("runAfter")}
        for slot in range(1, MAX_RUNNERS + 1):
            try:
                return self._take(waiting, "runAfter", {"slot": slot})
            except DuplicateKeyError:
                continue  # `slot` is unique, so another runner has this one
        return None

    def _take(self, ready: dict[str, Any], oldest: str, changes: Changes) -> JobRecord | None:
        document = self._jobs.find_one_and_update(
            ready,
            [
                {
                    "$set": {
                        "state": "RUNNING",
                        "claim": {"$add": ["$claim", 1]},
                        "attempts": {"$add": ["$attempts", 1]},
                        "leaseUntil": _from_now(self.lease_seconds),
                        "waitReason": None,
                        "updatedAt": "$$NOW",
                        **changes,
                    }
                }
            ],
            sort=[(oldest, ASCENDING)],
            return_document=ReturnDocument.AFTER,
        )
        return JobRecord.model_validate(document) if document else None

    def _fail_jobs_that_stop_their_runner(self) -> None:
        self._jobs.update_many(
            {
                "state": "RUNNING",
                "attempts": {"$gte": MAX_ATTEMPTS},
                **_is_past("leaseUntil"),
            },
            [
                {
                    "$set": {
                        **_failed("STOPPED", "This work stopped several times without an answer"),
                        "updatedAt": "$$NOW",
                    }
                }
            ],
        )

    def _write(self, job: JobRecord, changes: Changes) -> None:
        """Every change goes through here: it applies only while `job.claim` is the newest."""
        result = self._jobs.update_one(
            {"_id": job.id, "claim": job.claim, "state": "RUNNING"},
            [{"$set": {**changes, "updatedAt": "$$NOW"}}],
        )
        if result.matched_count == 0:
            raise LeaseLostError(job.id)

    def renew(self, job: JobRecord) -> None:
        self._write(job, {"leaseUntil": _from_now(self.lease_seconds)})

    def save_step(self, job: JobRecord, stage: str, progress: dict[str, Any]) -> JobRecord:
        """Saves a finished step. The next one starts with its first try."""
        self._write(
            job,
            {
                "stage": _plain(stage),
                "progress": _plain(progress),
                "attempts": 1,
                "error": None,
                "leaseUntil": _from_now(self.lease_seconds),
            },
        )
        return job.model_copy(update={"stage": stage, "progress": progress, "attempts": 1})

    def finish(self, job: JobRecord) -> None:
        done = {"state": "DONE", "leaseUntil": None, "slot": None, "error": None}
        self._write(job, {**done, "finishedAt": "$$NOW"})

    def release(self, job: JobRecord) -> None:
        """Time is up. The next runner continues, after jobs that waited longer."""
        self._write(job, {**_put_back("$$NOW"), "attempts": 0})

    def postpone(self, job: JobRecord, seconds: float, reason: str) -> None:
        """Nothing failed, but the work can't go on yet, for example until the quota resets."""
        self._write(job, {**_put_back(_from_now(seconds), reason), "attempts": 0})

    def retry(self, job: JobRecord, code: str, message: str) -> None:
        if job.attempts >= MAX_ATTEMPTS:
            self.fail(job, code, message)
            return
        delay = retry_delay(job.attempts, random.random())  # noqa: S311
        error = _plain({"code": code, "message": message})
        self._write(job, {**_put_back(_from_now(delay)), "error": error})

    def fail(self, job: JobRecord, code: str, message: str) -> None:
        self._write(job, _failed(code, message))

    def count_left(self) -> int:
        return self._jobs.count_documents({"state": {"$in": ["WAITING", "RUNNING"]}})
