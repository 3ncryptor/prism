"""What one matching run saves. Spec: buildPlan.md sections 11.6 and 21."""

from collections import Counter
from collections.abc import Sequence
from typing import Any, Literal

from prism.models.base import Record
from prism.models.run import Group, ItemMark, RuleCheck

# WAITING: AI has not read it yet. CODE: this run works without AI.
type ReadState = Literal["WAITING", "READ", "NOT_READ", "CODE"]
type Note = Literal[
    "HIDDEN_TEXT",  # the PDF had text that a person can't see
    "MESSAGE_TO_READER",  # the resume tells its reader how to judge it (D73)
    "MANY_TOOLS",  # a work entry names many of the asked skills in few words
    "DETAILS_LEFT",  # personal details could not be removed, so it was not sent to AI
    "READING_FAILED",
    "DELETED",
]


# How the one reading of a resume by AI ended (section 13.1). REFUSED: it was not sent.
type WorkReadingState = Literal["READ", "FAILED", "REFUSED"]


class ResumeInRun(Record):
    """The version in use when the run started. A later upload doesn't change this run."""

    resume_id: str
    version_id: str
    role: str | None = None
    has_hidden_text: bool = False
    can_send_to_ai: bool = False
    ai_reading: WorkReadingState | None = None  # None: AI has not read it yet
    has_message: bool = False  # it tells its reader how to judge it


class Applicant(Record):
    student_id: str
    cgpa: float | None = None
    branch: str | None = None
    batch: int | None = None
    resumes: tuple[ResumeInRun, ...]


class ResumeResult(Record):
    resume: ResumeInRun
    fit: float
    state: ReadState
    marks: tuple[ItemMark, ...]
    notes: tuple[Note, ...] = ()


class StudentRecord(Record):
    """One document in `runResults`. The fields after `resumes` describe the chosen resume."""

    run_id: str
    job_id: str
    student_id: str
    eligible: Literal["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"]
    rules: tuple[RuleCheck, ...]
    resumes: tuple[ResumeResult, ...] = ()  # empty when a rule shut the student out
    group: Group
    otherwise: Group | None = None
    position: int | None = None  # None until the run is done
    resume_id: str | None = None
    version_id: str | None = None
    fit: float | None = None
    score: float | None = None
    confidence: float | None = None
    marks: tuple[ItemMark, ...] = ()
    notes: tuple[Note, ...] = ()


def count_results(records: Sequence[StudentRecord]) -> dict[str, Any]:
    """What a finished run says about its results."""
    states = Counter(result.state for record in records for result in record.resumes)
    return {
        "groups": dict(Counter(record.group for record in records)),
        "resumesRead": states["READ"],
        "resumesNotRead": states["NOT_READ"] + states["WAITING"],
    }
