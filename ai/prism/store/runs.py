"""Progress and results of matching runs. Spec: buildPlan.md sections 11.6 and 21.

The web app creates a run with status WAITING and reads it. Everything after that is written here.
Progress is counted from the results, so a step that runs twice can't inflate it.
"""

from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

from pymongo.database import Database

from prism.jobs.queue import JobRecord, LeaseLostError
from prism.jobs.results import not_newer_than, save_results, written_by
from prism.models.run_record import StudentRecord

SCHEMA_VERSION = 1
# Large lists that only one stage needs
_LISTS = ("applicants", "readQueue", "proofQueue")

type Fields = dict[str, Any]


class RunGoneError(Exception):
    """The run was deleted while it was at work."""


class RunStore:
    def __init__(self, database: Database[Fields]) -> None:
        self._runs = database["runs"]
        self._results = database["runResults"]

    def find(self, run_id: str) -> Fields | None:
        """Without its long lists."""
        return self._runs.find_one({"_id": run_id}, dict.fromkeys(_LISTS, 0))

    def read_list(self, run_id: str, name: str) -> list[Any]:
        run = self._runs.find_one({"_id": run_id}, {name: 1})
        return run.get(name, []) if run else []

    def queued(self, run_id: str, name: str, place: int) -> str | None:
        """One entry of a queue, or None after its end."""
        run = self._runs.find_one({"_id": run_id}, {name: {"$slice": [place, 1]}})
        found = run.get(name) if run else None
        return found[0] if found else None

    def earlier_readings(self, run_id: str) -> list[Fields]:
        """How the AI's answers looked in the last finished runs, newest first."""
        done = {"_id": {"$ne": run_id}, "status": "DONE", "readingStats": {"$type": "object"}}
        found = self._runs.find(done, {"readingStats": 1}).sort("finishedAt", -1).limit(5)
        return [run["readingStats"] for run in found]

    def update(self, job: JobRecord, run_id: str, changes: Fields) -> None:
        result = self._runs.update_one(
            {"_id": run_id, **not_newer_than(job)},
            {"$set": {**changes, **written_by(job)}, "$currentDate": {"updatedAt": True}},
        )
        if result.matched_count == 0:
            # Never created again: the officer may have deleted the job while it ran.
            raise RunGoneError if self.find(run_id) is None else LeaseLostError(job.id)

    def finish(self, job: JobRecord, run_id: str, changes: Fields) -> None:
        now = datetime.now(UTC)
        self.update(job, run_id, {**changes, "status": "DONE", "finishedAt": now})

    def fail(self, run_id: str, code: str, message: str) -> None:
        """A finished run stays finished: its results are complete."""
        self._runs.update_one(
            {"_id": run_id, "status": {"$in": ["WAITING", "RUNNING"]}},
            {
                "$set": {
                    "status": "FAILED",
                    "error": {"code": code, "message": message},
                    "finishedAt": datetime.now(UTC),
                }
            },
        )

    def save_students(self, job: JobRecord, students: Iterable[StudentRecord]) -> None:
        save_results(
            self._results,
            [
                (
                    {"runId": student.run_id, "studentId": student.student_id},
                    {
                        **student.model_dump(by_alias=True, exclude={"run_id", "student_id"}),
                        "schemaVersion": SCHEMA_VERSION,
                    },
                )
                for student in students
            ],
            job,
        )

    def students(self, run_id: str) -> list[StudentRecord]:
        return [_to_student(record) for record in self._results.find({"runId": run_id})]

    def student(self, run_id: str, student_id: str) -> StudentRecord | None:
        record = self._results.find_one({"runId": run_id, "studentId": student_id})
        return _to_student(record) if record else None

    def student_with_resume(self, run_id: str, resume_id: str) -> StudentRecord | None:
        key = {"runId": run_id, "resumes.resume.resumeId": resume_id}
        record = self._results.find_one(key)
        return _to_student(record) if record else None


def _to_student(record: Fields) -> StudentRecord:
    names = {field.alias or name for name, field in StudentRecord.model_fields.items()}
    return StudentRecord.model_validate({k: v for k, v in record.items() if k in names})
