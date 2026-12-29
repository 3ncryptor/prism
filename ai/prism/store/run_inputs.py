"""What a run reads: students, their resumes in use, the checklist and the settings.

A resume with a damaged record is left out and logged, so it can't stop everyone's run. The run
puts its student in Needs a look.
"""

import logging
from collections import defaultdict
from collections.abc import Sequence
from typing import Any

from bson import ObjectId
from pydantic import ValidationError
from pymongo.database import Database

from prism.documents.added_skills import AddedSkills, with_skills_of
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run_record import Applicant, ResumeInRun
from prism.models.settings import Settings
from prism.retrieval.embed import Vectors
from prism.store.resumes import unpack_vectors

type Fields = dict[str, Any]

logger = logging.getLogger(__name__)

_PROOF_FIELDS = {
    field.alias or name: 1 for name, field in ProofItem.model_fields.items() if name != "id"
}
_CHECKLIST_FIELDS = {field.alias or name: 1 for name, field in Checklist.model_fields.items()}


def read_checklist(database: Database[Fields], job_id: str, version: int) -> Checklist | None:
    """Only an approved one: an officer must have seen what students are measured by."""
    found = database["checklists"].find_one(
        {"jobId": job_id, "version": version, "status": "APPROVED"},
        {**_CHECKLIST_FIELDS, "_id": 0},
    )
    return Checklist.model_validate(found) if found else None


def read_settings(database: Database[Fields]) -> Settings:
    found = database["settings"].find_one({"status": "active"})
    return Settings.model_validate(found["values"]) if found else Settings()


def read_applicants_for_run(
    database: Database[Fields], student_id: str | None = None
) -> tuple[list[Applicant], int]:
    """Students who are available and have a resume in use, and how many have none in use.

    Everyone, or only one student.
    """
    resumes = _resumes_in_use(database, {"studentId": student_id} if student_id else {})
    available: Fields = {"role": "STUDENT", "availableForPlacement": {"$ne": False}}
    if student_id:
        available = {**available, "_id": ObjectId(student_id)}
    applicants, without = [], 0
    for user in database["users"].find(available, {"facts": 1}).sort("_id"):
        own = resumes.get(str(user["_id"]))
        if own is None:
            without += 1
            continue
        facts = {name: (user.get("facts") or {}).get(name) for name in ("cgpa", "branch", "batch")}
        values = {name: fact and fact.get("value") for name, fact in facts.items()}
        applicants.append(Applicant(student_id=str(user["_id"]), resumes=tuple(own), **values))
    return applicants, without


def _resumes_in_use(database: Database[Fields], whose: Fields) -> dict[str, list[ResumeInRun]]:
    chosen = {**whose, "isPublished": True, "activeVersionId": {"$ne": None}}
    fields = {"studentId": 1, "role": 1, "activeVersionId": 1, "hasHiddenText": 1}
    found = list(database["resumes"].find(chosen, fields).sort("_id"))
    versions = {"_id": {"$in": [resume["activeVersionId"] for resume in found]}}
    can_send = {
        version["_id"]: version.get("canSendToAi", False)
        for version in database["resumeVersions"].find(versions, {"canSendToAi": 1})
    }
    by_student: dict[str, list[ResumeInRun]] = defaultdict(list)
    for resume in found:
        by_student[resume["studentId"]].append(
            ResumeInRun(
                resume_id=resume["_id"],
                version_id=resume["activeVersionId"],
                role=resume["role"],
                has_hidden_text=bool(resume.get("hasHiddenText")),
                can_send_to_ai=can_send.get(resume["activeVersionId"], False),
            )
        )
    return by_student


def read_entries(
    database: Database[Fields], version_ids: Sequence[str], added: AddedSkills
) -> dict[str, tuple[ProofItem, ...]]:
    """Entries by version, in the order of the resume. A deleted or damaged version is left out.

    `added` belongs to the run. An entry read with another list gets its skills again from its
    text, so every resume of a run is measured by one list, whatever was stored when.
    """
    entries = {}
    for version_id, records in _records(database, version_ids, _PROOF_FIELDS).items():
        try:
            entries[version_id] = tuple(_with_list(record, added) for record in records)
        except ValidationError as error:
            # Names the fields, not their content.
            fields = sorted(
                {str(problem["loc"][0]) for problem in error.errors() if problem["loc"]}
            )
            logger.error("Resume version %s has a damaged entry: %s", version_id, fields)
    return entries


def read_entries_after(database: Database[Fields], after: str, count: int) -> list[ProofItem]:
    """The next entries of all resumes, in the order of their IDs."""
    found = database["proofItems"].find({"_id": {"$gt": after}}, _PROOF_FIELDS)
    return [_to_entry(record) for record in found.sort("_id").limit(count)]


def _with_list(record: Fields, added: AddedSkills) -> ProofItem:
    entry = _to_entry(record)
    is_same = record.get("skillsVersion", 0) == added.version
    return entry if is_same else with_skills_of(entry, added)


def read_match_vectors(
    database: Database[Fields], version_ids: Sequence[str]
) -> dict[str, tuple[Vectors, Vectors]]:
    """Pieces and lines by version. A deleted or damaged version is left out."""
    chosen = {"_id": {"$in": list(version_ids)}}
    found = database["resumeVersions"].find(chosen, {"matchVectors": 1})
    vectors = {}
    for version in found:
        packed = version.get("matchVectors") or {}
        if "pieces" in packed and "lines" in packed:
            pieces, lines = unpack_vectors(packed["pieces"]), unpack_vectors(packed["lines"])
            vectors[version["_id"]] = (pieces, lines)
        else:
            logger.error("Resume version %s has no vectors", version["_id"])
    return vectors


def _records(
    database: Database[Fields], version_ids: Sequence[str], fields: Fields
) -> dict[str, list[Fields]]:
    chosen = {"resumeVersionId": {"$in": list(version_ids)}}
    records: dict[str, list[Fields]] = defaultdict(list)
    for record in database["proofItems"].find(
        chosen, {**fields, "position": 1, "skillsVersion": 1}
    ):
        records[record["resumeVersionId"]].append(record)
    return {
        version_id: sorted(found, key=lambda record: record["position"])
        for version_id, found in records.items()
    }


def _to_entry(record: Fields) -> ProofItem:
    values = {name: record[name] for name in _PROOF_FIELDS if name in record}
    return ProofItem(id=record["_id"], **values)


def read_name(database: Database[Fields], student_id: str) -> str | None:
    user = database["users"].find_one({"_id": ObjectId(student_id)}, {"name": 1})
    return user["name"] if user else None
