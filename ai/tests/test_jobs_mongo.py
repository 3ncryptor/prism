import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from main import create_app
from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import MAX_ATTEMPTS, JobQueue, JobRecord, LeaseLostError
from prism.jobs.results import save_result
from prism.jobs.runner import JobError, Step, run_jobs
from tests.jobs import TEST_HANDLERS, add_job, read_job, read_results
from tests.signing import SECRET, signed_headers

pytestmark = pytest.mark.integration


def make_queue(database: Database, lease_seconds: float = 60) -> JobQueue:
    return JobQueue(database["jobQueue"], lease_seconds=lease_seconds)


def claim(queue: JobQueue) -> JobRecord:
    job = queue.claim()
    assert job is not None
    return job


def test_job_runs_to_the_end(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=4)

    assert run_jobs(make_queue(jobs_database), TEST_HANDLERS, lambda: False) == 1

    job = read_job(jobs_database, key)
    assert (job["state"], job["leaseUntil"], job["slot"]) == ("DONE", None, None)
    assert job["finishedAt"] is not None
    assert read_results(jobs_database, key) == {0: 0, 1: 1, 2: 4, 3: 9, "total": 14}


def test_many_runners_claiming_one_job_get_it_once(jobs_database: Database) -> None:
    for _ in range(10):
        add_job(jobs_database, count=1)
        with ThreadPoolExecutor(8) as pool:
            claims = list(pool.map(lambda _: make_queue(jobs_database).claim(), range(8)))
        won = [job for job in claims if job]

        assert len(won) == 1
        make_queue(jobs_database).finish(won[0])


def test_at_most_two_jobs_run_at_once(jobs_database: Database) -> None:
    for _ in range(6):
        add_job(jobs_database, count=1)

    with ThreadPoolExecutor(6) as pool:
        claims = list(pool.map(lambda _: make_queue(jobs_database).claim(), range(6)))

    assert len([job for job in claims if job]) == 2
    assert jobs_database["jobQueue"].count_documents({"state": "RUNNING"}) == 2


def test_live_lease_is_respected_and_expired_lease_is_taken_over(jobs_database: Database) -> None:
    add_job(jobs_database, count=1)
    queue = make_queue(jobs_database, lease_seconds=0.5)
    first = claim(queue)

    assert queue.claim() is None
    time.sleep(0.6)
    second = claim(queue)

    assert (second.id, second.claim) == (first.id, first.claim + 1)


def test_renewing_keeps_the_job(jobs_database: Database) -> None:
    add_job(jobs_database, count=1)
    queue = make_queue(jobs_database, lease_seconds=0.6)
    job = claim(queue)

    for _ in range(4):
        time.sleep(0.3)
        queue.renew(job)

    assert queue.claim() is None


def test_slow_step_keeps_its_lease(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=1, pause=1.5)
    queue = make_queue(jobs_database, lease_seconds=0.6)

    with ThreadPoolExecutor(1) as pool:
        running = pool.submit(run_jobs, queue, TEST_HANDLERS, lambda: False)
        time.sleep(1.2)
        assert queue.claim() is None
        assert running.result() == 1

    assert read_job(jobs_database, key)["claim"] == 1


