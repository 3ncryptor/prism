import signal
import subprocess
import sys
import time

import pytest
from pymongo.database import Database

from tests.jobs import add_job, read_job
from tests.test_jobs_kill import FOLDER

pytestmark = pytest.mark.integration

START = "import tests.jobs_app; from prism.cli import main; main(['worker'])"


def wait_for(database: Database, key: str, field: str, value: object) -> None:
    deadline = time.monotonic() + 15
    while read_job(database, key)[field] != value:
        assert time.monotonic() < deadline, f"{field} never became {value}"
        time.sleep(0.05)


def test_worker_finishes_jobs_and_saves_its_place_when_stopped(jobs_database: Database) -> None:
    short = add_job(jobs_database, count=2)
    with subprocess.Popen([sys.executable, "-c", START], cwd=FOLDER) as worker:  # noqa: S603
        wait_for(jobs_database, short, "state", "DONE")
        long = add_job(jobs_database, count=1000, pause=0.05)
        wait_for(jobs_database, long, "stage", "counting")
        worker.send_signal(signal.SIGTERM)

        assert worker.wait(timeout=10) == 0

    job = read_job(jobs_database, long)
    assert (job["state"], job["leaseUntil"]) == ("WAITING", None)
    assert job["progress"]["done"] >= 1
