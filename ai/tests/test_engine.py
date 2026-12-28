import numpy as np
import pytest
from hypothesis import given
from hypothesis import strategies as st
from pydantic import ValidationError

from prism.engine.code_marks import code_mark
from prism.engine.confidence import confidence_level
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.engine.fit import fit_scores, item_credit, nearness, z_scores
from prism.engine.groups import Candidate, best_resume, group_student, positions
from prism.engine.score import experience_share, mark_from_chances, score_resume
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, Checklist, ExperienceRule
from prism.models.run import Chances
from tests.build import SETTINGS, entry, item, mark, unchecked

share = st.floats(0, 1)
signal = st.lists(st.floats(-100, 100), min_size=2, max_size=30).map(np.array)


# Marks and score


def test_an_unsure_answer_earns_part_of_the_mark() -> None:
    assert mark_from_chances(Chances(a=0.1, b=0.6, c=0.2, d=0.1), SETTINGS.marks) == pytest.approx(
        0.715
    )


def test_chances_must_add_to_one() -> None:
    with pytest.raises(ValidationError, match="add to 1"):
        Chances(a=0.5, b=0.1)


@given(st.lists(st.tuples(st.sampled_from("abcde"), st.booleans(), st.booleans()), min_size=1))
def test_more_proof_never_lowers_a_score(answers: list[tuple[str, bool, bool]]) -> None:
    items = [
        item(str(n), "MUST" if core or must else "NICE", core=core)
        for n, (_, must, core) in enumerate(answers)
    ]
    marks = {str(n): mark(str(n), **{answer: 1}) for n, (answer, _, _) in enumerate(answers)}
    before = score_resume(items, marks, SETTINGS.score)
    assert before is not None and 0 <= before <= 100
    for item_id, current in marks.items():
        better = marks | {item_id: mark(item_id, a=1)}
        after = score_resume(items, better, SETTINGS.score)
        assert after is not None and after >= before - 1e-9, current


@given(st.integers(1, 12), st.integers(0, 3), st.integers(1, 11))
def test_a_nice_to_have_never_counts_more_than_a_must_have(must: int, core: int, nice: int) -> None:
    items = [item(f"m{n}", core=n < min(core, must - 1)) for n in range(must)]
    items += [item(f"n{n}", "NICE") for n in range(nice)]
    nothing = {i.id: mark(i.id, e=1) for i in items}
    last_must, last_nice = f"m{must - 1}", f"n{nice - 1}"
    with_must = score_resume(items, nothing | {last_must: mark(last_must, a=1)}, SETTINGS.score)
    with_nice = score_resume(items, nothing | {last_nice: mark(last_nice, a=1)}, SETTINGS.score)
    assert with_must > with_nice > 0


def test_items_nobody_checked_are_left_out_of_the_score() -> None:
    items = [item("x"), item("y")]
    assert score_resume(items, {"x": mark("x", a=1), "y": unchecked("y")}, SETTINGS.score) == 100
    assert score_resume(items, {"x": unchecked("x"), "y": unchecked("y")}, SETTINGS.score) is None


def test_experience_moves_the_score_by_ten_points_at_most() -> None:
    marks = {"x": mark("x", a=1)}
    assert score_resume([item("x")], marks, SETTINGS.score, experience=0) == pytest.approx(90)
    assert score_resume([item("x")], marks, SETTINGS.score, experience=1) == pytest.approx(100)


def test_only_related_work_counts_as_experience() -> None:
    entries = [
        entry("shop", "JOB", {}, months=24),
        entry("dev", "JOB", {"python": "USED"}, months=3),
        *(entry(f"p{n}", "PROJECT", {}, has_outcome=True) for n in range(3)),
    ]
    proof = {"dev", "p0", "p1", "p2"}
    # 3 months of related work, and 3 projects that count for 4 months at most.
    assert experience_share(entries, proof, proof, 14, SETTINGS.score) == pytest.approx(0.5)
    assert experience_share(entries, proof, proof, 6, SETTINGS.score) == 1


# Eligibility


def test_a_missing_fact_is_unknown_and_never_a_failure() -> None:
    rules = [CgpaRule(value=7), BatchRule(any_of=(2028,)), BranchRule(any_of=("CSE",))]
    checks = check_rules(rules, StudentFacts(batch=2028, branch=" cse "))
    assert [check.result for check in checks] == ["UNKNOWN", "PASS", "PASS"]
    assert eligibility(checks) == "UNKNOWN"


