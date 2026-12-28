"""Live warnings about a run. Spec: buildPlan.md section 17.4."""

from collections.abc import Sequence

from prism.engine.reading_watch import reading_stats, reading_warnings
from prism.models.run_record import Note, ResumeInRun, ResumeResult, StudentRecord
from tests.build import mark

USUAL = [{"averageMark": 0.4, "unclearShare": 0.1}] * 3


def students(count: int, notes: Sequence[Note] = (), **chances: float) -> list[StudentRecord]:
    answer = mark("item", **(chances or {"b": 0.5, "e": 0.5}))
    return [
        StudentRecord(
            run_id="run",
            job_id="job",
            student_id=str(number),
            eligible="ELIGIBLE",
            rules=(),
            group="FEW",
            resumes=(
                ResumeResult(
                    resume=ResumeInRun(resume_id=str(number), version_id="v"),
                    fit=0,
                    state="READ",
                    marks=(answer,),
                    notes=tuple(notes),
                ),
            ),
        )
        for number in range(count)
    ]


def test_a_small_run_says_nothing() -> None:
    few = students(5, ["MESSAGE_TO_READER"])
    assert reading_stats(few) is None
    assert reading_warnings(few, USUAL) == []


def test_many_flagged_resumes_are_reported() -> None:
    assert reading_warnings([*students(38), *students(2, ["HIDDEN_TEXT"])], []) == [], (
        "5% is not above 5%"
    )
    assert reading_warnings([*students(37), *students(3, ["HIDDEN_TEXT"])], []) == ["MANY_FLAGGED"]


def test_marks_and_doubts_are_compared_with_earlier_runs() -> None:
    assert reading_warnings(students(20, b=1), USUAL) == ["MARKS_CHANGED"]
    assert reading_warnings(students(20), USUAL) == ["UNCLEAR_CHANGED"]
    assert reading_warnings(students(20), USUAL[:2]) == [], "two runs say little"
