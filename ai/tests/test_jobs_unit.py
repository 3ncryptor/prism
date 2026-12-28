import pytest

from prism.jobs.queue import MAX_ATTEMPTS, JobRecord, retry_delay
from prism.jobs.runner import JobError, PostponeJob, Step, run_jobs


class FakeQueue:
    """Records what the runner decides. The real queue is tested against MongoDB."""

    def __init__(self, *jobs: JobRecord) -> None:
        self.waiting = list(jobs)
        self.calls: list[tuple] = []

    def claim(self) -> JobRecord | None:
        return self.waiting.pop(0) if self.waiting else None

    def save_step(self, job: JobRecord, stage: str, progress: dict) -> JobRecord:
        self.calls.append(("save", stage, progress))
        return job.model_copy(update={"stage": stage, "progress": progress})

    def finish(self, job: JobRecord) -> None:
        self.calls.append(("finish", job.key))

    def release(self, job: JobRecord) -> None:
        self.calls.append(("release", job.key))

    def postpone(self, job: JobRecord, seconds: float, reason: str) -> None:
        self.calls.append(("postpone", seconds, reason))

    def retry(self, job: JobRecord, code: str, message: str) -> None:
        self.calls.append(("retry", code, message))

    def fail(self, job: JobRecord, code: str, message: str) -> None:
        self.calls.append(("fail", code, message))

    def renew(self, job: JobRecord, seconds: float | None = None) -> None: ...

    lease_seconds = 60.0


def make_job(job_type: str = "work") -> JobRecord:
    return JobRecord(id="1", key="k1", type=job_type, claim=1, attempts=1)


def never() -> bool:
    return False


def test_retry_waits_longer_each_time_with_some_chance() -> None:
    shortest = [retry_delay(attempt, 0.0) for attempt in range(1, MAX_ATTEMPTS)]
    longest = [retry_delay(attempt, 1.0) for attempt in range(1, MAX_ATTEMPTS)]

    assert shortest == sorted(shortest) and shortest[0] > 0
    assert all(low < high for low, high in zip(shortest, longest, strict=True))
    assert all(a < b for a, b in zip(longest, shortest[1:], strict=False))


def test_steps_run_in_order_from_saved_progress() -> None:
    queue = FakeQueue(make_job())

    def step(job: JobRecord) -> Step:
        done = job.progress.get("done", 0)
        return Step.finish() if done == 2 else Step.next("work", {"done": done + 1})

    assert run_jobs(queue, {"work": step}, never) == 1
    assert queue.calls == [
        ("save", "work", {"done": 1}),
        ("save", "work", {"done": 2}),
        ("finish", "k1"),
    ]


def test_no_step_starts_after_the_time_is_up() -> None:
    queue = FakeQueue(make_job(), make_job())
    checks = iter([False, False, True, True])

    finished = run_jobs(queue, {"work": lambda _: Step.next("work", {})}, lambda: next(checks))

    assert finished == 0
    assert queue.calls == [("save", "work", {}), ("release", "k1")]
    assert len(queue.waiting) == 1


@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (JobError("MODEL_BUSY", "Busy"), ("retry", "MODEL_BUSY", "Busy")),
        (JobError("BAD_PDF", "Not a PDF", can_retry=False), ("fail", "BAD_PDF", "Not a PDF")),
        (PostponeJob(90, "AI_QUOTA"), ("postpone", 90, "AI_QUOTA")),
        (
            ValueError("private resume text"),
            ("retry", "UNEXPECTED", "Something went wrong while doing this work"),
        ),
    ],
)
def test_each_error_has_its_outcome(
    error: Exception, expected: tuple, caplog: pytest.LogCaptureFixture
) -> None:
    queue = FakeQueue(make_job())

    def step(_job: JobRecord) -> Step:
        raise error

    assert run_jobs(queue, {"work": step}, never) == 0
    assert queue.calls == [expected]
    assert "private resume text" not in caplog.text


def test_unknown_type_fails_at_once() -> None:
    queue = FakeQueue(make_job("nobody.knows"))

    run_jobs(queue, {}, never)

    assert queue.calls[0][:2] == ("fail", "UNKNOWN_JOB_TYPE")
