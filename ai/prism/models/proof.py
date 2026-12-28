"""Resume entries used as proof. Spec: buildPlan.md section 21."""

from typing import Literal

from pydantic import Field

from prism.models.base import Record

WORK_TYPES = frozenset({"PROJECT", "JOB", "CLUB"})


class SkillUse(Record):
    name: str
    use: Literal["USED", "LEARNING", "LISTED"]
    quote: str


class ProofItem(Record):
    """One redacted resume entry. Its vector is stored beside it, not in this model."""

    id: str
    item_key: str
    student_id: str
    resume_id: str
    resume_version_id: str
    type: Literal["PROJECT", "JOB", "CLUB", "CERTIFICATE", "ACHIEVEMENT", "SKILL_LIST", "OTHER"]
    title: str
    text: str
    skills: tuple[SkillUse, ...] = ()
    months: int | None = Field(default=None, ge=0)
    has_outcome: bool = False
    is_published: bool = False

    @property
    def is_work(self) -> bool:
        return self.type in WORK_TYPES
