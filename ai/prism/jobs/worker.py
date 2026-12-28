import logging
import signal
import threading

from pymongo.errors import PyMongoError

from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import JobQueue
from prism.jobs.runner import run_jobs
from prism.store.database import get_database

IDLE_SECONDS = 3

logger = logging.getLogger(__name__)


def run_worker(stop: threading.Event | None = None) -> None:
    """Runs jobs with no time limit until Ctrl+C, which saves the current step first."""
    stop = stop or threading.Event()
    for name in (signal.SIGINT, signal.SIGTERM):
        signal.signal(name, lambda *_: stop.set())
    queue = JobQueue(get_database()["jobQueue"])
    logger.info("Waiting for jobs. Press Ctrl+C to stop")
    while not stop.is_set():
        try:
            finished = run_jobs(queue, HANDLERS, stop.is_set)
        except PyMongoError as error:
            logger.error("Database problem, trying again: %s", type(error).__name__)
            finished = 0
        if finished:
            logger.info("Finished %d jobs", finished)
        stop.wait(IDLE_SECONDS)
