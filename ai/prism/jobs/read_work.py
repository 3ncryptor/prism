"""AI reads the work in each resume once. Spec: buildPlan.md sections 9 and 13.1, and D112.

resume.read     reads the new resume before it joins the open jobs
run.match       after the results are ready, reads resumes that were missed, a few at a time: from
                before AI was turned on, or read with an older prompt

A run itself never waits for AI. It uses what was saved here.
"""

import logging
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any, Literal

from prism.documents.added_skills import skills_with
from prism.gateway.errors import (
    AiOff,
    BadAnswer,
    GatewayError,
    ModelFailed,
    Refused,
    SettingMissing,
    TryLater,
)
from prism.gateway.service import get_gateway
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord
from prism.jobs.runner import JobError, PostponeJob
from prism.judge.read import ResumeToRead
from prism.judge.unnamed_skills import find_unnamed_skills
from prism.store.database import get_database
from prism.store.readings import find_to_read, next_to_read, save_reading
from prism.store.run_inputs import read_entries, read_name
from prism.store.skills import read_added_skills

AT_ONCE = 4  # requests at the same time. The gateway keeps to the limits per minute and per day
MODEL_DOWN_S = 15 * 60

type Fields = dict[str, Any]
type Batch = Literal["SOME", "NONE_LEFT", "NO_AI"]

logger = logging.getLogger(__name__)


def read_new_resume(job: JobRecord, version_id: str) -> None:
    """Without an answer the resume is still matched by code, and a later run reads it."""
    version = find_to_read(get_database(), version_id)
    if version is None or not is_ai_on():
        return
    try:
        problem = _read(version)
    except SettingMissing as error:
        logger.warning("Working without AI: %s", error)
        return
    if isinstance(problem, TryLater):
        raise wait_for(problem) from None
    if isinstance(problem, ModelFailed) and job.attempts < MAX_ATTEMPTS:
        raise JobError("AI_FAILED", "The AI model did not answer")


def read_missed_resumes() -> tuple[Batch, PostponeJob | None]:
    """The next few, and why to wait before the ones after them."""
    if not is_ai_on():
        return "NO_AI", None
    versions = next_to_read(get_database(), AT_ONCE)
    if not versions:
        return "NONE_LEFT", None
    try:
        with ThreadPoolExecutor(AT_ONCE) as pool:
            problems = list(pool.map(_read, versions))
    except SettingMissing as error:
        logger.warning("Working without AI: %s", error)
        return "NO_AI", None
    if waits := [problem for problem in problems if isinstance(problem, TryLater)]:
        return "SOME", wait_for(max(waits, key=lambda wait: wait.retry_at))
    failed = [v for v, p in zip(versions, problems, strict=True) if isinstance(p, ModelFailed)]
    if len(failed) == len(versions):
        return "SOME", PostponeJob(MODEL_DOWN_S, "AI_DOWN")
    _give_up(failed)  # the model answers, but not about these
    return "SOME", None


def is_ai_on() -> bool:
    try:
        get_gateway().check_on()
    except AiOff:
        return False
    except SettingMissing as error:
        logger.warning("Working without AI: %s", error)  # names the setting, never its value
        return False
    return True


def wait_for(error: TryLater) -> PostponeJob:
    seconds = (error.retry_at - datetime.now(UTC)).total_seconds()
    return PostponeJob(max(1.0, seconds), type(error).__name__)


def _read(version: Fields) -> GatewayError | None:
    """Reads one version and saves the answer, or returns why there is none yet."""
    database, version_id = get_database(), version["_id"]
    added = read_added_skills(database)
    entries = read_entries(database, [version_id], added, with_ai=False).get(version_id, ())
    name = read_name(database, version["studentId"])
    if not entries or name is None:
        save_reading(database, version_id, "FAILED")  # damaged, or deleted a moment ago
        return None
    resume = ResumeToRead(version["resumeId"], name, entries, version["canSendToAi"])
    try:
        unnamed = find_unnamed_skills(get_gateway(), resume, skills_with(added))
    except (TryLater, ModelFailed) as error:
        return error
    except BadAnswer:
        save_reading(database, version_id, "FAILED")
        return None
    except Refused as error:
        logger.warning("Resume version %s was not sent: %s", version_id, error.reason)
        save_reading(database, version_id, "REFUSED")
        return None
    save_reading(
        database,
        version_id,
        "READ",
        entries=entries,
        found=unnamed.by_entry,
        skills_version=added.version,
        has_message=unnamed.has_message,
    )
    return None


def _give_up(versions: Sequence[Fields]) -> None:
    for version in versions:
        save_reading(get_database(), version["_id"], "FAILED")
