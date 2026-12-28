"""What a changed checklist would do, from the marks a run saved. Spec: buildPlan.md section 14.1.

The engine calculates it, and nothing is saved. Fit stays as it is: it needs the resume texts, so
in a run without AI, where the order is by fit, only groups and scores can change.
"""

from collections.abc import Mapping, Sequence

from prism.assistant.run_data import RunData
from prism.assistant.session import ToolProblemError
from prism.engine.run_results import rank_records
from prism.models.assistant import ChecklistChange
from prism.models.checklist import MAX_CORE, Checklist, ChecklistItem, ExperienceRule
from prism.models.run_record import StudentRecord


def change_checklist(checklist: Checklist, changes: Sequence[ChecklistChange]) -> Checklist:
    wanted = {change.item_id: change.to for change in changes}
    if len(wanted) != len(changes):
        raise ToolProblemError("each requirement can be changed once")
    items = tuple(
        _changed(item, wanted[item.id]) if item.id in wanted else item
        for item in checklist.items
        if wanted.get(item.id) != "REMOVE"
    )
    if not any(item.kind == "MUST" for item in items):
        raise ToolProblemError("at least one must-have has to stay")
    if sum(item.core for item in items) > MAX_CORE:
        raise ToolProblemError(f"at most {MAX_CORE} requirements can be core")
    return checklist.model_copy(update={"items": items})


def _changed(item: ChecklistItem, to: str) -> ChecklistItem:
    kind = "NICE" if to == "NICE" else "MUST"
    return item.model_copy(update={"kind": kind, "core": to == "CORE"})


def rank_with(run: RunData, checklist: Checklist) -> Mapping[str, StudentRecord]:
    records = list(run.students().values())
    kept = {item.id for item in checklist.items}
    # Proof of a removed item must not count as experience any more.
    records = [_only_items(record, kept) for record in records]
    needs_entries = any(isinstance(rule, ExperienceRule) for rule in checklist.rules)
    versions = [r.resume.version_id for record in records for r in record.resumes]
    ranked = rank_records(
        checklist,
        records,
        run.entries(versions) if needs_entries else {},
        run.settings,
        "SCORE" if run.uses_ai else "FIT",
        is_final=True,
    )
    return {record.student_id: record for record in ranked}


def _only_items(record: StudentRecord, kept: set[str]) -> StudentRecord:
    resumes = tuple(
        result.model_copy(update={"marks": tuple(m for m in result.marks if m.item_id in kept)})
        for result in record.resumes
    )
    return record.model_copy(update={"resumes": resumes})
