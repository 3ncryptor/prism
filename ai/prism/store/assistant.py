"""What the assistant reads. It writes nothing. Spec: buildPlan.md sections 14 and 21."""

import logging
from collections.abc import Callable, Collection, Mapping, Sequence
from functools import cached_property
from typing import Any

from pydantic import ValidationError
from pymongo.database import Database

from prism.assistant.people import People, Person
from prism.documents.added_skills import AddedSkills
from prism.engine.eligibility import StudentFacts
from prism.models.assistant import AssistantTurn
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run import Group
from prism.models.run_record import StudentRecord
from prism.models.settings import Settings
from prism.retrieval.backends import EntrySearch, Found
from prism.retrieval.backends.exact import ExactSearch
from prism.store.run_inputs import read_checklist, read_entries
from prism.store.runs import RunStore

type Fields = dict[str, Any]

TURNS_READ = 16  # six in full, and the questions of ten more
_TURN = tuple(field.alias or name for name, field in AssistantTurn.model_fields.items())

logger = logging.getLogger(__name__)


class SavedRun:
    """A finished run, as a `RunData`. Results are read once, on first use."""

    def __init__(
        self,
        database: Database[Fields],
        run: Fields,
        title: str,
        checklist: Checklist,
        engine: EntrySearch,
    ) -> None:
        self._database = database
        self._engine = engine
        self.run_id: str = run["_id"]
        self.job_id: str = run["jobId"]
        self.uses_ai: bool = run["usesAi"]
        self.groups: Mapping[Group, int] = run["groups"]
        self.settings = Settings.model_validate(run["settings"])
        self._added_skills = AddedSkills.model_validate(run.get("addedSkills") or {})
        self.title = title
        self.checklist = checklist

    @cached_property
    def _students(self) -> dict[str, StudentRecord]:
        records = RunStore(self._database).students(self.run_id)
        return {record.student_id: record for record in records}

    @cached_property
    def _versions(self) -> frozenset[str]:
        return frozenset(
            result.resume.version_id for r in self._students.values() for result in r.resumes
        )

    def students(self) -> Mapping[str, StudentRecord]:
        return self._students

    def entries(self, version_ids: Sequence[str]) -> Mapping[str, tuple[ProofItem, ...]]:
        versions = sorted(self._versions.intersection(version_ids))
        return read_entries(self._database, versions, self._added_skills)

    def search(
        self, query: str, version_ids: Collection[str], *, only_work: bool, limit: int
    ) -> list[Found]:
        versions = self._versions.intersection(version_ids)
        return self._engine.search(query, versions, only_work=only_work, limit=limit)


def open_latest_run(
    database: Database[Fields],
    job_id: str,
    make_engine: Callable[[Database[Fields]], EntrySearch] = ExactSearch,
) -> SavedRun | None:
    """The last finished run of this job, or None."""
    return _open(database, {"jobId": job_id}, make_engine)


def open_run(database: Database[Fields], run_id: str) -> SavedRun | None:
    """One finished run, or None."""
    return _open(database, {"_id": run_id}, ExactSearch)


def _open(
    database: Database[Fields],
    chosen: Fields,
    make_engine: Callable[[Database[Fields]], EntrySearch],
) -> SavedRun | None:
    lists = dict.fromkeys(("applicants", "readQueue", "proofQueue"), 0)
    done = {**chosen, "status": "DONE"}
    run = database["runs"].find_one(done, lists, sort=[("createdAt", -1)])
    job = run and database["jobs"].find_one({"_id": run["jobId"]}, {"title": 1})
    checklist = run and read_checklist(database, run["jobId"], run["checklistVersion"])
    if not run or not job or not checklist:
        return None
    return SavedRun(database, run, job["title"], checklist, make_engine(database))


def read_people(database: Database[Fields]) -> People:
    """Every student account, also those outside the run: their names must not leave either."""
    fields = {"name": 1, "facts": 1}
    return People(
        {
            str(user["_id"]): Person(user["name"], _to_facts(user.get("facts") or {}))
            for user in database["users"].find({"role": "STUDENT"}, fields)
        }
    )


def _to_facts(facts: Fields) -> StudentFacts:
    return StudentFacts(**{n: (facts.get(n) or {}).get("value") for n in ("branch", "batch")})


def read_turns(
    database: Database[Fields], thread_id: str, job_id: str, officer_id: str
) -> list[AssistantTurn] | None:
    """The last turns, oldest first. None when this officer has no such thread for this job.

    The web app writes threads. A turn from an older release that no longer fits is left out.
    """
    key = {"_id": thread_id, "jobId": job_id, "officerId": officer_id}
    thread = database["assistantThreads"].find_one(key, {"turns": {"$slice": -TURNS_READ}})
    if thread is None:
        return None
    turns = []
    for saved in thread.get("turns", ()):
        try:
            turns.append(AssistantTurn.model_validate({k: saved[k] for k in _TURN if k in saved}))
        except ValidationError:
            logger.warning("A turn of thread %s could not be read", thread_id)
    return turns