def test_a_cutoff_includes_its_own_value_and_failure_wins_over_unknown() -> None:
    rules = [CgpaRule(value=7), BatchRule(any_of=(2028,))]
    assert eligibility(check_rules(rules, StudentFacts(cgpa=7.0, batch=2028))) == "ELIGIBLE"
    assert eligibility(check_rules(rules, StudentFacts(cgpa=6.99))) == "NOT_ELIGIBLE"


def test_an_experience_rule_does_not_block_by_default() -> None:
    checks = check_rules([ExperienceRule(value=12)], StudentFacts(experience_months=0))
    assert checks[0].result == "FAIL"
    assert eligibility(checks) == "ELIGIBLE"


@pytest.mark.parametrize(
    ("written", "result"),
    [
        ("Computer Science", "PASS"),
        ("computer science & engineering", "PASS"),
        ("Biotechnology", "PASS"),
        ("Mechanical Engineering", "FAIL"),
        ("Comp. Sc.", "UNKNOWN"),
        (" ", "UNKNOWN"),
        (None, "UNKNOWN"),
    ],
)
def test_a_branch_is_matched_however_it_is_written(written: str | None, result: str) -> None:
    rule = BranchRule(any_of=("CSE", "Electronics and Communication", "biotechnology"))
    assert check_rules([rule], StudentFacts(branch=written))[0].result == result


# Groups, best resume and order


@given(
    st.sampled_from(["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"]),
    st.booleans(),
    st.lists(st.sampled_from("abcde"), min_size=1, max_size=6),
)
def test_every_student_ends_in_a_group(eligible: str, needs_look: bool, answers: list[str]) -> None:
    items = [item(str(n), core=n < 2) for n in range(len(answers))]
    marks = {str(n): mark(str(n), **{answer: 1}) for n, answer in enumerate(answers)}
    score = score_resume(items, marks, SETTINGS.score)
    grouping = group_student(eligible, needs_look, items, marks, score, SETTINGS.groups)
    if eligible == "NOT_ELIGIBLE":
        assert grouping.group == "NOT_ELIGIBLE"
    elif needs_look or eligible == "UNKNOWN":
        assert grouping.group == "NEEDS_LOOK" and grouping.otherwise is not None
    else:
        assert grouping.group in {"STRONG", "GOOD", "PARTIAL", "FEW"}


def test_a_core_item_nobody_checked_blocks_strong_but_is_not_a_miss() -> None:
    items = [item("x", core=True), item("y", core=True)]
    marks = {"x": mark("x", a=1), "y": unchecked("y")}
    assert group_student("ELIGIBLE", False, items, marks, 100, SETTINGS.groups).group == "GOOD"


def test_a_near_tie_goes_to_the_resume_written_for_the_role() -> None:
    sde = Candidate("sde", "GOOD", 70, 2, 0.5, "SDE")
    ai = Candidate("ai", "GOOD", 68.5, 2, 0.1, "AI")
    assert best_resume([sde, ai], {"AI"}, near_tie=2).id == "ai"
    assert best_resume([sde, ai], {"AI"}, near_tie=1).id == "sde"
    assert best_resume([Candidate("x", "NEEDS_LOOK", None, 0, 0)], set(), 2).id == "x"


def test_complete_ties_share_a_position() -> None:
    same = [Candidate(name, "GOOD", 60, 1, 0.2) for name in "ab"]
    assert positions([*same, Candidate("c", "PARTIAL", 90, 3, 9)]) == {"a": 1, "b": 1, "c": 3}


def test_confidence_levels_include_their_limits() -> None:
    levels = [confidence_level(index, SETTINGS.confidence) for index in (75, 74.9, 40, 39.9)]
    assert levels == ["HIGH", "MEDIUM", "MEDIUM", "LOW"]


# Marks from code

PROJECT = entry("p", "PROJECT", {"python": "USED", "rust": "LEARNING"})
RESULT = entry("w", "JOB", {"python": "USED"}, has_outcome=True)
SKILLS = entry("s", "SKILL_LIST", {"python": "LISTED", "docker": "LISTED"})


