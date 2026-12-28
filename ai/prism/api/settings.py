"""The scoring numbers in use, for the officer's read-only screen (O8)."""

from typing import Annotated

from fastapi import APIRouter, Depends

from prism.api.errors import ApiError
from prism.api.security import Actor, SignedRoute, current_actor
from prism.models.base import Record
from prism.models.settings import GroupSettings, MarkSettings, ScoreSettings
from prism.store.database import get_database
from prism.store.run_inputs import read_settings

router = APIRouter(route_class=SignedRoute)


class Scoring(Record):
    """The part of the settings that decides a student's group."""

    version: int
    marks: MarkSettings
    score: ScoreSettings
    groups: GroupSettings


@router.get("/internal/scoring")
def get_scoring(actor: Annotated[Actor, Depends(current_actor)]) -> Scoring:
    """Read here and not by the web app, because the values of a new install are in this code."""
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can see the scoring settings")
    used = read_settings(get_database())
    return Scoring(version=used.version, marks=used.marks, score=used.score, groups=used.groups)
