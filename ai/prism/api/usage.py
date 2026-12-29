"""How much of today's AI limits is used, for the Quality page (O7). No AI call is made."""

import os
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends

from prism.api.errors import ApiError
from prism.api.security import Actor, SignedRoute, current_actor
from prism.gateway.errors import SettingMissing
from prism.gateway.quota import ModelLimits, next_reset, pacific_day, parse_limits, usable_per_day
from prism.gateway.roles import Models, Role, is_on
from prism.models.base import Record
from prism.store.database import get_database

router = APIRouter(route_class=SignedRoute)


class ModelUsage(Record):
    """The limits are the part of Google's own that Prism lets itself use. None: not set."""

    model: str
    roles: tuple[Role, ...]  # what it is used for. Two jobs can share one model
    requests: int
    request_limit: int | None
    tokens: int
    token_limit: int | None


class AiUsage(Record):
    # NOT_SET: a setting is missing or wrong, so no AI call is made
    state: Literal["ON", "OFF", "NOT_SET"]
    models: tuple[ModelUsage, ...]
    resets_at: datetime


@router.get("/internal/usage")
def get_usage(actor: Annotated[Actor, Depends(current_actor)]) -> AiUsage:
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can see this")
    now = datetime.now(UTC)
    try:
        models, limits = Models.from_env(os.environ), parse_limits(os.environ.get("AI_LIMITS"))
        state = "ON" if is_on(os.environ) else "OFF"
    except SettingMissing:
        return AiUsage(state="NOT_SET", models=(), resets_at=next_reset(now))
    if state == "ON" and models.judge not in limits:
        state = "NOT_SET"
    names = list(dict.fromkeys(models.home(role) for role in Role))
    day = {"_id": {"$in": [f"{name}:{pacific_day(now)}" for name in names]}}
    counts = {found["model"]: found for found in get_database()["aiQuota"].find(day)}
    return AiUsage(
        state=state,
        models=tuple(_usage_of(name, models, limits, counts.get(name, {})) for name in names),
        resets_at=next_reset(now),
    )


def _usage_of(
    name: str, models: Models, limits: Mapping[str, ModelLimits], count: Mapping[str, Any]
) -> ModelUsage:
    roles: Sequence[Role] = [role for role in Role if models.home(role) == name]
    requests, tokens = usable_per_day(limits[name]) if name in limits else (None, None)
    return ModelUsage(
        model=name,
        roles=tuple(roles),
        requests=count.get("requests", 0),
        request_limit=requests,
        tokens=count.get("tokens", 0),
        token_limit=tokens,
    )
