"""Faults, waits, daily limits and fallbacks."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest

from prism.gateway.errors import (
    ModelBusy,
    ModelFailed,
    QuotaReached,
    SettingMissing,
)
from prism.gateway.quota import ModelLimits

from .fakes import (
    ASSIST,
    EXTRACT,
    GOOD,
    JUDGE,
    LIMITS,
    PROMPT,
    QUESTIONS,
    FakeProvider,
    HttpError,
    decide,
    draft,
    extract,
    make_rig,
)


def test_a_passing_fault_is_tried_three_times_with_growing_waits() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[HttpError(503), TimeoutError(), GOOD]))

    decide(rig)

    assert rig.results() == ["unavailable", "timeout", "ok"]
    waits = [seconds for seconds in rig.sleeps if seconds > 0.4]
    assert 0.5 <= waits[0] <= 1 <= waits[1] <= 2


def test_after_three_faults_it_stops() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[HttpError(500)] * 4))

    with pytest.raises(ModelFailed, match="unavailable"):
        decide(rig)

    assert len(rig.provider.asked) == 3


def test_a_refused_request_is_not_repeated() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[HttpError(400), GOOD]))

    with pytest.raises(ModelFailed, match="rejected"):
        decide(rig)

    assert len(rig.provider.asked) == 1


def test_a_short_429_waits_as_told() -> None:
    rig = make_rig(
        provider=FakeProvider(decisions=[HttpError(429, headers={"retry-after": "4"}), GOOD])
    )

    decide(rig)

    assert any(seconds == pytest.approx(4, abs=0.5) for seconds in rig.sleeps)
    assert rig.results() == ["rate-limited", "ok"]


def test_a_long_429_pauses_the_model_for_every_caller() -> None:
    rig = make_rig(
        provider=FakeProvider(decisions=[HttpError(429, headers={"retry-after": "120"}), GOOD])
    )

    for _ in range(2):
        with pytest.raises(ModelBusy) as caught:
            decide(rig)
        assert caught.value.retry_at is not None

    assert len(rig.provider.asked) == 1


def test_a_daily_429_pauses_until_midnight_pacific() -> None:
    body = '{"quotaId": "GenerateRequestsPerDayPerProject", "retryDelay": "3s"}'
    rig = make_rig(provider=FakeProvider(decisions=[HttpError(429, body)]))

    with pytest.raises(ModelBusy) as caught:
        decide(rig)

    assert caught.value.retry_at.isoformat() == "2026-12-29T08:00:00+00:00"


def test_no_limit_for_a_model_means_no_call() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD]), limits={})

    with pytest.raises(SettingMissing, match=f"AI_LIMITS.*{JUDGE}"):
        decide(rig)

    assert rig.provider.asked == []


def one_a_day() -> ModelLimits:
    return LIMITS.model_copy(update={"requests_per_day": 2})  # 80% of 2 is 1


def test_a_used_up_day_stops_the_call_and_says_when() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[GOOD, GOOD]), limits={JUDGE: one_a_day()})
    decide(rig, purpose="upload")

    with pytest.raises(QuotaReached) as caught:
        rig.gateway.decide(
            PROMPT, [{"id": "e2", "text": "Other"}], QUESTIONS, names=[], purpose="upload"
        )

    assert caught.value.retry_at.isoformat() == "2026-12-29T08:00:00+00:00"
    assert len(rig.provider.asked) == 1
    assert rig.results()[-1] == "daily-limit"


def test_writing_falls_back_to_the_other_writing_model() -> None:
    rig = make_rig(provider=FakeProvider(replies=[HttpError(429, "PerDay"), draft(3)]))

    result = extract(rig)

    assert result.model == ASSIST
    assert [model for model, _ in rig.provider.asked] == [EXTRACT, ASSIST]


def test_reading_never_switches_model() -> None:
    rig = make_rig(provider=FakeProvider(decisions=[HttpError(429, "PerDay"), GOOD]))

    with pytest.raises(ModelBusy):
        decide(rig)

    assert [model for model, _ in rig.provider.asked] == [JUDGE]


def test_an_extract_and_its_repair_share_one_time_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("prism.gateway.service.EXTRACT_S", 0.2, raising=False)
    rig = make_rig()

    @asynccontextmanager
    async def slow(model: str) -> AsyncIterator[None]:
        await asyncio.sleep(2)
        yield

    rig.provider.open_model = slow

    with pytest.raises(ModelFailed, match="timeout") as caught:
        extract(rig)

    assert caught.value.__context__ is None
    assert rig.results()[0] == "cancelled"
