"""Saves what a student could fix in a resume. Spec: buildPlan.md section 13.4 (4.15).

It is the last stage of `resume.read`, so reading and matching never wait for it. `resume.review`
does the same when the student asks: for a resume read before reviews existed, or after a failure.
Only then is a failure shown, because only then did somebody ask.
"""

import logging
from datetime import UTC, datetime
from typing import Any

from prism.gateway.errors import AiOff, GatewayError, ModelFailed, SettingMissing, TryLater
from prism.gateway.service import get_gateway
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord
from prism.jobs.read_work import wait_for
from prism.jobs.runner import JobError, Step
from prism.judge.read import ResumeToRead
from prism.judge.resume_review import review_resume
from prism.store.database import get_database
from prism.store.guidance import GuidanceStore
from prism.store.resumes import ResumeGoneError, ResumeStore
from prism.store.run_inputs import read_entries, read_name
from prism.store.skills import read_added_skills

logger = logging.getLogger(__name__)


def review_resume_step(job: JobRecord) -> Step:
    store = ResumeStore(get_database())
    try:
        resume = store.find(job.payload["resumeId"])
        if resume.get("activeVersionId"):
            review_and_save(store, job, resume, resume["activeVersionId"])
    except (AiOff, SettingMissing):
        raise JobError("AI_OFF", "Reviews are switched off right now.", can_retry=False) from None
    except GatewayError as error:
        logger.info("Resume %s: no review: %s", job.payload["resumeId"], type(error).__name__)
        raise JobError("AI_FAILED", "The review did not work this time.", can_retry=False) from None
    except ResumeGoneError:
        pass
    return Step.finish()


def review_after_reading(
    store: ResumeStore, job: JobRecord, resume: dict[str, Any], version_id: str
) -> None:
    try:
        review_and_save(store, job, resume, version_id)
    except GatewayError as error:
        logger.info("Resume %s: no review: %s", resume["_id"], type(error).__name__)


def review_and_save(
    store: ResumeStore, job: JobRecord, resume: dict[str, Any], version_id: str
) -> None:
    """One request for each version of a resume. The rest of GatewayError is for the caller."""
    database = get_database()
    version = database["resumeVersions"].find_one(
        {"_id": version_id}, {"canSendToAi": 1, "review": 1}
    )
    entries = read_entries(database, [version_id], read_added_skills(database)).get(version_id)
    name = read_name(database, resume["studentId"])
    if not (version and entries and name) or version.get("review"):
        return
    if not version["canSendToAi"]:
        store.save_review(job, resume["_id"], version_id, {"state": "PRIVATE_DETAILS"})
        return
    to_read = ResumeToRead(resume["_id"], name, entries, can_send_to_ai=True)
    prompt = GuidanceStore(database).prompt("resume_review")
    try:
        review = review_resume(get_gateway(), to_read, resume["role"], prompt)
    except TryLater as error:
        raise wait_for(error) from None
    except ModelFailed:
        if job.attempts < MAX_ATTEMPTS:
            raise JobError("AI_FAILED", "The AI model did not answer") from None
        raise
    saved = {
        "state": "READY",
        "prompt": prompt.name,
        "at": datetime.now(UTC),
        "messageToReader": review.message_to_reader,
        "points": [
            {**point.model_dump(), "entry": _key(point.entry, version_id)}
            for point in review.points
        ],
        "strengths": [
            {**strength.model_dump(), "entry": _key(strength.entry, version_id)}
            for strength in review.strengths
        ],
    }
    store.save_review(job, resume["_id"], version_id, saved)


def _key(entry_id: str, version_id: str) -> str:
    """The entry's own key, which the web app knows it by."""
    return entry_id.removeprefix(f"{version_id}:")
