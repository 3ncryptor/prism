from datetime import UTC, datetime
from typing import Any

from pymongo.client_session import ClientSession
from pymongo.collection import Collection
from pymongo.errors import DuplicateKeyError

from prism.jobs.queue import JobRecord, LeaseLostError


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
        collection.update_one(
            {**key, **not_newer_than(job)},
            {
                "$set": {**values, **written_by(job)},
                "$setOnInsert": {"createdAt": datetime.now(UTC)},
                "$currentDate": {"updatedAt": True},
            },
            upsert=True,
            session=session,
        )
    except DuplicateKeyError as error:
        # A result exists but the filter didn't match it: a newer claim wrote it.
        raise LeaseLostError(job.id) from error
