"""POST /internal/assistant: an officer's question, answered while the officer waits.

Spec: buildPlan.md sections 14 and 22. The answer comes as one JSON object per line: a "step" for
each tool, so the panel can say what is happening, then one "answer" or one "error". The answer is
not sent word by word, because code must be able to remove a claim before anyone reads it.

Nothing is saved here. The web app adds the turn to `assistantThreads`.
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Depends

from prism.api.errors import ApiError, describe_error
from prism.api.security import Actor, SignedRoute, current_actor
from prism.assistant.labels import STUDENT, Labels
from prism.assistant.loop import answer_question
from prism.assistant.people import NameProblemError
from prism.assistant.session import Session
from prism.documents.details import hide_details
from prism.gateway.errors import (
    AiOff,
    GatewayError,
    ModelBusy,
    QuotaReached,
    SettingMissing,
)
from prism.gateway.prompt_files import Prompt
from prism.gateway.service import Gateway, get_gateway
from prism.models.assistant import (
    AnswerEvent,
    AskRequest,
    AssistantTurn,
    ErrorEvent,
    StepEvent,
    ToolName,
)
from prism.retrieval.bm25 import words
from prism.store.assistant import open_latest_run, read_people, read_turns
from prism.store.database import get_database
from prism.store.guidance import GuidanceStore

OFF = "The assistant is switched off."

router = APIRouter(route_class=SignedRoute)
logger = logging.getLogger(__name__)

type Event = StepEvent | AnswerEvent | ErrorEvent


@dataclass(frozen=True)
class Prepared:
    gateway: Gateway
    session: Session
    question: str
    turns: list[AssistantTurn]
    prompt: Prompt


def prepare(request: AskRequest, actor: Annotated[Actor, Depends(current_actor)]) -> Prepared:
    """Everything that can be refused before the answer starts, so it gets a normal error."""
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can ask about students")
    question = request.message.strip()
    if not question:
        raise ApiError(400, "INVALID", "Write a question")
    database = get_database()
    turns: list[AssistantTurn] | None = []
    if request.thread_id:
        turns = read_turns(database, request.thread_id, request.job_id, actor.id)
    if turns is None:
        raise ApiError(404, "NOT_FOUND", "This conversation does not exist")
    run = open_latest_run(database, request.job_id)
    if run is None:
        raise ApiError(409, "NO_RUN", "Match the students for this job first, then ask about them")

    session = Session(run, read_people(database), Labels(avoid=STUDENT.findall(question)))
    ordinary = {word for item in run.checklist.items for word in words(item.text)}
    try:
        labelled = session.people.label_question(
            hide_details(question), run.students().keys(), session.labels.for_student, ordinary
        )
    except NameProblemError as problem:
        raise ApiError(400, "WHICH_STUDENT", str(problem)) from None
    prompt = GuidanceStore(database).prompt("assist")
    return Prepared(_open_gateway(), session, labelled, turns, prompt)


def _open_gateway() -> Gateway:
    try:
        gateway = get_gateway()
        gateway.check_on()
    except (AiOff, SettingMissing) as error:
        logger.warning("The assistant can't be used: %s", error)  # names a setting, not its value
        raise ApiError(503, "UNAVAILABLE", OFF) from None
    return gateway


@router.post("/internal/assistant")
async def ask_assistant(
    prepared: Annotated[Prepared, Depends(prepare)],
) -> AsyncIterator[StepEvent | AnswerEvent | ErrorEvent]:
    events: asyncio.Queue[Event | None] = asyncio.Queue()
    loop = asyncio.get_running_loop()

    def show_step(tool: ToolName) -> None:
        # Tools run in threads, and a queue belongs to its loop.
        loop.call_soon_threadsafe(events.put_nowait, StepEvent(tool=tool))

    async def work() -> None:
        prepared.session.on_step = show_step
        last = await _answer(prepared)
        events.put_nowait(last)
        events.put_nowait(None)

    working = asyncio.create_task(work())
    try:
        while (event := await events.get()) is not None:
            yield event
    finally:
        working.cancel()  # the officer closed the panel


async def _answer(prepared: Prepared) -> AnswerEvent | ErrorEvent:
    try:
        turn = await answer_question(
            prepared.gateway, prepared.session, prepared.question, prepared.turns, prepared.prompt
        )
        return AnswerEvent(turn=turn)
    except QuotaReached as error:
        message = "Today's free AI limit is used. The assistant works again after the reset."
        return ErrorEvent(code="QUOTA_REACHED", message=message, retry_at=error.retry_at)
    except ModelBusy as error:
        message = "The assistant is busy. Ask again in a moment."
        return ErrorEvent(code="BUSY", message=message, retry_at=error.retry_at)
    except (AiOff, SettingMissing) as error:
        logger.warning("The assistant can't be used: %s", error)
        return ErrorEvent(code="UNAVAILABLE", message=OFF)
    except GatewayError as error:
        logger.warning("The assistant got no answer: %s", type(error).__name__)
        return ErrorEvent(code="UNAVAILABLE", message="The AI did not answer. Ask again.")
    except Exception as error:  # noqa: BLE001 - the answer has started, so no other error can be sent
        logger.error("The assistant failed: %s", describe_error(error))
        return ErrorEvent(code="INTERNAL", message="Something went wrong")
