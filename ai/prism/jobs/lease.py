import logging
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager

from pymongo.errors import PyMongoError

from prism.jobs.queue import JobQueue, JobRecord, LeaseLostError

STEP_SECONDS = 60
RENEWALS_PER_LEASE = 3

logger = logging.getLogger(__name__)


@contextmanager
def keep_lease(queue: JobQueue, job: JobRecord) -> Iterator[None]:
    """Renews the lease in the background while one step runs.

    A step may take 60 seconds. After that renewing stops, so a step that hangs loses the job.
    """
    done = threading.Event()
    worker = threading.Thread(target=_renew_until, args=(queue, job, done), daemon=True)
    worker.start()
    try:
        yield
    finally:
        done.set()
        worker.join()


def _renew_until(queue: JobQueue, job: JobRecord, done: threading.Event) -> None:
    stop_at = time.monotonic() + STEP_SECONDS
    while not done.wait(queue.lease_seconds / RENEWALS_PER_LEASE):
        if time.monotonic() >= stop_at:
            logger.warning("Job %s: a step passed its time limit", job.id)
            return
        try:
            queue.renew(job)
        except LeaseLostError:
            return  # the runner finds out when it saves
        except PyMongoError as error:
            logger.warning("Job %s: lease not renewed: %s", job.id, type(error).__name__)
