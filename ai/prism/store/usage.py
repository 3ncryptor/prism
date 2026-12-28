"""AI calls, daily counts and saved answers. Spec: buildPlan.md sections 15, 21 and 23.

Collections: `aiCalls` (one record per request, no text), `aiQuota` (one record per model and day,
plus one per model with day "pace" for the per-minute limit) and `verdicts` (saved answers).
Waits and pauses use the database clock, so processes with different clocks still agree.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol
from uuid import uuid4

from pymongo import ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

PACE = "pace"
UPSERT_TRIES = 5

type Record = dict[str, Any]


@dataclass(frozen=True)
class DayCaps:
    """The most a model, and one share of it, may use in a day. None means no limit."""

    requests: int
    tokens: int | None
    share_requests: int
    share_tokens: int | None


@dataclass(frozen=True)
class Slot:
    taken: bool
    wait_s: float  # before sending, or before asking again when not taken


class Usage(Protocol):
    """What the gateway needs. Tests use one in memory."""

    def reserve_day(self, model: str, day: str, share: str, tokens: int, caps: DayCaps) -> bool: ...
    def adjust_day(
        self, model: str, day: str, share: str, *, requests: int, tokens: int
    ) -> None: ...
    def take_slot(self, model: str, interval_ms: int, max_wait_ms: int) -> Slot: ...
    def shift_slot(self, model: str, delta_ms: int) -> None: ...
    def pause(self, model: str, seconds: float) -> None: ...
    def paused_for(self, model: str) -> float: ...
    def record_call(self, call: Record) -> None: ...
    def find_answer(self, key: str) -> Any: ...  # noqa: ANN401
    def save_answer(self, key: str, answer: Record) -> None: ...


class UsageStore:
    def __init__(self, database: Database[Record]) -> None:
        self._calls = database["aiCalls"]
        self._quota = database["aiQuota"]
        self._answers = database["verdicts"]

    def ensure_indexes(self) -> None:
        self._calls.create_index("createdAt")
        self._quota.create_index([("model", 1), ("day", 1)], unique=True)
        self._answers.create_index("cacheKey", unique=True)
        self._answers.create_index("resumeId", sparse=True)

    def reserve_day(self, model: str, day: str, share: str, tokens: int, caps: DayCaps) -> bool:
        """Count one request if it fits. One atomic update, so parallel calls can't pass it."""
        key = f"{model}:{day}"
        part = f"shares.{share}"
        limits = {"requests": caps.requests - 1, f"{part}.requests": caps.share_requests - 1}
        if caps.tokens is not None:
            limits["tokens"] = caps.tokens - tokens
        if caps.share_tokens is not None:
            limits[f"{part}.tokens"] = caps.share_tokens - tokens
        # "not greater than" also matches a field that doesn't exist yet.
        fits = {field: {"$not": {"$gt": most}} for field, most in limits.items()}
        # A new day starts at zero, where "not greater than" would let an impossible request in.
        if min(limits.values()) < 0:
            return False
        new = {"model": model, "day": day, "requests": 0, "tokens": 0}
        _retry_upsert(
            lambda: self._quota.update_one(
                {"_id": key},
                {"$setOnInsert": {**new, "createdAt": datetime.now(UTC)}},
                upsert=True,
            )
        )
        done = self._quota.update_one({"_id": key, **fits}, _add(part, 1, tokens))
        return done.modified_count == 1

    def adjust_day(self, model: str, day: str, share: str, *, requests: int, tokens: int) -> None:
        self._quota.update_one({"_id": f"{model}:{day}"}, _add(f"shares.{share}", requests, tokens))

    def take_slot(self, model: str, interval_ms: int, max_wait_ms: int) -> Slot:
        """Take the next free moment, spaced evenly over all processes, unless it is too far off."""
        start = {"$max": ["$$NOW", "$nextAt", "$pausedUntil"]}  # $max ignores missing fields
        near = {"$lte": [{"$subtract": ["$start", "$$NOW"]}, max_wait_ms]}
        steps = [
            {"$set": {"model": model, "day": PACE, "start": start, "askedAt": "$$NOW"}},
            {"$set": {"taken": near}},
            {
                "$set": {
                    "nextAt": {"$cond": ["$taken", {"$add": ["$start", interval_ms]}, "$nextAt"]}
                }
            },
        ]
        pace = _retry_upsert(
            lambda: self._quota.find_one_and_update(
                {"_id": f"{model}:{PACE}"},
                steps,
                upsert=True,
                return_document=ReturnDocument.AFTER,
            )
        )
        return Slot(pace["taken"], (pace["start"] - pace["askedAt"]).total_seconds())

    def shift_slot(self, model: str, delta_ms: int) -> None:
        """Correct the next free moment once the real size of a request is known."""
        self._quota.update_one(
            {"_id": f"{model}:{PACE}", "nextAt": {"$type": "date"}},
            [{"$set": {"nextAt": {"$add": ["$nextAt", delta_ms]}}}],
        )

    def pause(self, model: str, seconds: float) -> None:
        """Stop every process from using a model. A shorter pause never replaces a longer one."""
        until = {"$add": ["$$NOW", int(seconds * 1000)]}
        steps = [
            {
                "$set": {
                    "model": model,
                    "day": PACE,
                    "pausedUntil": {"$max": ["$pausedUntil", until]},
                }
            }
        ]
        _retry_upsert(
            lambda: self._quota.update_one({"_id": f"{model}:{PACE}"}, steps, upsert=True)
        )

    def paused_for(self, model: str) -> float:
        found = self._quota.aggregate(
            [
                {"$match": {"_id": f"{model}:{PACE}", "pausedUntil": {"$type": "date"}}},
                {"$project": {"left": {"$subtract": ["$pausedUntil", "$$NOW"]}}},
            ]
        )
        return max(0.0, next((pace["left"] / 1000 for pace in found), 0.0))

    def record_call(self, call: Record) -> None:
        self._calls.insert_one({"_id": uuid4().hex, **call})

    def find_answer(self, key: str) -> Any:  # noqa: ANN401 - the caller checks it again
        found = self._answers.find_one({"_id": key}, {"value": 1})
        return found["value"] if found else None

    def save_answer(self, key: str, answer: Record) -> None:
        """Two callers may save the same answer at once. The first stays."""
        _retry_upsert(
            lambda: self._answers.update_one(
                {"_id": key}, {"$setOnInsert": {**answer, "cacheKey": key}}, upsert=True
            )
        )

    def delete_answers(self, resume_id: str) -> int:
        """Part of deleting a resume (buildPlan.md section 21)."""
        return self._answers.delete_many({"resumeId": resume_id}).deleted_count


def _add(part: str, requests: int, tokens: int) -> Record:
    return {
        "$inc": {
            "requests": requests,
            "tokens": tokens,
            f"{part}.requests": requests,
            f"{part}.tokens": tokens,
        },
        "$currentDate": {"updatedAt": True},
    }


def _retry_upsert[T](write: Callable[[], T]) -> T:
    """Two upserts of a new record can collide. The second then finds the record and works."""
    for _ in range(UPSERT_TRIES - 1):
        try:
            return write()
        except DuplicateKeyError:
            continue
    return write()
