"""The parts of the evaluation that a wrong number could hide in. No model, no Node, no PDFs."""

import numpy as np
import pytest

from evals import experiment_report
from evals.datasets import Dataset, Part
from evals.experiments import TAG_RULES, closeness, resumes_checked
from evals.report import make_report, rank_students
from evals.split_e1 import split_job, split_resume
from evals.v01 import _job, _two_best
from prism.engine.eligibility import StudentFacts
from prism.models.checklist import BatchRule, Checklist
from tests.build import item

JOB = Checklist(
    job_id="j",
    version=1,
    status="APPROVED",
    items=(item("a", "MUST", "python", "sql", any_of=True), item("b", "NICE", "docker")),
    rules=(BatchRule(any_of=(2028,)),),
    role_tags=("AI",),
    jd_text="Build things\nTest things\n\nPython or SQL",
)
ROLES = {"a1": ("a", "AI"), "a2": ("a", "SDE"), "b1": ("b", "DATA"), "c1": ("c", None)}
DATA = Dataset(
    name="E2",
    version="test",
    jobs={"j": JOB.jd_text},
    resumes=dict.fromkeys(ROLES, "text"),
    right={"j": {"a"}},
    checklists={"j": JOB},
    parts={i: Part(student, role, "text", ()) for i, (student, role) in ROLES.items()},
    facts={
        "a": StudentFacts(batch=2028),
        "b": StudentFacts(batch=2028),
        "c": StudentFacts(batch=2027),
    },
)


def test_a_student_counts_with_the_best_resume_and_excluded_ones_are_left_out() -> None:
    assert rank_students(DATA, "j", {"a1": 1, "a2": 5, "b1": 3, "c1": 9}) == ["a", "b"]


def test_a_student_the_system_never_looked_at_comes_last() -> None:
    assert rank_students(DATA, "j", {"b1": -3}) == ["b", "a"]
    assert make_report("S", DATA, {"j": {"b1": -3}}).metrics["MAP"].range.mean == 0.5


@pytest.mark.parametrize(
    ("rule", "checked"),
    [
        ("all resumes (today)", {"a1", "a2", "b1", "c1"}),
        ("exact tag", {"a1"}),
        ("exact tag or general (v0.1)", {"a1", "c1"}),
        ("closest tag", {"a1", "b1", "c1"}),
    ],
)
def test_tag_rules(rule: str, checked: set[str]) -> None:
    assert resumes_checked(DATA, JOB.role_tags, TAG_RULES[rule]) == checked


def test_a_near_role_is_closer_than_a_far_one() -> None:
    assert closeness("AI", ["AI"]) > closeness("DATA", ["AI"]) > closeness("CONSULTING", ["AI"])


def test_v01_gets_one_requirement_for_each_option() -> None:
    profile = _job("j", JOB)["profile"]
    assert [need["canonicalName"] for need in profile["requiredSkills"]] == ["python", "sql"]
    assert [need["importance"] for need in profile["preferredSkills"]] == ["MEDIUM"]
    assert profile["responsibilities"] == ["Build things", "Test things"]


def test_v01_gets_the_two_closest_entries() -> None:
    own = np.array([[0.0, 1.0], [1.0, 0.0], [0.6, 0.8]])
    found = _two_best(np.array([[1.0, 0.0]]), own, ["SKILL", "PROJECT", "EXPERIENCE"])
    assert found == [[1.0, 0.6, "PROJECT"]]


def test_an_e1_job_keeps_requirements_and_drops_the_offer() -> None:
    text = (
        "Analyst\n\nRequired Skills:\n- SQL\n- Clear writing\n\nResponsibilities\n- Make reports\n"
        "\nPreferred Qualifications:\n- A degree\n\nWhat We Offer\n- Free lunch\n"
    )
    items = split_job("j", text).items
    assert [(i.text, i.kind) for i in items] == [
        ("SQL", "MUST"),
        ("Clear writing", "MUST"),
        ("Make reports", "MUST"),
        ("A degree", "NICE"),
    ]
    assert items[0].skills == ("sql",)


@pytest.mark.parametrize(
    "text",
    [
        "WORK EXPERIENCE\n\nAnalyst\nFirm\n\nWrote SQL.\n\nClerk\nShop\n\nFiled.\n\nSKILLS\n\nSQL",
        "---\n\nWork Experience\n\nAnalyst\nFirm\n\nWrote SQL.\n\nClerk\nShop\n\nFiled."
        "\n\n---\n\nSkills\n\nSQL",
    ],
)
def test_an_e1_resume_is_split_in_both_layouts(text: str) -> None:
    kinds = [entry.type for entry in split_resume("r", text)]
    assert set(kinds) == {"JOB", "SKILL_LIST"} and kinds[-1] == "SKILL_LIST"


def test_only_a_range_without_zero_is_bold() -> None:
    real = {"mean": 0.5, "gap": {"mean": 0.1, "low": 0.05, "high": 0.2}}
    noise = {"mean": 0.5, "gap": {"mean": 0.1, "low": -0.05, "high": 0.2}}
    assert "**" in experiment_report._cell(real)
    assert "**" not in experiment_report._cell(noise)
