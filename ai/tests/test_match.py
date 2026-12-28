"""One whole run without AI: rules, fit, marks, one resume per student, and the order."""

import numpy as np
import pytest

from prism.engine.eligibility import StudentFacts
from prism.engine.match import (
    Job,
    Placed,
    Resume,
    Student,
    StudentResult,
    match_without_ai,
    place_by_fit,
    rank_students,
)
from prism.models.checklist import BatchRule, CgpaRule, Checklist, ExperienceRule
from prism.models.proof import ProofItem
from tests.build import SETTINGS, entry, item, mark, unchecked

ITEMS = (
    item("python", "MUST", "python", core=True),
    item("docker", "MUST", "docker"),
    item("teamwork"),  # needs reading
)
UP, SIDE = [1.0, 0.0], [0.0, 1.0]
USED = {"python": "USED", "docker": "USED"}


def make_job(*rules: object, role_tags: tuple[str, ...] = ()) -> Job:
    checklist = Checklist(
        job_id="j",
        version=1,
        status="APPROVED",
        items=ITEMS,
        rules=rules,
        role_tags=role_tags,
        jd_text="python docker teamwork",
    )
    return Job(checklist, np.array([UP]), np.array([UP] * len(ITEMS)))


def make_resume(id: str, uses: dict[str, str], vector: list[float] = UP, **more: object) -> Resume:
    entries: tuple[ProofItem, ...] = (entry(f"{id}-e", "PROJECT", uses),)
    return Resume(id, " ".join(uses), entries, np.array([vector]), np.array([vector]), **more)


def make_student(id: str, *resumes: Resume, **facts: object) -> Student:
    return Student(id, StudentFacts(**facts), resumes)


def run(job: Job, *students: Student) -> dict[str, StudentResult]:
    return {result.student_id: result for result in match_without_ai(job, students, SETTINGS)}


BEST = make_student("best", make_resume("r1", USED), batch=2028)
SOME = make_student("some", make_resume("r2", {"python": "USED"}, SIDE), batch=2028)
NONE = make_student("none", make_resume("r3", {"cooking": "USED"}, SIDE), batch=2028)


def test_the_closest_student_comes_first() -> None:
    results = match_without_ai(make_job(), [NONE, BEST, SOME], SETTINGS)
    assert [r.student_id for r in results] == ["best", "some", "none"]
    assert [r.position for r in results] == [1, 2, 3]


def test_the_order_of_the_input_changes_nothing() -> None:
    first = match_without_ai(make_job(), [NONE, BEST, SOME], SETTINGS)
    assert first == match_without_ai(make_job(), [SOME, NONE, BEST], SETTINGS)


def test_an_excluded_student_stays_in_the_result_and_does_not_change_the_others() -> None:
    old = make_student("old", make_resume("r4", USED), batch=2026)
    with_old = run(make_job(BatchRule(any_of=(2028,))), BEST, SOME, NONE, old)
    assert with_old["old"].group == "NOT_ELIGIBLE"
    assert with_old["old"].position is None and with_old["old"].score is None
    without = run(make_job(BatchRule(any_of=(2028,))), BEST, SOME, NONE)
    assert {i: r for i, r in with_old.items() if i != "old"} == without


def test_an_unknown_fact_is_scored_but_needs_a_look() -> None:
    result = run(make_job(CgpaRule(value=7)), BEST, SOME)["best"]
    assert (result.group, result.position) == ("NEEDS_LOOK", 1)
    assert result.score is not None and result.otherwise is not None


def test_hidden_text_needs_a_look() -> None:
    odd = make_student("odd", make_resume("r5", USED, has_hidden_text=True))
    assert run(make_job(), odd, SOME)["odd"].group == "NEEDS_LOOK"


def test_a_student_counts_once_with_the_closest_resume() -> None:
    weak, strong = make_resume("weak", {"cooking": "USED"}, SIDE), make_resume("strong", USED)
    results = run(make_job(), make_student("two", weak, strong), SOME)
    assert len(results) == 2
    assert results["two"].resume_id == "strong"


def test_what_code_cannot_check_is_left_out_and_lowers_confidence() -> None:
    result = run(make_job(), BEST, SOME)["best"]
    assert result.marks is not None and result.marks["teamwork"].basis == "NOT_CHECKED"
    assert result.score == pytest.approx(80)  # both skills used, without a result
    assert result.confidence == pytest.approx(75)  # 3 of the 4 parts of must-have weight


def test_asked_experience_counts_only_when_it_proves_a_requirement() -> None:
    job = make_job(ExperienceRule(value=6))
    entries = (entry("a", "JOB", {"python": "USED"}, months=6),)
    unrelated = (*BEST.resumes[0].entries, entry("b", "JOB", {"cooking": "USED"}, months=6))
    rows = np.array([UP])
    results = run(
        job,
        make_student("related", Resume("r6", "python", entries, rows, rows)),
        make_student("unrelated", Resume("r7", "python docker", unrelated, rows, rows)),
    )
    # python 0.8 with double weight, docker 0: 53.3. Then 90% of it, and 10 for the months.
    assert results["related"].score == pytest.approx(0.9 * 160 / 3 + 10)
    assert results["unrelated"].score == pytest.approx(0.9 * 80)


def test_marks_from_ai_decide_the_order_when_they_are_given() -> None:
    """How Phase 5 will use it: fit first, then other marks, ordered by score."""
    job = make_job()
    placed = place_by_fit(job, [BEST, SOME], SETTINGS)
    marks = {
        "r1": {i.id: mark(i.id, e=1) for i in ITEMS},
        "r2": {i.id: mark(i.id, a=1) for i in ITEMS},
    }
    results = rank_students(job.checklist, placed, marks, SETTINGS, order="SCORE")
    assert [r.student_id for r in results] == ["some", "best"]
    assert results[0].group == "STRONG"


def test_near_ties_in_score_go_to_the_resume_for_this_role() -> None:
    job = make_job(role_tags=("AI",))
    two = make_student(
        "two", make_resume("sde", USED, role="SDE"), make_resume("ai", USED, role="AI")
    )
    marks = {id: {i.id: mark(i.id, b=1) for i in ITEMS} for id in ("sde", "ai")}
    placed: tuple[Placed, ...] = place_by_fit(job, [two], SETTINGS)
    results = rank_students(job.checklist, placed, marks, SETTINGS, order="SCORE")
    assert results[0].resume_id == "ai"


def test_a_resume_that_was_not_read_needs_a_look() -> None:
    placed = place_by_fit(make_job(), [BEST], SETTINGS)
    marks = {"r1": {i.id: unchecked(i.id) for i in ITEMS}}
    results = rank_students(make_job().checklist, placed, marks, SETTINGS, order="SCORE")
    assert (results[0].group, results[0].score) == ("NEEDS_LOOK", None)


def test_nobody_and_everybody_excluded_are_not_errors() -> None:
    assert match_without_ai(make_job(), [], SETTINGS) == ()
    old = make_student("old", make_resume("r4", USED), batch=2026)
    assert run(make_job(BatchRule(any_of=(2028,))), old)["old"].group == "NOT_ELIGIBLE"
