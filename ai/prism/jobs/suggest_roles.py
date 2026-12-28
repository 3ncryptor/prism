"""The roles a resume suits, asked once after it is ready. Spec: buildPlan.md section 11.7.

They are a help for browsing, so no problem here may stop what comes after.
"""

import logging
from typing import Any

from prism.gateway.errors import GatewayError, ModelFailed, TryLater
from prism.gateway.service import get_gateway
from prism.jobs.match_run import wait_for
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord
from prism.jobs.runner import JobError
from prism.judge.read import ResumeToRead
from prism.judge.roles import suggest_roles
from prism.store.database import get_database
from prism.store.resumes import ResumeStore
from prism.store.run_inputs import read_entries, read_name
from prism.store.skills import read_added_skills

logger = logging.getLogger(__name__)


def suggest_roles_for(
    store: ResumeStore, job: JobRecord, resume: dict[str, Any], version_id: str
) -> None:
    """Saves them beside the student's own choice. Without AI there are none."""
    database = get_database()
    entries = read_entries(database, [version_id], read_added_skills(database)).get(version_id)
    name = read_name(database, resume["studentId"])
    version = database["resumeVersions"].find_one({"_id": version_id}, {"canSendToAi": 1})
    if not (entries and name and version):
        return
    to_read = ResumeToRead(resume["_id"], name, entries, version["canSendToAi"])
    try:
        roles = suggest_roles(get_gateway(), to_read)
    except TryLater as error:
        raise wait_for(error) from None
    except ModelFailed:
        if job.attempts < MAX_ATTEMPTS:
            raise JobError("AI_FAILED", "The AI model did not answer") from None
        return
    except GatewayError as error:
        logger.info("Resume %s: no roles suggested: %s", resume["_id"], type(error).__name__)
        return
    store.save_suggested_roles(job, resume["_id"], roles)
