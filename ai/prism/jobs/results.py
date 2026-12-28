from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

from pymongo import UpdateOne
from pymongo.client_session import ClientSession
from pymongo.collection import Collection
from pymongo.errors import BulkWriteError, DuplicateKeyError

from prism.jobs.queue import JobRecord, LeaseLostError

DUPLICATE_KEY = 11000


def not_newer_than(job: JobRecord) -> dict[str, Any]:
    """Matches a record that no newer claim of this job has written."""
    return {"$or": [{"writtenBy.job": {"$ne": job.id}}, {"writtenBy.claim": {"$lte": job.claim}}]}


def written_by(job: JobRecord) -> dict[str, Any]:
    return {"writtenBy": {"job": job.id, "claim": job.claim}}


def save_result(
    collection: Collection[dict[str, Any]],
    key: dict[str, Any],
    values: dict[str, Any],
    job: JobRecord,
    session: ClientSession | None = None,
) -> None:
    """Creates or replaces the one result for `key`. Safe to repeat.

    An older claim of the same job is refused. `collection` needs a unique index on `key`.
    Pass a session to save it in the same transaction as other records.
    """
    try:
        collection.update_one(*_replace(key, values, job), upsert=True, session=session)
    except DuplicateKeyError as error:
        # A result exists but the filter didn't match it: a newer claim wrote it.
        raise LeaseLostError(job.id) from error


def save_results(
    collection: Collection[dict[str, Any]],
    results: Iterable[tuple[dict[str, Any], dict[str, Any]]],
    job: JobRecord,
) -> None:
    """`save_result` for many pairs of key and values, in few trips to the database."""
    writes = [UpdateOne(*_replace(key, values, job), upsert=True) for key, values in results]
    if not writes:
        return
    try:
        collection.bulk_write(writes, ordered=False)
    except BulkWriteError as error:
        if all(e["code"] == DUPLICATE_KEY for e in error.details["writeErrors"]):
            raise LeaseLostError(job.id) from error
        raise


def _replace(
    key: dict[str, Any], values: dict[str, Any], job: JobRecord
) -> tuple[dict[str, Any], dict[str, Any]]:
    return (
        {**key, **not_newer_than(job)},
        {
            "$set": {**values, **written_by(job)},
            "$setOnInsert": {"createdAt": datetime.now(UTC)},
            "$currentDate": {"updatedAt": True},
        },
    )
