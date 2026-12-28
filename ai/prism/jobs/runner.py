"""Runs waiting jobs, one saved step at a time (buildPlan.md section 5.3).

A job type is one function, listed in handlers.py. It gets the job, does one step of at most
60 seconds and returns `Step.next(stage, progress)` or `Step.finish()`. The runner saves the
progress and calls it again. After a crash the last step runs again, so a step must read its
position from `job.progress` and write with `save_result`.
"""

import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, Self

from prism.api.errors import describe_error
from prism.jobs.lease import keep_lease
from prism.jobs.queue import JobQueue, JobRecord, LeaseLostError

SLICE_SECONDS = 240

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Step:
    is_done: bool
    stage: str = ""
    progress: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def next(cls, stage: str, progress: dict[str, Any]) -> Self:
        """More to do. `progress` replaces the saved one, so keep it small and complete."""
        return cls(is_done=False, stage=stage, progress=progress)

    @classmethod
    def finish(cls) -> Self:
        return cls(is_done=True)


type StepFunction = Callable[[JobRecord], Step]


class JobError(Exception):
    """A failure to show. Keep private text out of the message: people see it."""

    def __init__(self, code: str, message: str, can_retry: bool = True) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.can_retry = can_retry


class PostponeJob(Exception):  # noqa: N818 - not an error
    """Put the job back until later, for example when the daily quota is used up."""

    def __init__(self, seconds: float, reason: str) -> None:
        super().__init__(reason)
        self.seconds = seconds
        self.reason = reason


def run_jobs(
    queue: JobQueue, handlers: Mapping[str, StepFunction], should_stop: Callable[[], bool]
) -> int:
    """Runs jobs until none is ready or `should_stop()`. Returns how many finished."""
    finished = 0
    while not should_stop():
        job = queue.claim()
        if job is None:
            break
        try:
            finished += _run_job(queue, job, handlers, should_stop)
        except LeaseLostError:
            logger.warning("Job %s: another runner has it now", job.id)
    return finished


def _run_job(
    queue: JobQueue,
    job: JobRecord,
    handlers: Mapping[str, StepFunction],
    should_stop: Callable[[], bool],
) -> bool:
    run_step = handlers.get(job.type)
    if run_step is None:
        logger.error("Job %s: no handler for type %s", job.id, job.type)
        queue.fail(job, "UNKNOWN_JOB_TYPE", "This kind of work is not known")
        return False
    while not should_stop():
        step = _try_step(queue, job, run_step)
        if step is None:
            return False
        if step.is_done:
            queue.finish(job)
            return True
        job = queue.save_step(job, step.stage, step.progress)
    queue.release(job)
    return False


def _try_step(queue: JobQueue, job: JobRecord, run_step: StepFunction) -> Step | None:
    """The step's result, or None when the job was put back or failed."""
    try:
        with keep_lease(queue, job):
            return run_step(job)
    except LeaseLostError:
        raise
    except PostponeJob as pause:
        queue.postpone(job, pause.seconds, pause.reason)
    except JobError as error:
        logger.warning("Job %s: %s", job.id, error.code)
        put_back = queue.retry if error.can_retry else queue.fail
        put_back(job, error.code, error.message)
    except Exception as error:  # any bug in a step must end as a visible failure
        logger.error("Job %s failed: %s", job.id, describe_error(error))
        queue.retry(job, "UNEXPECTED", "Something went wrong while doing this work")
    return None
