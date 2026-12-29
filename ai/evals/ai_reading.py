"""Lets the AI read a test set the way a run does, and saves every answer. Spec: section 16.8."""

import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime

from evals.datasets import Part
from prism.gateway.errors import BadAnswer, ModelBusy, ModelFailed, QuotaReached
from prism.gateway.faults import CAN_RECOVER
from prism.gateway.service import Gateway
from prism.judge.read import Reading, ResumeToRead, read_and_mark
from prism.models.checklist import ChecklistItem
from prism.models.run import ItemMark
from prism.models.settings import Settings

WORKERS = 2  # an answer takes under a second, and the limit allows about 20 a minute
TRIES = 5
SHOW_EVERY = 100


@dataclass(frozen=True)
class Task:
    id: str
    part: Part
    name: str  # of the student, to check that it is not in the text
    items: Sequence[ChecklistItem]


@dataclass(frozen=True)
class Read:
    reading: Reading
    marks: dict[str, ItemMark]


type ReadOne[T] = Callable[[Gateway, Task, Settings], T]


def read_like_a_run(gateway: Gateway, task: Task, settings: Settings) -> Read:
    return Read(*read_and_mark(gateway, to_read(task), task.items, settings))


def to_read(task: Task) -> ResumeToRead:
    # Gate G2 found no personal details in these sets, and the gateway checks each text again.
    return ResumeToRead(task.id, task.name, task.part.entries, can_send_to_ai=True)


def read_all[T](
    gateway: Gateway,
    tasks: Sequence[Task],
    settings: Settings | None = None,
    read: ReadOne[T] = read_like_a_run,
) -> dict[str, T]:
    """Stops with a message when the day's limit is reached. What was read is saved, so the same
    command goes on from there."""
    chosen = settings or Settings()
    found: dict[str, T] = {}
    started = time.monotonic()
    readable = [task for task in tasks if task.part.entries]
    with ThreadPoolExecutor(WORKERS) as pool:
        try:
            answers = pool.map(lambda task: _patiently(gateway, task, chosen, read), readable)
            for number, (task, answer) in enumerate(zip(readable, answers, strict=True), start=1):
                if answer:
                    found[task.id] = answer
                if number % SHOW_EVERY == 0:
                    minutes = (time.monotonic() - started) / 60
                    print(f"  {number} of {len(readable)} read, {minutes:.1f} min", flush=True)
        except QuotaReached as reached:
            pool.shutdown(cancel_futures=True)
            raise SystemExit(f"Today's limit is used. Go on after {reached.retry_at}") from None
    return found


def _patiently[T](gateway: Gateway, task: Task, settings: Settings, read: ReadOne[T]) -> T | None:
    failures = 0
    while failures < TRIES:
        try:
            return read(gateway, task, settings)
        except ModelBusy as busy:  # waiting for a turn is not a failure
            time.sleep(max(0.5, (busy.retry_at - datetime.now(UTC)).total_seconds()))
        except BadAnswer:
            print(f"  {task.id}: no usable answer")
            return None
        except ModelFailed as failed:
            if failed.reason not in CAN_RECOVER:
                raise
            failures += 1
            time.sleep(5)
    raise SystemExit(f"{task.id}: the AI did not answer after {TRIES} tries. Run it again later")
