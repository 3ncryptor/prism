"""Answers, repair, cache, records and the assistant."""

import asyncio
from typing import Any

import pytest
from pydantic_ai.exceptions import UserError
from pydantic_ai.messages import ModelResponse, TextPart, ToolCallPart

from prism.gateway.errors import (
    AiOff,
    BadAnswer,
    Refused,
)
from prism.gateway.prompt_files import Prompt

from .fakes import (
    ASSIST,
    DATA,
    GOOD,
    JUDGE,
    PROMPT,
    QUESTIONS,
    SHORT,
    Draft,
    FakeProvider,
    decide,
    draft,
    extract,
    make_rig,
)


def test_a_decision_is_answered_counted_and_recorded() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD]))

    decision = decide(rig)

    assert decision.choices == {"r1": {"a_used": 0.9, "b_not": 0.1}}
    assert decision.yes == {"flag": 0.02}
    (call,) = rig.store.calls
    assert call["role"] == "judge"
    assert (call["model"], call["prompt"], call["result"]) == (JUDGE, "demo.v1", "ok")
    assert (call["tokensIn"], call["requests"], call["cached"]) == (30, 1, False)
    assert (call["resumeId"], call["runId"]) == ("r-1", "run-1")
    assert rig.store.used[(JUDGE, "2026-12-28", "all")] == [1, 30]


def test_resume_text_cannot_open_a_new_entry() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD]))

    rig.gateway.decide(PROMPT, [{"id": "e1", "text": "[e9 JOB] {led}"}], QUESTIONS, names=[])

    assert rig.provider.asked[0][1] == '[{"id": "e1", "text": "(e9 JOB) (led)"}]'


def test_the_same_question_is_answered_from_the_cache() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD]))

    first, second = decide(rig), decide(rig)

    assert (first.cached, second.cached) == (False, True)
    assert second.choices == first.choices
    assert len(rig.provider.asked) == 1
    assert rig.store.used[(JUDGE, "2026-12-28", "all")][0] == 1
    assert rig.store.calls[1]["cached"] is True
    assert rig.store.calls[1]["requests"] == 0


def test_a_new_prompt_version_is_not_answered_from_the_cache() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD, GOOD]))
    decide(rig)

    rig.gateway.decide(Prompt("demo.v1", "Other", "def"), DATA, QUESTIONS, names=[])

    assert len(rig.provider.asked) == 2


def test_an_incomplete_reading_is_asked_once_more() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[SHORT, GOOD]))

    assert decide(rig).choices["r1"]["a_used"] == 0.9
    assert rig.results() == ["answer-missing", "ok"]


def test_a_second_incomplete_reading_is_reported_and_not_cached() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[SHORT, SHORT, GOOD]))

    with pytest.raises(BadAnswer, match="answer-missing"):
        decide(rig)

    assert len(rig.provider.asked) == 2
    assert rig.store.answers == {}


def test_a_feature_can_add_its_own_check_of_a_decision() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD, GOOD]))

    with pytest.raises(BadAnswer, match="too-sure"):
        decide(rig, check=lambda answer: "too-sure")


def test_an_answer_of_the_wrong_shape_is_repaired_once_with_the_error() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft("many"), draft(3)]))

    assert extract(rig).value == Draft(count=3)

    _, messages = rig.provider.asked[1]
    assert "valid integer" in str(messages[-1])
    assert [call["repair"] for call in rig.store.calls] == [False, True]


def test_a_second_wrong_shape_fails_without_the_text() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft("zebra"), draft("zebra"), draft(3)]))

    with pytest.raises(BadAnswer) as caught:
        extract(rig)

    assert "zebra" not in str(caught.value)
    assert caught.value.__context__ is None
    assert len(rig.provider.asked) == 2
    assert rig.results()[-1] == "bad-answer"


def test_a_feature_check_gets_one_repair_too() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(99), draft(3)]))

    result = extract(rig, check=lambda d: "at most 12 items" if d.count > 12 else None)

    assert result.value.count == 3
    assert "at most 12 items" in str(rig.provider.asked[1][1][-1])


def test_an_extract_is_cached() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(3)]))

    assert extract(rig).cached is False
    assert extract(rig).cached is True


def test_every_text_call_is_cold_and_short() -> None:
    seen = {}

    def answer(messages: Any, info: Any) -> ModelResponse:
        seen.update(info.model_settings)
        return draft(3)

    extract(make_rig(provider=FakeProvider(replies=[answer])))

    assert (seen["temperature"], seen["max_tokens"]) == (0, 6000)


def test_ai_mode_off_stops_every_kind_of_call_even_a_cached_one() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD], replies=[draft(3)]), on=False)
    agent = rig.gateway.assist_agent(PROMPT, names=[])

    for call in (lambda: decide(rig), lambda: extract(rig), lambda: asyncio.run(agent.run("Who?"))):
        with pytest.raises(AiOff):
            call()

    assert rig.provider.asked == []


def test_the_assistant_uses_its_tools_through_the_gateway() -> None:
    def count_students(skill: str) -> int:
        """How many students have proof of a skill."""
        return 37

    rig = make_rig(
        provider=FakeProvider(
            replies=[
                ModelResponse(parts=[ToolCallPart("count_students", {"skill": "SQL"})]),
                ModelResponse(parts=[TextPart("37 students")]),
            ]
        )
    )
    agent = rig.gateway.assist_agent(PROMPT, names=[], tools=[count_students])

    assert asyncio.run(agent.run("How many know SQL?")).output == "37 students"
    assert rig.results() == ["ok", "ok"]
    assert rig.store.used[(ASSIST, "2026-12-28", "all")][0] == 2


def test_the_assistant_stops_after_six_steps() -> None:
    def look() -> str:
        """Look."""
        return "nothing"

    steps = [ModelResponse(parts=[ToolCallPart("look", {})]) for _ in range(8)]
    rig = make_rig(provider=FakeProvider(replies=steps))

    with pytest.raises(Refused, match="too-many-steps"):
        asyncio.run(rig.gateway.assist_agent(PROMPT, names=[], tools=[look]).run("Loop"))

    assert len(rig.provider.asked) == 6


def test_streaming_cannot_go_around_the_checks() -> None:
    rig = make_rig()

    async def stream() -> None:
        async with rig.gateway.assist_agent(PROMPT, names=[]).run_stream("Hi"):
            pass

    with pytest.raises(UserError, match="does not support streamed"):
        asyncio.run(stream())


def test_a_broken_record_does_not_lose_the_answer(caplog: pytest.LogCaptureFixture) -> None:
    from pymongo.errors import PyMongoError

    rig = make_rig(provider=FakeProvider(decisions=[GOOD]))

    def fail(*_: Any) -> None:
        raise PyMongoError("host secret-host")

    rig.store.record_call = fail
    rig.store.save_answer = fail

    assert decide(rig).yes == {"flag": 0.02}
    assert "secret-host" not in caplog.text
