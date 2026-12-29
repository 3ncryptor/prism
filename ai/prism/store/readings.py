"""What AI found in each resume, read once after its upload. Spec: buildPlan.md section 13.1.

`resumeVersions.aiReading` says that a version was read and by which prompt, so nothing is paid for
twice. The skills go into the entries, where every page and every run already looks for skills.
"""

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

from pymongo import UpdateOne
from pymongo.client_session import ClientSession
from pymongo.database import Database

from prism.judge.unnamed_skills import PROMPT, with_found
from prism.models.proof import ProofItem, SkillUse
from prism.models.run_record import WorkReadingState

type Fields = dict[str, Any]


def next_to_read(database: Database[Fields], count: int) -> list[Fields]:
    """Versions in use that AI may read and has not read with the prompt of today."""
    in_use = {"isPublished": True, "activeVersionId": {"$ne": None}}
    ids = database["resumes"].distinct("activeVersionId", in_use)
    return list(
        database["resumeVersions"]
        .find(
            {"_id": {"$in": ids}, "canSendToAi": True, "aiReading.prompt": {"$ne": PROMPT}},
            {"resumeId": 1, "studentId": 1, "canSendToAi": 1},
        )
        .sort("_id")
        .limit(count)
    )


def find_to_read(database: Database[Fields], version_id: str) -> Fields | None:
    """The same for one version. None when there is nothing to do."""
    unread = {"_id": version_id, "canSendToAi": True, "aiReading.prompt": {"$ne": PROMPT}}
    fields = {"resumeId": 1, "studentId": 1, "canSendToAi": 1}
    return database["resumeVersions"].find_one(unread, fields)


def save_reading(
    database: Database[Fields],
    version_id: str,
    state: WorkReadingState,
    *,
    entries: Sequence[ProofItem] = (),
    found: Mapping[str, Sequence[SkillUse]] | None = None,
    skills_version: int = 0,
    has_message: bool = False,
) -> None:
    """Safe to repeat. Saves nothing for a version that was deleted meanwhile.

    `entries` have the skills that code found with the list of `skills_version`.
    """
    reading = {
        "state": state,
        "prompt": PROMPT,
        "hasMessage": has_message,
        "readAt": datetime.now(UTC),
    }
    writes = [
        UpdateOne(
            {"_id": entry.id},
            {
                "$set": {
                    "skills": _plain(with_found(entry, found.get(entry.id, ())).skills),
                    "aiSkills": _plain(found.get(entry.id, ())),
                    "skillsVersion": skills_version,
                }
            },
        )
        for entry in entries
        if found is not None
    ]

    def write(session: ClientSession) -> None:
        version = database["resumeVersions"].update_one(
            {"_id": version_id}, {"$set": {"aiReading": reading}}, session=session
        )
        if version.matched_count and writes:
            database["proofItems"].bulk_write(writes, ordered=False, session=session)

    with database.client.start_session() as session:
        session.with_transaction(write)


def _plain(uses: Sequence[SkillUse]) -> list[Fields]:
    return [use.model_dump() for use in uses]
