"""Resume versions and proof entries. Spec: buildPlan.md sections 9 and 21.

The web app creates and deletes resumes. This module reads them in. Every write is a transaction
that first updates the resume record, so nothing is saved for a resume that was just deleted.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from bson import ObjectId
from bson.binary import Binary, BinaryVectorDtype
from gridfs import GridFSBucket
from gridfs.errors import NoFile
from pymongo import ASCENDING, ReturnDocument
from pymongo.client_session import ClientSession
from pymongo.database import Database

from prism.jobs.queue import JobRecord, LeaseLostError
from prism.jobs.results import not_newer_than, save_result, written_by
from prism.models.proof import ProofItem
from prism.retrieval.embed import Vectors

FILE_BUCKET = "files"

type Record = dict[str, Any]
type Reading = Literal["READING", "SPLITTING", "INDEXING"]


class ResumeGoneError(Exception):
    """The student deleted the resume while it was being read."""


@dataclass(frozen=True)
class StoredItem:
    """What is needed to embed one entry."""

    id: str
    type: str
    title: str
    text: str


def to_binary(vector: np.ndarray) -> Binary:
    return Binary.from_vector(vector.tolist(), BinaryVectorDtype.FLOAT32)


def item_vectors(item: Record) -> Vectors:
    """One row per piece. Nearly every entry has one; `moreVectors` holds the rest of a long one."""
    pieces = (item["vector"], *item.get("moreVectors", ()))
    return np.array([piece.as_vector().data for piece in pieces], dtype=np.float32)


class ResumeStore:
    def __init__(self, database: Database[Record]) -> None:
        self._database = database
        self._resumes = database["resumes"]
        self._versions = database["resumeVersions"]
        self._items = database["proofItems"]

    def find(self, resume_id: str) -> Record:
        resume = self._resumes.find_one({"_id": resume_id})
        if resume is None:
            raise ResumeGoneError
        return resume

    def read_file(self, file_id: str) -> bytes | None:
        try:
            stream = GridFSBucket(self._database, FILE_BUCKET).open_download_stream(
                ObjectId(file_id)
            )
            return stream.read()
        except NoFile:
            return None

    def student_name(self, student_id: str) -> str | None:
        user = self._database["users"].find_one({"_id": ObjectId(student_id)}, {"name": 1})
        return user["name"] if user else None

    def show_status(self, job: JobRecord, resume_id: str, status: Reading) -> None:
        self._update_resume(job, resume_id, {"status": status, "error": None})

    def fail(self, job: JobRecord, resume_id: str, error: Record) -> None:
        self._update_resume(job, resume_id, {"status": "FAILED", "error": error})

    def save_version(
        self, job: JobRecord, resume_id: str, version: Record, items: Sequence[ProofItem]
    ) -> None:
        """Not visible yet: the resume still points at its earlier version, if it has one."""
        version_id = version["_id"]

        def save(session: ClientSession, _resume: Record) -> None:
            key = {"_id": version_id}
            save_result(self._versions, key, version, job, session)
            for position, item in enumerate(items):
                values = item.model_dump(by_alias=True, exclude={"id", "is_published"})
                key = {"_id": item.id, "resumeVersionId": version_id, "itemKey": item.item_key}
                save_result(self._items, key, {**values, "position": position}, job, session)
            # An earlier try may have found more entries, for example before a code change.
            keys = [item.item_key for item in items]
            stale = {"resumeVersionId": version_id, "itemKey": {"$nin": keys}}
            self._items.delete_many(stale, session=session)

        self._update_resume(job, resume_id, {"status": "INDEXING"}, save)

    def items_from(self, version_id: str, start: int, count: int) -> list[StoredItem]:
        chosen = {
            "resumeVersionId": version_id,
            "position": {"$gte": start, "$lt": start + count},
        }
        fields = {"type": 1, "title": 1, "text": 1}
        found = self._items.find(chosen, fields).sort("position", ASCENDING)
        return [StoredItem(i["_id"], i["type"], i["title"], i["text"]) for i in found]

    def known_vectors(self, student_id: str, hashes: Sequence[str], model: str) -> dict[str, Any]:
        """Vectors this student's entries already have, by text hash."""
        same = {"studentId": student_id, "textHash": {"$in": list(hashes)}, "vectorModel": model}
        fields = {"textHash": 1, "vector": 1, "moreVectors": 1}
        return {
            item["textHash"]: [item["vector"], *item["moreVectors"]]
            for item in self._items.find(same, fields)
        }

    def save_vectors(
        self, job: JobRecord, resume_id: str, model: str, vectors: dict[str, tuple[str, list[Any]]]
    ) -> None:
        """`vectors` gives each item ID its text hash and the vectors of its pieces."""

        def save(session: ClientSession, _resume: Record) -> None:
            for item_id, (text_hash, pieces) in vectors.items():
                first, *more = pieces
                values = {
                    "textHash": text_hash,
                    "vectorModel": model,
                    "vector": first,
                    "moreVectors": more,
                }
                save_result(self._items, {"_id": item_id}, values, job, session)

        self._update_resume(job, resume_id, {"status": "INDEXING"}, save)

    def activate(self, job: JobRecord, resume_id: str, version_id: str) -> None:
        """Switches the one pointer. A published resume stays published with its new entries."""
        version = self._versions.find_one({"_id": version_id})
        if version is None:
            raise ResumeGoneError
        changes = {
            "status": "READY",
            "error": None,
            "activeVersionId": version_id,
            "needsCheck": version["needsCheck"],
            "hasHiddenText": version["hasHiddenText"],
        }

        def publish(session: ClientSession, resume: Record) -> None:
            for is_active, matches in ((True, version_id), (False, {"$ne": version_id})):
                self._items.update_many(
                    {"resumeId": resume_id, "resumeVersionId": matches},
                    {"$set": {"isPublished": is_active and resume["isPublished"]}},
                    session=session,
                )

        self._update_resume(job, resume_id, changes, publish)

    def _update_resume(
        self,
        job: JobRecord,
        resume_id: str,
        changes: Record,
        and_then: Callable[[ClientSession, Record], None] | None = None,
    ) -> None:
        def write(session: ClientSession) -> None:
            resume = self._resumes.find_one_and_update(
                {"_id": resume_id, **not_newer_than(job)},
                {"$set": {**changes, **written_by(job)}, "$currentDate": {"updatedAt": True}},
                return_document=ReturnDocument.AFTER,
                session=session,
            )
            if resume is None:
                exists = self._resumes.find_one({"_id": resume_id}, {"_id": 1}, session=session)
                raise LeaseLostError(job.id) if exists else ResumeGoneError
            if and_then:
                and_then(session, resume)

        with self._database.client.start_session() as session:
            session.with_transaction(write)
