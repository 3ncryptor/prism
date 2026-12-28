"""What is read from a job description, before the checklist. Spec: buildPlan.md section 10.0."""

from typing import Literal

from pydantic import BaseModel

from prism.models.base import Record

# FORM: read by code. TEXT and SCAN: another layout, sorted into the same fields by AI.
type JdSource = Literal["FORM", "TEXT", "SCAN"]


class JdForm(Record):
    """The boxes of the college form. An empty box, or one with filler such as "NA", is ""."""

    company_name: str = ""
    website: str = ""
    designation: str = ""
    opportunity_type: str = ""
    openings: str = ""
    graduation_year: str = ""
    joining_location: str = ""
    mode_of_work: str = ""
    joining_month: str = ""
    duration: str = ""
    stipend: str = ""
    ppo: str = ""
    eligibility: str = ""
    role_overview: str = ""
    looking_for: str = ""
    good_to_have: str = ""
    interviews: str = ""
    selection_process: str = ""
    additional_information: str = ""

    @property
    def matching_text(self) -> str:
        """The only boxes that take part in matching."""
        parts = (self.role_overview, self.looking_for, self.good_to_have)
        return "\n\n".join(part for part in parts if part)


class DraftItem(BaseModel):
    """One requirement as the model writes it. The code in jd_draft.py checks it."""

    text: str
    kind: Literal["must", "nice"]
    core: bool
    any_of: bool
    skills: list[str]
    check: Literal["NAMED_SKILL", "NEEDS_READING"]
    quote: str


class JdDraft(BaseModel):
    """The answer to `jd_extract.v1`."""

    items: list[DraftItem]
    not_checkable: list[str]
    unfair: list[str]


class SortedJd(BaseModel):
    """The answer to `jd_sort.v1`: a JD that isn't on the form, copied into the form's boxes."""

    company_name: str
    designation: str
    graduation_year: str
    eligibility: str
    role_overview: str
    looking_for: str
    good_to_have: str
    other: str


class JdReading(Record):
    """A JD ready for the draft. Kept in the job's progress between steps."""

    source: JdSource
    form: JdForm
    text: str = ""  # everything outside the form, for the check for orders. "" for a form
    has_hidden_text: bool = False
    notes: tuple[str, ...] = ()