def test_step_that_hangs_loses_its_job(
    jobs_database: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("prism.jobs.lease.STEP_SECONDS", 0.3)
    key = add_job(jobs_database, count=1, pause=1.5)
    queue = make_queue(jobs_database, lease_seconds=0.3)

    with ThreadPoolExecutor(1) as pool:
        hanging = pool.submit(run_jobs, queue, TEST_HANDLERS, lambda: False)
        time.sleep(1)
        owner = claim(make_queue(jobs_database))
        assert hanging.result() == 0

    job = read_job(jobs_database, key)
    assert (job["state"], job["claim"], job["progress"]) == ("RUNNING", owner.claim, {})


def test_zombie_cannot_write_anything(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=1)
    queue = make_queue(jobs_database, lease_seconds=0.2)
    zombie = claim(queue)
    time.sleep(0.3)
    owner = claim(queue)
    results = jobs_database["testResults"]
    save_result(results, {"run": key, "n": 0}, {"value": 1}, owner)
    before = read_job(jobs_database, key)

    writes = [
        lambda: queue.save_step(zombie, "old", {"done": 9}),
        lambda: queue.renew(zombie),
        lambda: queue.release(zombie),
        lambda: queue.finish(zombie),
        lambda: queue.postpone(zombie, 1, "OLD"),
        lambda: queue.retry(zombie, "OLD", "old"),
        lambda: queue.fail(zombie, "OLD", "old"),
        lambda: save_result(results, {"run": key, "n": 0}, {"value": 99}, zombie),
    ]
    for write in writes:
        with pytest.raises(LeaseLostError):
            write()

    assert read_job(jobs_database, key) == before
    assert read_results(jobs_database, key) == {0: 1}


def test_another_job_may_update_an_older_result(jobs_database: Database) -> None:
    results = jobs_database["testResults"]
    first = JobRecord(id="a", key="a", type="t", claim=7)
    second = JobRecord(id="b", key="b", type="t", claim=1)

    save_result(results, {"run": "r", "n": 0}, {"value": 1}, first)
    save_result(results, {"run": "r", "n": 0}, {"value": 2}, second)

    assert read_results(jobs_database, "r") == {0: 2}


def test_progress_is_replaced_and_kept_as_plain_data(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=1)
    queue = make_queue(jobs_database)
    job = queue.save_step(claim(queue), "one", {"old": 1, "nested": {"a": 1}})

    queue.save_step(job, "$stage", {"nested": {"b": "$payload"}})

    saved = read_job(jobs_database, key)
    assert (saved["stage"], saved["progress"]) == ("$stage", {"nested": {"b": "$payload"}})


def test_failing_step_is_tried_three_times_then_shows_why(jobs_database: Database) -> None:
    key = add_job(jobs_database)
    tries = []

    def step(_job: JobRecord) -> Step:
        tries.append(1)
        raise JobError("MODEL_BUSY", "The model is busy")

    for attempt in range(1, MAX_ATTEMPTS + 1):
        run_jobs(make_queue(jobs_database), {"test.count": step}, lambda: False)
        job = read_job(jobs_database, key)
        assert len(tries) == attempt
        assert job["error"] == {"code": "MODEL_BUSY", "message": "The model is busy"}
        assert job["state"] == ("WAITING" if attempt < MAX_ATTEMPTS else "FAILED")
        assert attempt == MAX_ATTEMPTS or job["runAfter"] > job["updatedAt"]
        jobs_database["jobQueue"].update_one({"key": key}, {"$set": {"runAfter": job["createdAt"]}})

    assert run_jobs(make_queue(jobs_database), {"test.count": step}, lambda: False) == 0
    assert len(tries) == MAX_ATTEMPTS


def test_step_that_keeps_stopping_its_runner_fails(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=1)
    queue = make_queue(jobs_database, lease_seconds=0.1)

    for _ in range(MAX_ATTEMPTS):
        claim(queue)
        time.sleep(0.15)

    assert queue.claim() is None
    job = read_job(jobs_database, key)
    assert (job["state"], job["error"]["code"]) == ("FAILED", "STOPPED")


def test_postponed_job_waits_and_says_why(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=1)
    queue = make_queue(jobs_database)

    queue.postpone(claim(queue), 3600, "AI_QUOTA")

    assert queue.claim() is None
    job = read_job(jobs_database, key)
    assert (job["state"], job["waitReason"], job["attempts"]) == ("WAITING", "AI_QUOTA", 0)


def test_time_limit_releases_the_job_and_the_next_runner_continues(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=5)
    checks = iter([False, False, False, False, True, True])

    assert run_jobs(make_queue(jobs_database), TEST_HANDLERS, lambda: next(checks)) == 0
    assert read_job(jobs_database, key)["progress"]["done"] == 3
    assert run_jobs(make_queue(jobs_database), TEST_HANDLERS, lambda: False) == 1

    assert read_results(jobs_database, key) == {0: 0, 1: 1, 2: 4, 3: 9, 4: 16, "total": 30}


def test_route_runs_waiting_jobs(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    monkeypatch.setitem(HANDLERS, "test.count", TEST_HANDLERS["test.count"])
    keys = [add_job(jobs_database, count=2) for _ in range(3)]
    path = "/internal/jobs/run"

    response = TestClient(create_app()).post(path, headers=signed_headers("POST", path))

    assert response.json() == {"finished": 3, "left": 0}
    assert {read_job(jobs_database, key)["state"] for key in keys} == {"DONE"}
