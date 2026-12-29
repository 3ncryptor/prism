"""Spec: buildPlan.md section 8.5, O10 and O11."""

from collections.abc import Mapping

import pytest

from prism.engine.rule_changes import rule_options
from prism.engine.what_if import (
    count_rule_change,
    items_that_help,
    newcomers,
)
from prism.models.checklist import (
    BatchRule,
    BranchRule,
    CgpaRule,
    Checklist,
    ChecklistItem,
    ExperienceRule,
)
from prism.models.run import Group, ItemMark
from prism.models.run_record import Applicant, ResumeInRun, ResumeResult, StudentRecord
from tests.build import SETTINGS, entry, item, mark

CGPA = CgpaRule(value=8)
NAMED, READ = item("react", "MUST", "react", core=True), item("teamwork", "MUST")


def checklist(*rules: object, items: tuple[ChecklistItem, ...] = (NAMED,)) -> Checklist:
    return Checklist(
        job_id="j", version=1, status="APPROVED", items=items, rules=rules, jd_text="react"
    )


def applicant(name: str, cgpa: float | None, branch: str = "CSE", **resumes: bool) -> Applicant:
    own = tuple(
        ResumeInRun(resume_id=v, version_id=v, can_send_to_ai=ok) for v, ok in resumes.items()
    )
    return Applicant(student_id=name, cgpa=cgpa, branch=branch, batch=2028, resumes=own)


def test_only_a_rule_that_blocks_has_softer_versions() -> None:
    rules = (CGPA, BatchRule(any_of=(2028,)), ExperienceRule(value=6), BranchRule(any_of=("CSE",)))
    options = [(o.rule, o.value) for o in rule_options(rules, {2027, 2028})]
    assert options[:3] == [("MIN_CGPA", 7.5), ("MIN_CGPA", 7.0), ("BATCH", 2027)]
    assert ("BRANCH", "ME") in options
    assert rule_options((CgpaRule(value=8, blocking=False),), set()) == []


def test_a_softer_rule_lets_in_only_whom_it_alone_shut_out() -> None:
    rules = (CGPA, BranchRule(any_of=("CSE",)))
    out = [
        applicant("near", 7.6),
        applicant("far", 5),
        applicant("both", 7.6, "ME"),
        applicant("mech", 9, "ME"),
        applicant("since", 8.5),  # typed a better CGPA after the run
    ]
    found = {
        (o.rule, o.value): [a.student_id for a in let_in] for o, let_in in newcomers(rules, out, ())
    }
    assert found == {
        ("MIN_CGPA", 7.5): ["near"],
        ("MIN_CGPA", 7.0): ["near"],
        ("BRANCH", "ME"): ["mech"],
    }


@pytest.mark.parametrize(
    ("uses_ai", "resumes", "expected"),
    [
        (True, {"uses": True}, (1, 1)),
        (True, {"empty": True}, (0, 0)),
        (True, {"uses": False}, (0, 0)),  # AI may not read it, so a person has to look
        (False, {"uses": False}, (1, 1)),
        (False, {"uses": True, "empty": True}, (0, 1)),  # fit decides which one counts
    ],
)
def test_good_matches_among_newcomers(
    uses_ai: bool, resumes: Mapping[str, bool], expected: tuple[int, int]
) -> None:
    entries = {"uses": (entry("p", "PROJECT", {"react": "USED"}),)}
    [(option, let_in), *_] = newcomers((CGPA,), [applicant("a", 7.6, **resumes)], ())
    change = count_rule_change(option, let_in, checklist(CGPA), entries, SETTINGS, uses_ai=uses_ai)
    assert (change.eligible, change.good_low, change.good_high) == (1, *expected)


def test_what_only_ai_can_check_widens_the_range() -> None:
    needs_reading = checklist(CGPA, items=(NAMED, READ))
    [(option, let_in), *_] = newcomers((CGPA,), [applicant("a", 7.6, empty=True)], ())
    entries = {"empty": (entry("p", "SKILL_LIST", {"react": "LISTED"}),)}
    change = count_rule_change(option, let_in, needs_reading, entries, SETTINGS, uses_ai=True)
    assert change.good_low == 0 <= change.good_high


def record(group: Group, *marks: ItemMark) -> StudentRecord:
    resume = ResumeInRun(resume_id="r", version_id="v", can_send_to_ai=True)
    result = ResumeResult(resume=resume, fit=0, state="READ", marks=marks)
    return StudentRecord(
        run_id="run",
        job_id="j",
        student_id="s",
        eligible="ELIGIBLE",
        rules=(),
        resumes=(result,),
        group=group,
        resume_id="r",
        version_id="v",
        marks=marks,
    )


def test_one_more_proof_that_makes_a_good_match_is_named() -> None:
    items = (NAMED, item("sql", "MUST", "sql"), item("docker", "NICE", "docker"))
    low = record("PARTIAL", mark("react", d=1), mark("sql", c=1), mark("docker", e=1))
    found = items_that_help(checklist(items=items), low, {}, SETTINGS)
    assert [i.id for i in found] == ["react"]


def test_nothing_helps_a_good_match_or_someone_far_away() -> None:
    items = tuple(item(name, "MUST", name) for name in ("a", "b", "c", "d", "e", "f"))
    none = [mark(i.id, e=1) for i in items]
    assert items_that_help(checklist(items=items), record("FEW", *none), {}, SETTINGS) == []
    good = record("GOOD", mark("react", b=1))
    assert items_that_help(checklist(), good, {}, SETTINGS) == []