@pytest.mark.parametrize(
    ("skill", "entries", "expected", "proof"),
    [
        ("python", [SKILLS, PROJECT, RESULT], 1.0, "w"),
        ("python", [SKILLS, PROJECT], 0.8, "p"),
        ("docker", [SKILLS, PROJECT], 0.35, "s"),
        ("rust", [SKILLS, PROJECT], 0, None),
        ("go", [SKILLS], 0, None),
    ],
)
def test_code_mark(skill: str, entries: list, expected: float, proof: str | None) -> None:
    result = code_mark(item("x", "MUST", skill), entries, SETTINGS)
    assert (result.mark, result.proof_item_id) == (expected, proof)


def test_any_one_of_takes_the_best_option_and_all_needed_takes_the_average() -> None:
    either = item("x", "MUST", "go", "python", any_of=True)
    both = item("x", "MUST", "go", "python")
    assert code_mark(either, [PROJECT], SETTINGS).mark == pytest.approx(0.8)
    assert code_mark(both, [PROJECT], SETTINGS).mark == pytest.approx(0.4)


def test_an_equivalent_the_officer_approved_counts_in_full() -> None:
    kubernetes = item("x", "MUST", "kubernetes", accept_equivalents=("openshift",))
    work = [entry("p", "PROJECT", {"openshift": "USED"})]
    assert code_mark(kubernetes, work, SETTINGS).mark == pytest.approx(0.8)


def test_code_does_not_judge_an_item_that_needs_reading() -> None:
    assert code_mark(item("x"), [PROJECT], SETTINGS).basis == "NOT_CHECKED"


# Fit


@given(signal, st.floats(-50, 50))
def test_adding_the_same_number_to_everyone_changes_nothing(
    values: np.ndarray, extra: float
) -> None:
    flat = np.zeros_like(values)
    before = fit_scores(values, flat, flat, SETTINGS.fit)
    after = fit_scores(values + extra, flat, flat, SETTINGS.fit)
    if values.std() > 1e-6:
        assert after == pytest.approx(before, abs=1e-5)


def test_equal_or_missing_signals_give_zero_not_an_error() -> None:
    assert z_scores(np.array([0.1, 0.1, 0.1])).tolist() == [0, 0, 0]
    assert z_scores(np.array([])).tolist() == nearness(np.array([])).tolist() == []
    assert nearness(np.array([0.5, 0.5])).tolist() == [0, 0]


@pytest.mark.parametrize(
    ("skills", "expected"),
    [(["python"], 1.0), (["docker"], 0.6), (["go"], 0.2), ([], 0.4), (["rust"], 1.0)],
)
def test_item_credit(skills: list[str], expected: float) -> None:
    credit = item_credit(item("x", "MUST", *skills), [PROJECT, SKILLS], 0.4, SETTINGS.fit)
    assert credit == pytest.approx(expected)


@given(st.lists(st.sampled_from(["python", "docker", "go"]), min_size=1, unique=True), share)
def test_any_one_of_never_beats_having_every_option(skills: list[str], near: float) -> None:
    either = item("x", "MUST", *skills, any_of=True)
    everything = [entry("all", "PROJECT", dict.fromkeys(skills, "USED"))]
    some = item_credit(either, [PROJECT, SKILLS], near, SETTINGS.fit)
    assert some <= item_credit(either, everything, near, SETTINGS.fit)


# Checklist


def test_a_checklist_refuses_what_the_rules_forbid() -> None:
    with pytest.raises(ValidationError, match="must be a must-have"):
        item("x", "NICE", core=True)
    with pytest.raises(ValidationError, match="needs a skill"):
        item("x", check="NAMED_SKILL")
    with pytest.raises(ValidationError, match="equivalent needs"):
        item("x", "MUST", "a", "b", accept_equivalents=("c",))
    common = {"job_id": "j", "version": 1, "status": "DRAFT", "jd_text": ""}
    with pytest.raises(ValidationError, match="at most 3 core"):
        Checklist(items=tuple(item(str(n), core=True) for n in range(4)), **common)
    with pytest.raises(ValidationError, match="must be different"):
        Checklist(items=(item("x"), item("x")), **common)


def test_records_use_the_web_apps_field_names() -> None:
    saved = item("x", "MUST", "python", any_of=True).model_dump(by_alias=True)
    assert saved["anyOf"] is True and saved["acceptEquivalents"] == ()
