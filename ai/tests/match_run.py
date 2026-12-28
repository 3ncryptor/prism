"""Helpers to add students, resumes in use and a run, and a pretended AI that finds words."""

import uuid
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from bson import ObjectId
from pymongo import ASCENDING
from pymongo.database import Database

from prism.gateway.client import RawDecision
from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import JobQueue
from prism.jobs.runner import run_jobs
from prism.judge.proof import NONE
from prism.judge.read import OPTIONS, ORDER
from prism.judge.roles import ROLES
from prism.models.checklist import Checklist, ChecklistItem, Rule
from prism.store.checklists import SCHEMA_VERSION
from prism.store.resumes import pack_vectors
from tests.build import entry
from tests.jobs import add_job
from tests.resumes import fake_embed

type Uses = Mapping[str, str]


def create_run_indexes(database: Database) -> None:
    """Copied from lib/db/indexes.ts, which creates the real ones."""
    for name in ("runResults", "runUpdates"):
        key = [("runId", ASCENDING), ("studentId", ASCENDING)]
        database[name].create_index(key, unique=True)


def add_checklist(
    database: Database, items: Sequence[ChecklistItem], rules: Sequence[Rule] = ()
) -> str:
    checklist = Checklist(
        job_id=uuid.uuid4().hex,
        version=1,
        status="APPROVED",
        items=tuple(items),
        rules=tuple(rules),
        jd_text=" ".join(item.text for item in items),
    )
    extra = {"_id": uuid.uuid4().hex, "schemaVersion": SCHEMA_VERSION, "createdAt": "now"}
    database["checklists"].insert_one({**extra, **checklist.model_dump(by_alias=True)})
    return checklist.job_id


def add_applicant(
    database: Database, name: str, *resumes: Uses, facts: Mapping[str, Any] | None = None
) -> str:
    """One student. Each resume is one project that uses the given skills."""
    known = {key: {"value": value, "source": "STUDENT"} for key, value in (facts or {}).items()}
    user = {"name": name, "role": "STUDENT", "facts": known}
    student_id = str(database["users"].insert_one(user).inserted_id)
    for number, uses in enumerate(resumes):
        add_ready_resume(database, student_id, uses, role=("SDE", "AI", "DATA")[number])
    return student_id


def add_ready_resume(
    database: Database, student_id: str, uses: Uses, role: str = "SDE", **version: Any
) -> str:
    resume_id = uuid.uuid4().hex
    version_id = f"{resume_id}:v1"
    database["resumes"].insert_one(
        {
            "_id": resume_id,
            "studentId": student_id,
            "role": role,
            "isPublished": True,
            "activeVersionId": version_id,
            "hasHiddenText": version.pop("hasHiddenText", False),
        }
    )
    text = f"Built an app with {' and '.join(uses)}"
    packed = pack_vectors(fake_embed([text]))
    vectors = {"matchVectors": {"pieces": packed, "lines": packed}}
    database["resumeVersions"].insert_one(
        {"_id": version_id, "canSendToAi": True, **vectors, **version}
    )
    project = entry("project-1", "PROJECT", uses).model_copy(update={"text": text})
    record = project.model_dump(by_alias=True, exclude={"id"})
    owner = {"studentId": student_id, "resumeId": resume_id, "resumeVersionId": version_id}
    place = {"_id": f"{version_id}:project-1", "position": 0}
    database["proofItems"].insert_one({**record, **owner, **place})
    return resume_id


def add_run(database: Database, job_id: str) -> str:
    run_id = uuid.uuid4().hex
    database["runs"].insert_one(
        {
            "_id": run_id,
            "jobId": job_id,
            "checklistVersion": 1,
            "status": "WAITING",
            "createdAt": datetime.now(UTC),
        }
    )
    add_job(database, "run.match", runId=run_id)
    return run_id


def work(database: Database) -> int:
    return run_jobs(JobQueue(database["jobQueue"]), HANDLERS, lambda: False)


def wake(database: Database) -> None:
    """As if the waiting time had passed."""
    database["jobQueue"].update_many({}, [{"$set": {"runAfter": "$$NOW"}}])


def results(database: Database, run_id: str) -> dict[str, dict[str, Any]]:
    """By the student's name."""
    found = {}
    for record in database["runResults"].find({"runId": run_id}):
        user = database["users"].find_one({"_id": ObjectId(record["studentId"])})
        assert user is not None
        found[user["name"]] = record
    return found


class WordReader:
    """Says "used" when the requirement's first word is in the resume. Counts its answers."""

    def __init__(self) -> None:
        self.asked: list[str] = []
        self.problems: list[Exception] = []  # raised first, one per request

    async def decide(self, model: str, text: str, questions: dict[str, Any]) -> RawDecision:  # noqa: ARG002
        self.asked.append(text)
        if self.problems:
            raise self.problems.pop(0)
        answers = {name: _answer(name, question, text) for name, question in questions.items()}
        return RawDecision(answers=answers, tokens_in=30)


def _answer(name: str, question: dict[str, Any], text: str) -> Any:  # noqa: ANN401
    if name in ROLES:
        return {"AI": 0.6, "SDE": 0.9}.get(name, 0.1)
    if name == ORDER:
        return 0.9 if "full marks" in text else 0.01
    asked = str(question)
    if NONE in asked:
        return {"e1": 0.9, NONE: 0.1}
    word = asked.split("requirement: ")[1].split("?")[0]
    return {
        option: float(option == ("b_used" if word in text else "e_not_shown")) for option in OPTIONS
    }
