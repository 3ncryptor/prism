"""Draft checklists. The web app writes every other change. Spec: buildPlan.md section 21."""

from contextlib import suppress
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from prism.jobs.queue import JobRecord
from prism.jobs.results import save_result
from prism.models.checklist import Checklist

SCHEMA_VERSION = 1


def is_approved(database: Database[dict[str, Any]], job_id: str, version: int) -> bool:
    key = {"jobId": job_id, "version": version, "status": "APPROVED"}
    return database["checklists"].find_one(key, {"_id": 1}) is not None


def save_draft(database: Database[dict[str, Any]], draft: Checklist, job: JobRecord) -> None:
    """Creates or replaces this version. An approved one is never touched."""
    values = draft.model_dump(mode="json", by_alias=True, exclude={"job_id", "version", "status"})
    values["schemaVersion"] = SCHEMA_VERSION
    first = {"_id": uuid4().hex, "status": "DRAFT", "createdAt": datetime.now(UTC), **values}
    # Does nothing when the version exists, whatever its status.
    with suppress(DuplicateKeyError):
        database["checklists"].update_one(
            {"jobId": draft.job_id, "version": draft.version}, {"$setOnInsert": first}, upsert=True
        )
    key = {"jobId": draft.job_id, "version": draft.version, "status": "DRAFT"}
    save_result(database["checklists"], key, values, job)


def save_check(
    database: Database[dict[str, Any]],
    job_id: str,
    version: int,
    changes: dict[str, Any],
    job: JobRecord,
) -> None:
    """Only the fields the check knows about, so an item changed meanwhile stays."""
    key = {"jobId": job_id, "version": version, "status": "DRAFT"}
    save_result(database["checklists"], key, changes, job)
