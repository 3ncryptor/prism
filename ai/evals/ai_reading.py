"""Lets AI read a test set as it reads uploads, once per resume, and saves every answer.

Spec: buildPlan.md sections 13.1 and 16.8.
"""

import time
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime

from evals.datasets import Part
from evals.recordings import NotRecordedError
from prism.documents.skills import default_skills
from prism.engine.code_marks import marks_after_reading
from prism.gateway.errors import BadAnswer, ModelBusy, ModelFailed, QuotaReached
from prism.gateway.faults import CAN_RECOVER
from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead
from prism.judge.unnamed_skills import UnnamedSkills, find_unnamed_skills, with_unnamed
from prism.models.checklist import ChecklistItem
from prism.models.run import ItemMark
from prism.models.settings import Settings

WORKERS = 4  # as in jobs/read_work.py
TRIES = 5


@dataclass(frozen=True)
class Task:
    id: str
    part: Part
    name: str  # of the student, to check that it is not in the text


def read_all(gateway: Gateway, tasks: Sequence[Task]) -> dict[str, UnnamedSkills]:
    """Stops with a message when the day's limit is reached. What was read is saved, so the same
    command goes on from there."""
    readable = [task for task in tasks if task.part.entries]
    with ThreadPoolExecutor(WORKERS) as pool:
        try:
            answers = list(pool.map(lambda task: _patiently(gateway, task), readable))
        except QuotaReached as reached:
            pool.shutdown(cancel_futures=True)
            raise SystemExit(f"Today's limit is used. Go on after {reached.retry_at}") from None
    return {task.id: a for task, a in zip(readable, answers, strict=True) if a is not None}


def marks_of(
    task: Task, found: UnnamedSkills, items: Sequence[ChecklistItem], settings: Settings
) -> dict[str, ItemMark]:
    """The marks that a run gives after this reading."""
    return marks_after_reading(items, with_unnamed(task.part.entries, found.by_entry), settings)


def _patiently(gateway: Gateway, task: Task) -> UnnamedSkills | None:
    # Gate G2 found no personal details in these sets, and the gateway checks each text again.
    resume = ResumeToRead(task.id, task.name, task.part.entries, can_send_to_ai=True)
    failures = 0
    while failures < TRIES:
        try:
            return find_unnamed_skills(gateway, resume, default_skills())
        except ModelBusy as busy:  # waiting for a turn is not a failure
            time.sleep(max(0.5, (busy.retry_at - datetime.now(UTC)).total_seconds()))
        except BadAnswer:
            print(f"  {task.id}: no usable answer")
            return None
        except ModelFailed as failed:
            if NotRecordedError.__name__ in failed.reason:
                print(f"  {task.id}: no saved answer")
                return None
            if failed.reason not in CAN_RECOVER:
                raise
            failures += 1
            time.sleep(5)
    raise SystemExit(f"{task.id}: the AI did not answer after {TRIES} tries. Run it again later")
