"""What an officer does with a finished run. Spec: buildPlan.md sections 11.6 and 22."""

from collections.abc import Sequence
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import AwareDatetime, Field

from prism.api.errors import ApiError
from prism.api.security import Actor, SignedRoute, current_actor
from prism.engine.run_results import place_records
from prism.models.base import Record
from prism.models.run_record import StudentRecord
from prism.store.assistant import SavedRun, open_run
from prism.store.database import get_database
from prism.store.runs import RunGoneError, RunStore

MAX_ACCEPTED = 1000

router = APIRouter(route_class=SignedRoute)


class SeenResult(Record):
    student_id: str = Field(min_length=1, max_length=64)
    updated_at: AwareDatetime  # the state the officer looked at


class AcceptRequest(Record):
    run_id: str = Field(min_length=1, max_length=64)
    results: tuple[SeenResult, ...] = Field(min_length=1, max_length=MAX_ACCEPTED)


class Accepted(Record):
    accepted: int
    left: int


def open_for_officer(run_id: str, actor: Actor) -> SavedRun:
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can use a run")
    run = open_run(get_database(), run_id)
    if run is None:
        raise ApiError(404, "NOT_FOUND", "This run does not exist or is not finished")
    return run


@router.post("/internal/runs/accept")
def accept_results(
    request: AcceptRequest, actor: Annotated[Actor, Depends(current_actor)]
) -> Accepted:
    """Puts results that came after publishing into the run, with everyone's position made again."""
    run = open_for_officer(request.run_id, actor)
    seen: dict[str, datetime] = {result.student_id: result.updated_at for result in request.results}
    if len(seen) != len(request.results):
        raise ApiError(400, "INVALID", "Each student can be named once")

    def place(records: Sequence[StudentRecord]) -> dict[str, int]:
        order = "SCORE" if run.uses_ai else "FIT"
        return place_records(run.checklist, records, run.settings, order)

    try:
        left = RunStore(get_database()).accept_updates(run.run_id, seen, place)
    except RunGoneError:
        raise ApiError(404, "NOT_FOUND", "This run does not exist any more") from None
    if left is None:
        raise ApiError(409, "CHANGED", "One of these results has changed since you saw it")
    return Accepted(accepted=len(seen), left=left)
