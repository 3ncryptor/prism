"""What the screen about AI instructions shows, and what it sends. Spec: buildPlan.md, 4.20."""

from datetime import datetime
from typing import Literal

from pydantic import Field

from prism.models.base import Record

MAX_GUIDANCE = 400

# The tasks that take the team's guidance. The others give marks or skills, which must stay
# comparable between students and between runs.
type GuidedTask = Literal["resume_review", "assist", "jd_extract"]


class GuidanceInput(Record):
    task: GuidedTask
    text: str = Field(max_length=MAX_GUIDANCE)  # "" for none


class GuidanceVersion(Record):
    """`by` is None for version 1, which comes with Prism and has no guidance."""

    version: int = Field(ge=1)
    text: str
    by: str | None = None
    at: datetime | None = None


class InstructionPart(Record):
    heading: str  # "" when the text has no headings
    text: str


class AiTask(Record):
    id: str
    parts: tuple[InstructionPart, ...]
    can_guide: bool
    versions: tuple[GuidanceVersion, ...] = ()  # newest first
    # False when the instructions changed after the newest guidance was tried. It is then left
    # out until someone tries it again.
    is_in_use: bool = True


class AiTasks(Record):
    tasks: tuple[AiTask, ...]


class TrialCheck(Record):
    name: str
    passed: bool


class Trial(Record):
    """One made-up sample answered without and with the change, and the checks of the change."""

    sample: str
    now: str
    changed: str
    checks: tuple[TrialCheck, ...]
    passed: bool
