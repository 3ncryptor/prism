"""Reads the facts that decide who can apply. Only the web app writes `users`."""

from typing import Any

from bson import ObjectId
from pymongo.database import Database

from prism.engine.eligibility import StudentFacts


def find_placed(database: Database[dict[str, Any]]) -> list[ObjectId]:
    """Students who accepted an offer here, or found a job elsewhere. They are not matched again."""
    accepted = database["shortlists"].distinct("studentId", {"stage": "ACCEPTED"})
    by_hand = database["placements"].distinct("studentId")
    return [ObjectId(student_id) for student_id in {*accepted, *by_hand}]


def read_applicants(database: Database[dict[str, Any]]) -> list[StudentFacts]:
    """Every student with a resume in use, except those who turned placement off or are placed."""
    with_resume = database["resumes"].distinct("studentId", {"isPublished": True})
    students = database["users"].find(
        {
            "_id": {
                "$in": [ObjectId(student_id) for student_id in with_resume],
                "$nin": find_placed(database),
            },
            "role": "STUDENT",
            # Missing counts as available.
            "availableForPlacement": {"$ne": False},
        },
        {"facts": 1},
    )
    return [_to_facts(student.get("facts") or {}) for student in students]


def _to_facts(facts: dict[str, Any]) -> StudentFacts:
    """Prism has no experience on a student's own record, so that stays unknown."""
    values = {name: (facts.get(name) or {}).get("value") for name in ("cgpa", "branch", "batch")}
    return StudentFacts(**values)
