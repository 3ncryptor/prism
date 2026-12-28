"""A real runner process is killed at random points. The results must not change."""

import os
import random
import subprocess
import sys
import time
from pathlib import Path

import pytest
from pymongo.database import Database

from prism.jobs.queue import JobQueue
from prism.jobs.runner import run_jobs
from tests.jobs import (
    TEST_HANDLERS,
    TEST_LEASE_SECONDS,
    add_job,
    read_job,
    read_results,
)

pytestmark = pytest.mark.integration

KILLS = 20
STEPS = 25
PAUSE = 0.01
FOLDER = Path(__file__).parents[1]


def start_runner() -> subprocess.Popen[str]:
    process = subprocess.Popen(  # noqa: S603
        [sys.executable, "-m", "tests.jobs"],
        cwd=FOLDER,
        env=os.environ,
        stdout=subprocess.PIPE,
        text=True,
    )
    assert process.stdout is not None
    assert process.stdout.readline() == "ready\n"
    return process


def kill_after(seconds: float) -> None:
    with start_runner() as process:
        time.sleep(seconds)
        process.kill()


def test_twenty_random_kills_give_the_same_results(jobs_database: Database) -> None:
    expected_key = add_job(jobs_database, count=STEPS, pause=PAUSE)
    queue = JobQueue(jobs_database["jobQueue"], lease_seconds=TEST_LEASE_SECONDS)
    began = time.monotonic()
    run_jobs(queue, TEST_HANDLERS, lambda: False)
    full_run = time.monotonic() - began
    expected = read_results(jobs_database, expected_key)
    assert len(expected) == STEPS + 1

    stopped_at = []
    for _ in range(KILLS):
        key = add_job(jobs_database, count=STEPS, pause=PAUSE)
        while True:
            kill_after(random.uniform(0.01, full_run * 0.9))  # noqa: S311
            job = read_job(jobs_database, key)
            if job["state"] == "RUNNING":
                break  # killed in the middle of the job, as intended
            assert job["state"] in ("WAITING", "DONE")
            if job["state"] == "DONE":
                key = add_job(jobs_database, count=STEPS, pause=PAUSE)
        stopped_at.append(job["progress"].get("done", 0))
        time.sleep(TEST_LEASE_SECONDS + 0.1)

        assert run_jobs(queue, TEST_HANDLERS, lambda: False) == 1
        job = read_job(jobs_database, key)
        assert (job["state"], job["claim"]) == ("DONE", 2)
        assert read_results(jobs_database, key) == expected

    print(f"killed after step: {sorted(stopped_at)} of {STEPS}")
    assert len(set(stopped_at)) > 5, "the kills were not spread out"


def test_one_job_survives_many_kills(jobs_database: Database) -> None:
    key = add_job(jobs_database, count=STEPS, pause=PAUSE)
    queue = JobQueue(jobs_database["jobQueue"], lease_seconds=TEST_LEASE_SECONDS)

    for _ in range(5):
        kill_after(0.1)
        time.sleep(TEST_LEASE_SECONDS + 0.1)
    run_jobs(queue, TEST_HANDLERS, lambda: False)

    job = read_job(jobs_database, key)
    assert (job["state"], len(read_results(jobs_database, key))) == ("DONE", STEPS + 1)
