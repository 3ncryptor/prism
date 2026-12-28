"""Notices when a run's AI answers look unlike those of earlier runs, or many resumes are flagged.

A warning is something for a person to look at. It changes no mark. The numbers are starting
values. Spec: buildPlan.md section 17.4.
"""

from collections.abc import Mapping, Sequence
from statistics import mean
from typing import Any, Literal

from prism.models.run_record import StudentRecord

type Warning = Literal["MANY_FLAGGED", "MARKS_CHANGED", "UNCLEAR_CHANGED"]

FLAGGED_SHARE = 0.05
MARK_JUMP = 0.2
UNCLEAR_JUMP = 0.2
ENOUGH_RESUMES = 20  # in a small run one resume would already be a large share
ENOUGH_RUNS = 3
FLAGS = {"HIDDEN_TEXT", "MESSAGE_TO_READER"}


def reading_stats(students: Sequence[StudentRecord]) -> dict[str, float] | None:
    """None when too few resumes were read to say anything."""
    read = [r for student in students for r in student.resumes if r.state == "READ"]
    if len(read) < ENOUGH_RESUMES:
        return None
    marks = [mark for resume in read for mark in resume.marks]
    return {
        "averageMark": round(mean(mark.mark for mark in marks), 4),
        "unclearShare": round(mean(not mark.clear for mark in marks), 4),
        "flaggedShare": round(mean(bool(FLAGS & set(r.notes)) for r in read), 4),
    }


def reading_warnings(
    students: Sequence[StudentRecord], earlier: Sequence[Mapping[str, Any]]
) -> list[Warning]:
    now = reading_stats(students)
    if now is None:
        return []
    found: list[Warning] = []
    if now["flaggedShare"] > FLAGGED_SHARE:
        found.append("MANY_FLAGGED")
    if len(earlier) < ENOUGH_RUNS:
        return found
    if abs(now["averageMark"] - mean(run["averageMark"] for run in earlier)) > MARK_JUMP:
        found.append("MARKS_CHANGED")
    if now["unclearShare"] - mean(run["unclearShare"] for run in earlier) > UNCLEAR_JUMP:
        found.append("UNCLEAR_CHANGED")
    return found
