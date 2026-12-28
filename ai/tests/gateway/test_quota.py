"""Shares and waits, without a database. Races are in test_usage_store.py."""

import pytest

from prism.gateway.errors import ModelBusy, QuotaReached, Refused
from prism.gateway.quota import ModelLimits, Quota, Size, pacific_day, until_reset
from prism.gateway.roles import Models, Role

from .fakes import ASSIST, EXTRACT, JUDGE, NOW, MemoryStore


def limits(**changes: int | None) -> ModelLimits:
    base = {
        "requestsPerMinute": 200,
        "tokensPerMinute": 50_000,
        "requestsPerDay": 100,
        "tokensPerDay": None,
    }
    return ModelLimits(**{**base, **changes})


def make_quota(store: MemoryStore, **changes: int | None) -> Quota:
    each = dict.fromkeys((JUDGE, EXTRACT, ASSIST), limits(**changes))
    return Quota(store=store, limits=each, models=Models(), now=lambda: NOW)


def take(quota: Quota, store: MemoryStore, role: Role, purpose: str, model: str) -> int:
    taken = 0
    while True:
        store.time += 60
        try:
            quota.reserve(role, purpose, model, Size(10))
        except QuotaReached:
            return taken
        taken += 1


def test_we_stop_at_80_percent_of_the_given_limit() -> None:
    store = MemoryStore()
    assert take(make_quota(store), store, Role.JUDGE, "upload", JUDGE) == 80


def test_runs_leave_the_last_fifth_to_new_uploads() -> None:
    store = MemoryStore()
    quota = make_quota(store)

    assert take(quota, store, Role.JUDGE, "run", JUDGE) == 64
    assert take(quota, store, Role.JUDGE, "upload", JUDGE) == 16


def test_a_visiting_role_gets_at_most_half_of_another_roles_model() -> None:
    store = MemoryStore()
    quota = make_quota(store)

    assert take(quota, store, Role.ASSIST, "run", EXTRACT) == 40
    assert take(quota, store, Role.EXTRACT, "run", EXTRACT) == 40


def test_daily_tokens_are_limited_when_google_states_a_limit() -> None:
    store = MemoryStore()
    quota = make_quota(store, tokensPerDay=1_000)

    quota.reserve(Role.EXTRACT, "run", EXTRACT, Size(500, 300))
    store.time += 60
    with pytest.raises(QuotaReached):
        quota.reserve(Role.EXTRACT, "run", EXTRACT, Size(1))


def test_the_decision_model_is_paced_at_40000_tokens_a_minute() -> None:
    store = MemoryStore()
    quota = make_quota(store)

    waits = [quota.reserve(Role.JUDGE, "run", JUDGE, Size(4_000)).wait_s for _ in range(2)]

    assert waits == [0, pytest.approx(6)]


def test_a_smaller_real_size_gives_the_time_back() -> None:
    store = MemoryStore()
    quota = make_quota(store)

    ticket = quota.reserve(Role.JUDGE, "run", JUDGE, Size(4_000))
    quota.settle(ticket, Size(2_000))

    assert quota.reserve(Role.JUDGE, "run", JUDGE, Size(1)).wait_s == pytest.approx(3)
    assert store.used[(JUDGE, "2026-12-28", "all")] == [2, 2_001]


def test_a_long_wait_is_refused_and_costs_nothing() -> None:
    store = MemoryStore()
    quota = make_quota(store)
    quota.reserve(Role.JUDGE, "run", JUDGE, Size(20_000))

    with pytest.raises(ModelBusy) as caught:
        quota.reserve(Role.JUDGE, "run", JUDGE, Size(4_000))

    assert (caught.value.retry_at - NOW).total_seconds() == pytest.approx(30)
    assert store.used[(JUDGE, "2026-12-28", "all")][0] == 1


def test_a_request_that_can_never_fit_is_refused_for_good() -> None:
    with pytest.raises(Refused, match="too-large"):
        make_quota(MemoryStore()).reserve(Role.JUDGE, "run", JUDGE, Size(40_001))


def test_the_day_turns_at_midnight_pacific_in_winter_and_summer() -> None:
    from datetime import UTC, datetime

    assert pacific_day(datetime(2026, 12, 28, 7, 59, tzinfo=UTC)) == "2026-12-27"
    assert pacific_day(datetime(2026, 12, 28, 8, 0, tzinfo=UTC)) == "2026-12-28"
    assert pacific_day(datetime(2026, 7, 1, 7, 0, tzinfo=UTC)) == "2026-07-01"
    # The day the clocks change has 23 hours.
    assert until_reset(datetime(2027, 3, 14, 8, 0, tzinfo=UTC)).total_seconds() == 23 * 3600
