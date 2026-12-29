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
from pymongo import ASCENDING, ReturnDocument
from pymongo.client_session import ClientSession
from pymongo.database import Database

from prism.jobs.queue import JobRecord, LeaseLostError
from prism.jobs.results import not_newer_than, save_result, written_by
from prism.models.proof import ProofItem
from prism.retrieval.embed import VECTOR_SIZE, Vectors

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


def pack_vectors(vectors: Vectors) -> bytes:
    """Rows after each other as 16-bit numbers: half the space, and the same order of students."""
    return vectors.astype("<f2").tobytes()


def unpack_vectors(packed: bytes) -> Vectors:
    return np.frombuffer(packed, dtype="<f2").reshape(-1, VECTOR_SIZE).astype(np.float32)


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

    def student_name(self, student_id: str) -> str | None:
        user = self._database["users"].find_one({"_id": ObjectId(student_id)}, {"name": 1})
        return user["name"] if user else None

    def show_status(self, job: JobRecord, resume_id: str, status: Reading) -> None:
        self._update_resume(job, resume_id, {"status": status, "error": None})

    def fail(self, job: JobRecord, resume_id: str, error: Record) -> None:
        self._update_resume(job, resume_id, {"status": "FAILED", "error": error})

    def save_version(
        self,
        job: JobRecord,
        resume_id: str,
        version: Record,
        items: Sequence[ProofItem],
        skills_version: int,
    ) -> None:
        """Not visible yet: the resume still points at its earlier version, if it has one."""
        version_id = version["_id"]

        def save(session: ClientSession, _resume: Record) -> None:
            key = {"_id": version_id}
            save_result(self._versions, key, version, job, session)
            for position, item in enumerate(items):
                values = {
                    **item.model_dump(by_alias=True, exclude={"id", "is_published"}),
                    "position": position,
                    "skillsVersion": skills_version,
                }
                key = {"_id": item.id, "resumeVersionId": version_id, "itemKey": item.item_key}
                save_result(self._items, key, values, job, session)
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

    def text_of(self, version_id: str) -> str:
        """The whole resume without personal details, as it is matched."""
        found = self._items.find({"resumeVersionId": version_id}, {"text": 1})
        return "\n\n".join(item["text"] for item in found.sort("position", ASCENDING))

    def save_match_vectors(
        self,
        job: JobRecord,
        resume_id: str,
        version_id: str,
        model: str,
        pieces: Vectors,
        lines: Vectors,
    ) -> None:
        """What a run compares with a job, so that no run has to embed resumes."""
        vectors = {"model": model, "pieces": pack_vectors(pieces), "lines": pack_vectors(lines)}

        def save(session: ClientSession, _resume: Record) -> None:
            save_result(
                self._versions, {"_id": version_id}, {"matchVectors": vectors}, job, session
            )

        self._update_resume(job, resume_id, {"status": "INDEXING"}, save)

    def activate(self, job: JobRecord, resume_id: str, version_id: str) -> None:
        """Switches the one pointer. A resume in use stays in use with its new entries.

        The first time, the resume is put in use and replaces the student's earlier one for that
        role (D98). A student who had to ask for this could forget, and would never be matched.
        """
        is_first = self.find(resume_id)["activeVersionId"] is None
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
            if is_first:
                self._put_in_use(resume, session)
            for is_active, matches in ((True, version_id), (False, {"$ne": version_id})):
                self._items.update_many(
                    {"resumeId": resume_id, "resumeVersionId": matches},
                    {"$set": {"isPublished": is_active and (is_first or resume["isPublished"])}},
                    session=session,
                )

        self._update_resume(job, resume_id, changes, publish)

    def save_suggested_roles(self, job: JobRecord, resume_id: str, roles: Sequence[str]) -> None:
        self._update_resume(job, resume_id, {"suggestedRoles": list(roles)})

    def save_review(self, job: JobRecord, resume_id: str, version_id: str, review: Record) -> None:
        """Kept with the version, so it goes with the resume."""

        def save(session: ClientSession, _resume: Record) -> None:
            save_result(self._versions, {"_id": version_id}, {"review": review}, job, session)

        self._update_resume(job, resume_id, {}, save)

    def _put_in_use(self, resume: Record, session: ClientSession) -> None:
        """Hides the earlier one first, because only one per student and role may be published."""
        same_role = {"studentId": resume["studentId"], "role": resume["role"], "isPublished": True}
        earlier = [r["_id"] for r in self._resumes.find(same_role, {"_id": 1}, session=session)]
        for ids, in_use in ((earlier, False), ([resume["_id"]], True)):
            self._resumes.update_many(
                {"_id": {"$in": ids}},
                {"$set": {"isPublished": in_use}, "$currentDate": {"updatedAt": True}},
                session=session,
            )
        self._items.update_many(
            {"resumeId": {"$in": earlier}}, {"$set": {"isPublished": False}}, session=session
        )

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
