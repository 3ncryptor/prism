"""Results of a few students in several runs, each with what it was measured by."""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Any

from pymongo.database import Database

from prism.documents.added_skills import AddedSkills
from prism.engine.run_results import Entries
from prism.models.checklist import Checklist, ExperienceRule
from prism.models.run_record import StudentRecord
from prism.models.settings import Settings
from prism.store.run_inputs import read_entries

type Fields = dict[str, Any]


@dataclass(frozen=True)
class PastResult:
    record: StudentRecord
    checklist: Checklist
    settings: Settings
    entries: Entries  # only for a checklist that asks for months of experience


def read_past_results(
    database: Database[Fields], student_ids: Collection[str], run_ids: Collection[str]
) -> list[PastResult]:
    """A run that is not finished, or whose checklist is gone, is left out."""
    fields = {"jobId": 1, "checklistVersion": 1, "settings": 1, "addedSkills": 1}
    done = {"_id": {"$in": list(run_ids)}, "status": "DONE"}
    runs = {run["_id"]: run for run in database["runs"].find(done, fields)}
    chosen = {"studentId": {"$in": list(student_ids)}, "runId": {"$in": list(runs)}}
    names = {field.alias or name: 1 for name, field in StudentRecord.model_fields.items()}
    records = [
        StudentRecord.model_validate(found)
        for found in database["runResults"].find(chosen, {**names, "_id": 0}).sort("runId")
    ]
    checklists = _read_checklists(database, list(runs.values()))
    return [
        PastResult(
            record=record,
            checklist=checklist,
            settings=Settings.model_validate(run["settings"]),
            entries=_entries_for(database, record, checklist, run),
        )
        for record in records
        if (run := runs[record.run_id])
        and (checklist := checklists.get((run["jobId"], run["checklistVersion"])))
    ]


def _read_checklists(
    database: Database[Fields], runs: Sequence[Fields]
) -> dict[tuple[str, int], Checklist]:
    if not runs:
        return {}
    versions = [{"jobId": run["jobId"], "version": run["checklistVersion"]} for run in runs]
    names = {field.alias or name: 1 for name, field in Checklist.model_fields.items()}
    found = database["checklists"].find(
        {"$or": versions, "status": "APPROVED"}, {**names, "_id": 0}
    )
    return {(c.job_id, c.version): c for c in map(Checklist.model_validate, found)}


def _entries_for(
    database: Database[Fields], record: StudentRecord, checklist: Checklist, run: Fields
) -> Entries:
    if record.version_id is None:
        return {}
    if not any(isinstance(rule, ExperienceRule) for rule in checklist.rules):
        return {}
    added = AddedSkills.model_validate(run.get("addedSkills") or {})
    return read_entries(database, [record.version_id], added)
