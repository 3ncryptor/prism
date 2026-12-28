import time

from fastapi import APIRouter
from pydantic import BaseModel

from prism.api.security import SignedRoute
from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import JobQueue
from prism.jobs.runner import SLICE_SECONDS, run_jobs
from prism.store.database import get_database

router = APIRouter(route_class=SignedRoute)


class JobsRun(BaseModel):
    finished: int
    left: int


@router.post("/internal/jobs/run")
def run_waiting_jobs() -> JobsRun:
    """Works for up to 240 seconds. No step starts after that, and a step takes at most 60."""
    stop_at = time.monotonic() + SLICE_SECONDS
    queue = JobQueue(get_database()["jobQueue"])
    finished = run_jobs(queue, HANDLERS, lambda: time.monotonic() >= stop_at)
    return JobsRun(finished=finished, left=queue.count_left())
