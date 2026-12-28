from typing import Any

from pymongo.collection import Collection
from pymongo.errors import DuplicateKeyError

from prism.jobs.queue import JobRecord, LeaseLostError


def save_result(
    collection: Collection[dict[str, Any]],
    key: dict[str, Any],
    values: dict[str, Any],
    job: JobRecord,
) -> None:
    """Creates or replaces the one result for `key`. Safe to repeat.

    An older claim of the same job is refused. `collection` needs a unique index on `key`.
    """
    not_newer = [{"writtenBy.job": {"$ne": job.id}}, {"writtenBy.claim": {"$lte": job.claim}}]
    try:
        collection.update_one(
            {**key, "$or": not_newer},
            {
                "$set": {**values, "writtenBy": {"job": job.id, "claim": job.claim}},
                "$currentDate": {"updatedAt": True},
            },
            upsert=True,
        )
    except DuplicateKeyError as error:
        # A result exists but the filter didn't match it: a newer claim wrote it.
        raise LeaseLostError(job.id) from error
