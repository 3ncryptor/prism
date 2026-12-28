"""Helpers to add a resume as the web app does and to run its job.

Run as a program (`python -m tests.resumes <n>`) it is a runner that dies at its n-th database
command after claiming a job.
"""

import hashlib
import os
import sys
import uuid
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
from bson import ObjectId
from gridfs import GridFSBucket
from pymongo import ASCENDING, monitoring
from pymongo.database import Database

import prism.jobs.read_resume as reader
import prism.retrieval.match_vectors as match_vectors
from evals.data.sample_resume import SAMPLE
from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import JobQueue
from prism.jobs.runner import run_jobs
from prism.retrieval.embed import VECTOR_SIZE, Vectors
from prism.store.database import get_database
from tests.jobs import add_job

RESUMES = Path(__file__).parent / "fixtures" / "resumes"
SAMPLE_PDF = (RESUMES / "single.pdf").read_bytes()


def fake_embed(texts: Sequence[str]) -> Vectors:
    """Always the same vector for the same text, without loading the model."""
    seeds = [int.from_bytes(hashlib.sha256(text.encode()).digest()[:8]) for text in texts]
    rows = [np.random.default_rng(seed).normal(size=VECTOR_SIZE) for seed in seeds]
    return np.array(rows, dtype=np.float32).reshape(len(texts), VECTOR_SIZE)


def count_words(text: str) -> int:
    return len(text.split())


def create_resume_indexes(database: Database) -> None:
    """Copied from lib/db/indexes.ts, which creates the real ones."""
    database["resumeVersions"].create_index(
        [("resumeId", ASCENDING), ("contentHash", ASCENDING), ("pipelineVersion", ASCENDING)],
        unique=True,
    )
    database["resumes"].create_index(
        [("studentId", ASCENDING), ("role", ASCENDING)],
        unique=True,
        partialFilterExpression={"isPublished": True},
    )
    database["proofItems"].create_index(
        [("resumeVersionId", ASCENDING), ("itemKey", ASCENDING)], unique=True
    )


def add_student(database: Database, name: str = SAMPLE.name) -> str:
    return str(database["users"].insert_one({"name": name, "role": "STUDENT"}).inserted_id)


def add_resume(database: Database, student_id: str, pdf: bytes = SAMPLE_PDF, **fields: Any) -> str:  # noqa: ANN401
    """Adds the file, the record and the job. Returns the resume ID."""
    file_id: ObjectId = GridFSBucket(database, "files").upload_from_stream("random.pdf", pdf)
    resume = {
        "_id": uuid.uuid4().hex,
        "studentId": student_id,
        "role": "SDE",
        "fileId": str(file_id),
        "contentHash": hashlib.sha256(pdf).hexdigest(),
        "status": "UPLOADED",
        "error": None,
        "isPublished": False,
        "activeVersionId": None,
        **fields,
    }
    database["resumes"].insert_one(resume)
    add_job(database, "resume.read", resumeId=resume["_id"])
    return resume["_id"]


def run_waiting(database: Database) -> int:
    return run_jobs(JobQueue(database["jobQueue"]), HANDLERS, lambda: False)


def find_job(database: Database, resume_id: str) -> dict[str, Any]:
    job = database["jobQueue"].find_one({"payload.resumeId": resume_id})
    assert job is not None
    return job


def saved_items(database: Database, resume_id: str) -> list[dict[str, Any]]:
    """Without the fields that say when and by whom an item was written."""
    hidden = {"createdAt": 0, "updatedAt": 0, "writtenBy": 0}
    return list(database["proofItems"].find({"resumeId": resume_id}, hidden).sort("position"))


class DieAtCommand(monitoring.CommandListener):
    def __init__(self, number: int) -> None:
        self.left = number

    def started(self, event: monitoring.CommandStartedEvent) -> None:
        self.left -= 1
        if self.left == 0:
            print(event.command_name, flush=True)
            os._exit(9)  # nothing is cleaned up, as when a machine stops

    def succeeded(self, event: monitoring.CommandSucceededEvent) -> None:
        pass

    def failed(self, event: monitoring.CommandFailedEvent) -> None:
        pass


if __name__ == "__main__":
    reader.embed_texts = fake_embed
    reader.count_tokens = count_words
    match_vectors.count_tokens = count_words
    monitoring.register(DieAtCommand(int(sys.argv[1])))
    run_waiting(get_database())
