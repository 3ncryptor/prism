"""What the assistant sends to the web app. Spec: buildPlan.md sections 14, 21 and 22.

Students and proof appear in text under short names, S1 and p1. Only the server knows whose they
are: the web app gets the real IDs beside the text, and the AI model never sees them.
"""

from datetime import datetime
from typing import Literal

from pydantic import Field

from prism.models.base import Record

MAX_QUESTION = 500

# TABLE: the answer did not pass its checks, or the assistant ran out of steps or time.
# STOPPED is the same, with nothing to show.
type Outcome = Literal["ANSWERED", "NO_PROOF", "TABLE", "STOPPED"]
type ToolName = Literal["searchProof", "getResult", "compareStudents", "previewChange"]


class Table(Record):
    """What a tool found, ready to show. Cells may hold S1 and [p1], like the answer."""

    columns: tuple[str, ...]
    rows: tuple[tuple[str, ...], ...]


class ChecklistChange(Record):
    """One edit that `previewChange` tried. The officer can make it on the checklist screen."""

    item_id: str
    to: Literal["MUST", "CORE", "NICE", "REMOVE"]


class AskRequest(Record):
    """The officer comes from the signed call, and the run is the job's latest finished one."""

    job_id: str = Field(min_length=1, max_length=64)
    thread_id: str | None = Field(default=None, min_length=1, max_length=64)
    message: str = Field(min_length=1, max_length=MAX_QUESTION)


class StudentRef(Record):
    label: str  # "S1"
    student_id: str


class ProofRef(Record):
    label: str  # "p1", written [p1] in the text
    proof_item_id: str
    student_id: str
    resume_id: str


class AssistantTurn(Record):
    """One question and its answer. The web app saves it in `assistantThreads` as it is.

    It explains its own short names, so turns can be saved in any order and a deleted student or
    resume can be found in them. S1 may be someone else in the next turn.
    """

    run_id: str
    question: str  # with S1 in place of a name
    answer: str
    outcome: Outcome
    students: tuple[StudentRef, ...] = ()
    proof: tuple[ProofRef, ...] = ()
    steps: tuple[ToolName, ...] = ()
    table: Table | None = None
    changes: tuple[ChecklistChange, ...] = ()  # what previewChange tried, to offer as an edit
    students_searched: int | None = None
    prompt: str = ""  # the instructions it was answered with
    asked_at: datetime


class StepEvent(Record):
    type: Literal["step"] = "step"
    tool: ToolName


class AnswerEvent(Record):
    type: Literal["answer"] = "answer"
    turn: AssistantTurn


class ErrorEvent(Record):
    type: Literal["error"] = "error"
    code: Literal["QUOTA_REACHED", "BUSY", "UNAVAILABLE", "INTERNAL"]
    message: str
    retry_at: datetime | None = None
