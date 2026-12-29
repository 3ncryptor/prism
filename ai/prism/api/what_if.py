"""Recalculated results for the screens Why (O11) and One student (O10). Nothing is saved.

Spec: buildPlan.md sections 8.5 and 22.
"""

from collections.abc import Iterator
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import Field

from prism.api.errors import ApiError
from prism.api.runs import open_for_officer
from prism.api.security import Actor, SignedRoute, current_actor
from prism.assistant.preview import change_checklist, rank_with
from prism.assistant.session import ToolProblemError
from prism.engine.what_if import (
    RuleChange,
    count_good,
    count_rule_change,
    items_that_help,
    newcomers,
)
from prism.models.assistant import ChecklistChange
from prism.models.base import Record
from prism.models.checklist import ChecklistItem
from prism.store.assistant import SavedRun
from prism.store.database import get_database
from prism.store.run_inputs import read_applicants_for_run, read_entries
from prism.store.what_if import read_past_results

MAX_RUNS = 500

type Id = Annotated[str, Field(min_length=1, max_length=64)]

router = APIRouter(route_class=SignedRoute)


class WhatIfRequest(Record):
    run_id: Id


class ItemChange(Record):
    """`good` is the difference in good matches. It can be negative."""

    item_id: str
    to: Literal["MUST", "NICE"]
    good: int
    # False without AI when students have several resumes: which one counts depends on fit, and fit
    # depends on the checklist.
    is_exact: bool


class WhatIf(Record):
    rules: tuple[RuleChange, ...]
    items: tuple[ItemChange, ...]


@router.post("/internal/runs/what-if")
def what_if(request: WhatIfRequest, actor: Annotated[Actor, Depends(current_actor)]) -> WhatIf:
    """What each small change of the checklist would do to a finished run, one at a time."""
    run = open_for_officer(request.run_id, actor)
    return WhatIf(rules=tuple(_rule_changes(run)), items=tuple(_item_changes(run)))


def _rule_changes(run: SavedRun) -> list[RuleChange]:
    database = get_database()
    applicants, _ = read_applicants_for_run(database)
    out = {r.student_id for r in run.students().values() if r.group == "NOT_ELIGIBLE"}
    batches = {a.batch for a in applicants if a.batch is not None}
    shut_out = [a for a in applicants if a.student_id in out]
    options = newcomers(run.checklist.rules, shut_out, batches)
    versions = {r.version_id for _, let_in in options for a in let_in for r in a.resumes}
    entries = read_entries(database, sorted(versions), run.added_skills, with_ai=run.uses_ai)
    return [
        count_rule_change(option, let_in, run.checklist, entries, run.settings, uses_ai=run.uses_ai)
        for option, let_in in options
    ]


def _item_changes(run: SavedRun) -> Iterator[ItemChange]:
    records = run.students().values()
    now = count_good(records)
    is_exact = run.uses_ai or all(len(record.resumes) <= 1 for record in records)
    for item in run.checklist.items:
        to = _step_down(item)
        if to is None:
            continue
        change = ChecklistChange(item_id=item.id, to=to)
        try:
            changed = change_checklist(run.checklist, [change])
        except ToolProblemError:  # the last must-have has to stay
            continue
        good = count_good(rank_with(run, changed).values()) - now
        yield ItemChange(item_id=item.id, to=to, good=good, is_exact=is_exact)


def _step_down(item: ChecklistItem) -> Literal["MUST", "NICE"] | None:
    if item.kind == "NICE":
        return None
    return "MUST" if item.core else "NICE"


class HelpRequest(Record):
    student_id: Id
    run_ids: tuple[Id, ...] = Field(max_length=MAX_RUNS)


class Opening(Record):
    """With this requirement shown in use, the student would have been a good match."""

    run_id: str
    item_id: str


class Help(Record):
    openings: tuple[Opening, ...]


@router.post("/internal/students/what-would-help")
def what_would_help(request: HelpRequest, actor: Annotated[Actor, Depends(current_actor)]) -> Help:
    """One student's own past results, each with one more requirement proven. Not a prediction."""
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can see this")
    past = read_past_results(get_database(), [request.student_id], request.run_ids)
    return Help(
        openings=tuple(
            Opening(run_id=result.record.run_id, item_id=item.id)
            for result in past
            for item in items_that_help(
                result.checklist, result.record, result.entries, result.settings
            )
        )
    )
