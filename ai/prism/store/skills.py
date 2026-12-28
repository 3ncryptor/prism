"""What officers added to the skill list. The web app writes it, in one record."""

from typing import Any

from pymongo.database import Database

from prism.documents.added_skills import AddedSkills

RECORD_ID = "added"
_FIELDS = {"_id": 0, "version": 1, "skills": 1, "aliases": 1}


def read_added_skills(database: Database[dict[str, Any]]) -> AddedSkills:
    found = database["skills"].find_one({"_id": RECORD_ID}, _FIELDS)
    return AddedSkills.model_validate(found) if found else AddedSkills()
