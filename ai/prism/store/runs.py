"""Progress and results of matching runs. Spec: buildPlan.md sections 11.6 and 21.

The web app creates a run with status WAITING and reads it. Everything after that is written here.
Progress is counted from the results, so a step that runs twice can't inflate it.
"""

from collections.abc import Callable, Iterable, Sequence
from datetime import UTC, datetime
from typing import Any

from pymongo import DESCENDING, ReturnDocument, UpdateOne
from pymongo.client_session import ClientSession
from pymongo.database import Database

from prism.jobs.queue import JobRecord, LeaseLostError
from prism.jobs.results import not_newer_than, save_result, save_results, written_by
from prism.models.run_record import StudentRecord, count_results

SCHEMA_VERSION = 1
# Large lists that only one stage needs
_LISTS = ("applicants", "readQueue", "proofQueue")

type Fields = dict[str, Any]


class RunGoneError(Exception):
    """The run was deleted while it was at work."""


class RunStore:
    def __init__(self, database: Database[Fields]) -> None:
        self._database = database
        self._runs = database["runs"]
        self._results = database["runResults"]
        self._updates = database["runUpdates"]  # newer results of published runs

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
            [_to_saved(student) for student in students],
            job,
        )

    def students(self, run_id: str, session: ClientSession | None = None) -> list[StudentRecord]:
        found = self._results.find({"runId": run_id}, session=session)
        return [_to_student(record) for record in found]

    def student(self, run_id: str, student_id: str) -> StudentRecord | None:
        record = self._results.find_one({"runId": run_id, "studentId": student_id})
        return _to_student(record) if record else None

    def student_with_resume(self, run_id: str, resume_id: str) -> StudentRecord | None:
        key = {"runId": run_id, "resumes.resume.resumeId": resume_id}
        record = self._results.find_one(key)
        return _to_student(record) if record else None

    def latest_of_open_jobs(self, job_id: str | None = None) -> list[Fields]:
        """The newest finished run of each open job, or of one job if it is open."""
        chosen = {"isOpen": True, **({"_id": job_id} if job_id else {})}
        open_jobs = self._database["jobs"].find(chosen, {"_id": 1}).sort("_id")
        newest = [("createdAt", DESCENDING)]
        hidden = dict.fromkeys(_LISTS, 0)
        runs = (
            self._runs.find_one({"jobId": job["_id"], "status": "DONE"}, hidden, sort=newest)
            for job in open_jobs
        )
        return [run for run in runs if run]

    def known_versions(self, run: Fields, student_id: str | None) -> dict[str, set[str]]:
        """The resume versions each student was measured by. Empty for one shut out by a rule."""
        key = {"runId": run["_id"], **({"studentId": student_id} if student_id else {})}
        fields = {"studentId": 1, "resumes.resume.versionId": 1}
        collections = [self._results, *([self._updates] if run.get("isPublished") else [])]
        return {
            record["studentId"]: {r["resume"]["versionId"] for r in record["resumes"]}
            for collection in collections
            for record in collection.find(key, fields)
        }

    def current(self, run: Fields, student_id: str) -> StudentRecord | None:
        """The newest result: for a published run, the one that waits for the officer."""
        key = {"runId": run["_id"], "studentId": student_id}
        waiting = self._updates.find_one(key) if run.get("isPublished") else None
        record = waiting or self._results.find_one(key)
        return _to_student(record) if record else None

    def save_later_student(
        self,
        job: JobRecord,
        record: StudentRecord,
        versions: Sequence[str],
        place: Callable[[list[StudentRecord]], dict[str, int]],
    ) -> bool:
        """Adds one student to a finished run. False if one of the resumes is not in use any more.

        `place` gives everyone's position. Students see a published run, so its results stay as
        they are and this one is kept beside them. Updating the run and the resumes first makes
        this wait for, or run again after, anyone who publishes the run or deletes a resume.
        """

        def write(session: ClientSession) -> bool:
            now = {"$currentDate": {"updatedAt": True}}
            run = self._runs.find_one_and_update(
                {"_id": record.run_id, "status": "DONE"},
                now,
                {"isPublished": 1},
                return_document=ReturnDocument.AFTER,
                session=session,
            )
            if run is None:
                raise RunGoneError
            in_use = {
                "studentId": record.student_id,
                "isPublished": True,
                "activeVersionId": {"$in": list(versions)},
            }
            resumes = self._database["resumes"]
            matched = resumes.update_many(
                in_use, {"$currentDate": {"matchedAt": True}}, session=session
            ).matched_count
            if matched != len(versions):
                return False
            if run.get("isPublished"):
                self._keep_beside(job, record, session)
            else:
                self._put_in(job, record, place, session)
            waiting = self._updates.count_documents({"runId": record.run_id}, session=session)
            self._runs.update_one(
                {"_id": record.run_id}, {"$set": {"newResults": waiting}}, session=session
            )
            return True

        with self._database.client.start_session() as session:
            return session.with_transaction(write)

    def _keep_beside(self, job: JobRecord, record: StudentRecord, session: ClientSession) -> None:
        key = {"runId": record.run_id, "studentId": record.student_id}
        published = self._results.find_one(key, session=session)
        # A rule still shuts the student out: nothing is new.
        if published and _to_student(published).model_copy(update={"position": None}) == record:
            return
        save_result(self._updates, *_to_saved(record), job, session)

    def _put_in(
        self,
        job: JobRecord,
        record: StudentRecord,
        place: Callable[[list[StudentRecord]], dict[str, int]],
        session: ClientSession,
    ) -> None:
        others = [
            student
            for student in self.students(record.run_id, session)
            if student.student_id != record.student_id
        ]
        everyone = [*others, record]
        place_of = place(everyone)
        placed = record.model_copy(update={"position": place_of.get(record.student_id)})
        save_result(self._results, *_to_saved(placed), job, session)
        moved = [
            UpdateOne(
                {"runId": student.run_id, "studentId": student.student_id},
                {"$set": {"position": place_of[student.student_id]}},
            )
            for student in others
            if student.position != place_of.get(student.student_id)
        ]
        if moved:
            self._results.bulk_write(moved, ordered=False, session=session)
        self._updates.delete_one(
            {"runId": record.run_id, "studentId": record.student_id}, session=session
        )
        changes = {
            **count_results(everyone),
            "students": len(everyone),
            "resumes": sum(len(student.resumes) for student in everyone),
        }
        self._runs.update_one({"_id": record.run_id}, {"$set": changes}, session=session)


def _to_saved(student: StudentRecord) -> tuple[Fields, Fields]:
    """The key and the values of one result."""
    values = student.model_dump(by_alias=True, exclude={"run_id", "student_id"})
    key = {"runId": student.run_id, "studentId": student.student_id}
    return key, {**values, "schemaVersion": SCHEMA_VERSION}


def _to_student(record: Fields) -> StudentRecord:
    names = {field.alias or name for name, field in StudentRecord.model_fields.items()}
    return StudentRecord.model_validate({k: v for k, v in record.items() if k in names})
