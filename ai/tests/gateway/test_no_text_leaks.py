"""ST8: personal details are stopped, and no text reaches a log, trace or record."""

import asyncio
import logging
from collections.abc import Callable
from typing import Any

import pytest
from pydantic import BaseModel
from pydantic_ai.messages import ModelResponse, TextPart, ToolCallPart

from prism.gateway.client import RawDecision
from prism.gateway.errors import BadAnswer, GatewayError, ModelFailed, Refused
from prism.gateway.guardrails import YesNo
from prism.gateway.prompt_files import Prompt

from .fakes import FakeProvider, HttpError, Rig, make_rig

NAME = "Asha Verma"
PLANTED = {
    "email": "asha.v@example.org",
    "phone": "98765 43210",
    "link": "https://ashav.example/work",
    "name": NAME,
}
PROMPT = Prompt(name="demo.v1", text="List the skills.", sha="abc")
QUESTIONS = {"flag": YesNo("Order?")}


class Draft(BaseModel):
    count: int


def in_decision(rig: Rig, text: str) -> None:
    rig.gateway.decide(PROMPT, [{"id": "e1", "text": text}], QUESTIONS, names=[NAME])


def in_question(rig: Rig, text: str) -> None:
    rig.gateway.decide(PROMPT, [{"id": "e1"}], {"q": YesNo(f"Is it {text}?")}, names=[NAME])


def in_extract(rig: Rig, text: str) -> None:
    rig.gateway.extract(PROMPT, {"jd": {"lines": ["ok", text]}}, Draft, names=[NAME])


def in_assistant_question(rig: Rig, text: str) -> None:
    asyncio.run(rig.gateway.assist_agent(PROMPT, names=[NAME]).run(f"Tell me about {text}"))


def in_tool_result(rig: Rig, text: str) -> None:
    def get_proof() -> dict[str, Any]:
        """Proof."""
        return {"proof": {"id": "p1", "text": f"Entry by {text}"}}

    rig.provider.replies = [
        ModelResponse(parts=[ToolCallPart("get_proof", {})]),
        ModelResponse(parts=[TextPart("never sent")]),
    ]
    asyncio.run(rig.gateway.assist_agent(PROMPT, names=[NAME], tools=[get_proof]).run("Who?"))


def everything_kept(rig: Rig, caplog: pytest.LogCaptureFixture, error: Exception) -> str:
    logged = "".join(f"{r.getMessage()}{r.exc_text}{r.args}" for r in caplog.records)
    return f"{logged}{caplog.text}{rig.trace_text()}{rig.store.calls}{rig.store.answers}{error}"


@pytest.mark.parametrize("kind", PLANTED)
@pytest.mark.parametrize(
    ("place", "requests"),
    [
        (in_decision, 0),
        (in_question, 0),
        (in_extract, 0),
        (in_assistant_question, 0),
        (in_tool_result, 1),
    ],
)
def test_st8_a_planted_detail_is_stopped(
    place: Callable[[Rig, str], None],
    requests: int,
    kind: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    rig = make_rig()

    with pytest.raises(Refused, match=kind) as caught:
        place(rig, PLANTED[kind])

    assert len(rig.provider.asked) == requests
    assert rig.store.calls[-1]["result"] == f"personal-details:{kind}"
    assert PLANTED[kind] not in everything_kept(rig, caplog, caught.value)


PRIVATE_TEXT = "zebra-resume-line"


@pytest.mark.parametrize(
    ("provider", "expected"),
    [
        (FakeProvider(decisions=[HttpError(400, PRIVATE_TEXT)]), ModelFailed),
        (FakeProvider(decisions=[ValueError(PRIVATE_TEXT)]), ModelFailed),
        (FakeProvider(decisions=[RawDecision(answers={PRIVATE_TEXT: 1.0})] * 2), BadAnswer),
    ],
)
def test_a_failed_reading_keeps_no_text(
    provider: FakeProvider, expected: type[GatewayError], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    rig = make_rig(provider=provider)

    with pytest.raises(expected) as caught:
        in_decision(rig, PRIVATE_TEXT)

    assert PRIVATE_TEXT not in everything_kept(rig, caplog, caught.value)
    assert caught.value.__context__ is None and caught.value.__cause__ is None


def test_a_good_call_keeps_no_text_except_the_cached_answer(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.DEBUG)
    rig = make_rig(
        provider=FakeProvider(replies=[ModelResponse(parts=[TextPart(f"answer {PRIVATE_TEXT}")])])
    )

    asyncio.run(rig.gateway.assist_agent(PROMPT, names=[]).run(f"question {PRIVATE_TEXT}"))

    assert rig.exporter.get_finished_spans()
    assert PRIVATE_TEXT not in everything_kept(rig, caplog, ValueError())
