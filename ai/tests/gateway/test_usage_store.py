"""The parts that must hold when many processes work at once. Needs Docker."""

import multiprocessing
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

import pytest
from pymongo import MongoClient
from pymongo.database import Database

from prism.gateway.errors import ModelBusy, QuotaReached
from prism.gateway.quota import ModelLimits, Quota, Size
from prism.gateway.roles import Models, Role
from prism.store.usage import DayCaps, UsageStore

from .fakes import JUDGE, NOW

pytestmark = pytest.mark.integration
CALLS = 50
DAY = "2026-12-28"


@pytest.fixture
def database(mongo_uri: str) -> Iterator[Database[dict[str, Any]]]:
    with MongoClient(mongo_uri) as client:
        client.drop_database("gateway_test")
        yield client.get_database("gateway_test")


@pytest.fixture
def store(database: Database[dict[str, Any]]) -> UsageStore:
    store = UsageStore(database)
    store.ensure_indexes()
    return store


def make_quota(store: UsageStore, per_day: int, tokens_per_day: int | None = None) -> Quota:
    # So many a minute that pacing never refuses: this test is about the day.
    limits = ModelLimits(
        requestsPerMinute=10_000_000,
        tokensPerMinute=1_000_000_000,
        requestsPerDay=per_day,
        tokensPerDay=tokens_per_day,
    )
    return Quota(store=store, limits={JUDGE: limits}, models=Models(), now=lambda: NOW)


def try_once(quota: Quota, tokens: int = 100) -> bool:
    try:
        quota.reserve(Role.JUDGE, "upload", JUDGE, Size(tokens))
    except QuotaReached:
        return False
    return True


def worker(uri: str, count: int) -> int:
    with MongoClient(uri) as client:
        quota = make_quota(UsageStore(client.get_default_database()), per_day=25)
        with ThreadPoolExecutor(count) as pool:
            return sum(pool.map(lambda _: try_once(quota), range(count)))


def test_st12_50_calls_at_once_never_pass_the_daily_limit(
    store: UsageStore, database: Database[dict[str, Any]]
) -> None:
    quota = make_quota(store, per_day=25)  # 80% of 25 is 20

    with ThreadPoolExecutor(CALLS) as pool:
        passed = sum(pool.map(lambda _: try_once(quota), range(CALLS)))

    assert passed == 20
    counts = database["aiQuota"].find_one({"model": JUDGE, "day": DAY})
    assert (counts["requests"], counts["tokens"]) == (20, 2_000)


def test_st12_holds_across_processes(
    mongo_uri: str, store: UsageStore, database: Database[dict[str, Any]]
) -> None:
    with ProcessPoolExecutor(5, mp_context=multiprocessing.get_context("spawn")) as pool:
        passed = sum(pool.map(worker, [mongo_uri] * 5, [10] * 5))

    assert passed == 20
    assert database["aiQuota"].count_documents({"day": DAY}) == 1


def test_st12_daily_tokens_hold_too(store: UsageStore) -> None:
    quota = make_quota(store, per_day=1_000, tokens_per_day=1_250)  # 1,000 tokens

    with ThreadPoolExecutor(CALLS) as pool:
        passed = sum(pool.map(lambda _: try_once(quota), range(CALLS)))

    assert passed == 10


def test_a_share_stops_before_the_whole(store: UsageStore) -> None:
    caps = DayCaps(requests=10, tokens=None, share_requests=3, share_tokens=None)

    taken = [store.reserve_day(JUDGE, DAY, "run", 1, caps) for _ in range(5)]

    assert taken == [True] * 3 + [False] * 2
    assert store.reserve_day(JUDGE, DAY, "upload", 1, caps)


def test_parallel_callers_are_spaced_evenly(store: UsageStore) -> None:
    with ThreadPoolExecutor(10) as pool:
        slots = list(pool.map(lambda _: store.take_slot(JUDGE, 1_000, 60_000), range(10)))

    waits = sorted(slot.wait_s for slot in slots)
    # Each start is one second after the one before, less the time the callers took to arrive.
    assert waits[0] == 0
    assert 8 < waits[-1] <= 9
    assert len({round(wait) for wait in waits}) >= 9


def test_a_slot_that_is_too_far_away_is_not_taken(store: UsageStore) -> None:
    store.take_slot(JUDGE, 30_000, 0)

    refused = [store.take_slot(JUDGE, 30_000, 1_000) for _ in range(3)]

    assert not any(slot.taken for slot in refused)
    assert all(25 < slot.wait_s <= 30 for slot in refused)


def test_time_can_be_given_back(store: UsageStore) -> None:
    store.take_slot(JUDGE, 30_000, 0)
    store.shift_slot(JUDGE, -29_000)

    assert store.take_slot(JUDGE, 1, 2_000).wait_s <= 1


def test_a_pause_is_seen_by_everyone_and_never_shortened(store: UsageStore) -> None:
    store.pause(JUDGE, 60)
    store.pause(JUDGE, 5)

    assert 55 < store.paused_for(JUDGE) <= 60
    slot = store.take_slot(JUDGE, 1, 1_000)
    assert (slot.taken, slot.wait_s > 55) == (False, True)
    assert store.paused_for("other") == 0


def test_a_busy_model_gives_the_daily_request_back(
    store: UsageStore, database: Database[dict[str, Any]]
) -> None:
    store.pause(JUDGE, 60)

    with pytest.raises(ModelBusy):
        make_quota(store, per_day=25).reserve(Role.JUDGE, "upload", JUDGE, Size(100))

    counts = database["aiQuota"].find_one({"model": JUDGE, "day": DAY})
    assert (counts["requests"], counts["tokens"], counts["shares"]["upload"]) == (
        0,
        0,
        {"requests": 0, "tokens": 0},
    )


def answer(resume_id: str) -> dict[str, Any]:
    return {"value": {"count": 1}, "resumeId": resume_id, "createdAt": datetime.now(UTC)}


def test_the_first_saved_answer_stays_and_goes_with_its_resume(store: UsageStore) -> None:
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda _: store.save_answer("key", answer("r-1")), range(8)))

    assert store.find_answer("key") == {"count": 1}
    assert store.find_answer("other") is None
    assert store.delete_answers("r-1") == 1
    assert store.find_answer("key") is None


def test_indexes_match_the_plan(store: UsageStore, database: Database[dict[str, Any]]) -> None:
    store.ensure_indexes()  # safe to repeat

    quota = database["aiQuota"].index_information()
    assert quota["model_1_day_1"]["unique"] is True
    assert database["verdicts"].index_information()["cacheKey_1"]["unique"] is True
    assert "createdAt_1" in database["aiCalls"].index_information()
