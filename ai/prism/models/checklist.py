"""Items and rules of a checklist. Spec: buildPlan.md section 10."""

from typing import Annotated, Literal

from pydantic import Field, model_validator

from prism.models.base import Record
from prism.models.jd import JdForm, JdSource

MAX_ITEMS = 12
MAX_CORE = 3


class ChecklistItem(Record):
    id: str = Field(min_length=1)
    kind: Literal["MUST", "NICE"]
    core: bool = False
    text: str = Field(min_length=1)
    skills: tuple[str, ...] = ()
    any_of: bool = False
    accept_equivalents: tuple[str, ...] = ()
    jd_quote: str | None = None
    check: Literal["NAMED_SKILL", "NEEDS_READING"]

    @model_validator(mode="after")
    def _is_consistent(self) -> "ChecklistItem":
        if self.core and self.kind != "MUST":
            raise ValueError("a core item must be a must-have")
        if self.check == "NAMED_SKILL" and not self.skills:
            raise ValueError("a named-skill item needs a skill")
        if self.accept_equivalents and not self.any_of and len(self.skills) != 1:
            raise ValueError("an equivalent needs an item with one skill, or an any-one-of item")
        return self


class BatchRule(Record):
    type: Literal["BATCH"] = "BATCH"
    any_of: tuple[int, ...] = Field(min_length=1)
    blocking: bool = True


class CgpaRule(Record):
    type: Literal["MIN_CGPA"] = "MIN_CGPA"
    value: float = Field(ge=0, le=10)
    blocking: bool = True


class BranchRule(Record):
    type: Literal["BRANCH"] = "BRANCH"
    any_of: tuple[str, ...] = Field(min_length=1)
    blocking: bool = True


class ExperienceRule(Record):
    """Never blocks unless the officer switches it on, whatever the JD says."""

    type: Literal["MIN_EXPERIENCE_MONTHS"] = "MIN_EXPERIENCE_MONTHS"
    value: int = Field(gt=0)
    blocking: bool = False


type Rule = Annotated[
    BatchRule | CgpaRule | BranchRule | ExperienceRule, Field(discriminator="type")
]


class Checklist(Record):
    job_id: str
    version: int = Field(ge=1)
    status: Literal["DRAFT", "APPROVED"]
    items: tuple[ChecklistItem, ...] = Field(max_length=MAX_ITEMS)
    rules: tuple[Rule, ...] = ()
    not_checkable: tuple[str, ...] = ()
    unfair: tuple[str, ...] = ()
    has_order: bool | None = False  # None: the check could not run, so nobody has looked
    role_tags: tuple[str, ...] = Field(default=(), max_length=2)
    jd_text: str
    # For the officer's screen only
    source: JdSource = "FORM"
    drafted_by: Literal["AI", "SKILL_LIST", "NOBODY"] = "AI"
    draft_prompt: str | None = None  # the instructions that AI drafted it with
    notes: tuple[str, ...] = ()
    form: JdForm | None = None  # the boxes of the form: job facts, shown and never scored

    @model_validator(mode="after")
    def _is_consistent(self) -> "Checklist":
        if len({item.id for item in self.items}) != len(self.items):
            raise ValueError("item IDs must be different")
        if sum(item.core for item in self.items) > MAX_CORE:
            raise ValueError(f"at most {MAX_CORE} core items")
        return self
