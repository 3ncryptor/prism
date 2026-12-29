"""The AI's instructions, for the placement team to read, and its own guidance to change (D121)."""

import asyncio
import logging
import re
from typing import Annotated

from fastapi import APIRouter, Depends

from prism.api.errors import ApiError
from prism.api.security import Actor, SignedRoute, current_actor
from prism.gateway.errors import AiOff, GatewayError, QuotaReached, SettingMissing
from prism.gateway.prompt_files import load_prompt, prompt_names, with_guidance
from prism.gateway.service import get_gateway
from prism.guidance.rules import problem_in
from prism.guidance.trial import try_guidance
from prism.models.guidance import (
    AiTask,
    AiTasks,
    GuidanceInput,
    GuidedTask,
    InstructionPart,
    Trial,
)
from prism.store.database import get_database
from prism.store.guidance import PROMPTS, GuidanceStore

TRIAL_S = 50

router = APIRouter(route_class=SignedRoute)
logger = logging.getLogger(__name__)


def officer(actor: Annotated[Actor, Depends(current_actor)]) -> Actor:
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only the placement team can do this")
    return actor


@router.get("/internal/ai-tasks")
def list_ai_tasks(_actor: Annotated[Actor, Depends(officer)]) -> AiTasks:
    return _tasks(GuidanceStore(get_database()))


@router.post("/internal/ai-guidance/try")
def try_new_guidance(request: GuidanceInput, _actor: Annotated[Actor, Depends(officer)]) -> Trial:
    text = _checked(request)
    store = GuidanceStore(get_database())
    now = store.prompt(request.task)
    version = store.versions(request.task)[0].version + 1
    changed = with_guidance(load_prompt(PROMPTS[request.task]), text, version)

    async def run() -> Trial:
        async with asyncio.timeout(TRIAL_S):
            return await try_guidance(get_gateway(), request.task, now, changed)

    try:
        trial = asyncio.run(run())
    except (AiOff, SettingMissing):
        message = "AI is switched off, so nothing can be tried right now."
        raise ApiError(503, "UNAVAILABLE", message) from None
    except QuotaReached:
        message = "Today's free AI limit is used. Try again after the reset."
        raise ApiError(503, "UNAVAILABLE", message) from None
    except (GatewayError, TimeoutError) as error:
        logger.warning("Guidance could not be tried: %s", type(error).__name__)
        raise ApiError(503, "UNAVAILABLE", "The AI did not answer. Try again.") from None
    if trial.passed:
        store.remember_passed(request.task, text)
    return trial


@router.post("/internal/ai-guidance")
def use_guidance(request: GuidanceInput, actor: Annotated[Actor, Depends(officer)]) -> AiTasks:
    """Makes it the next version. Going back to an old one is the same, with its text."""
    text = _checked(request)
    store = GuidanceStore(get_database())
    if not store.has_passed(request.task, text):
        raise ApiError(
            409, "CONFLICT", "Try this text on the samples first. It has not passed yet."
        )
    if not store.save(request.task, text, actor.id):
        message = "Someone else changed this guidance at the same moment. Look at theirs first."
        raise ApiError(409, "CONFLICT", message)
    return _tasks(store)


def _checked(request: GuidanceInput) -> str:
    text = request.text.strip()
    if problem := problem_in(request.task, text):
        raise ApiError(400, "INVALID", problem)
    return text


def _tasks(store: GuidanceStore) -> AiTasks:
    guided = {name: task for task, name in PROMPTS.items()}
    return AiTasks(tasks=tuple(_task(store, name, guided.get(name)) for name in prompt_names()))


def _task(store: GuidanceStore, name: str, guided: GuidedTask | None) -> AiTask:
    pieces = re.split(r"^# (.+)\n", load_prompt(name).text, flags=re.M)
    parts = [("", pieces[0]), *zip(pieces[1::2], pieces[2::2], strict=True)]
    return AiTask(
        id=name.partition(".")[0],
        parts=tuple(
            InstructionPart(heading=heading, text=text.strip()) for heading, text in parts if text
        ),
        can_guide=guided is not None,
        versions=store.versions(guided) if guided else (),
        is_in_use=store.is_in_use(guided) if guided else True,
    )
