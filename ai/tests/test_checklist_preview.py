"""Who can apply: the counts beside the rules on screen O3."""

import json
import random
import time
from typing import Any

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from hypothesis import given
from hypothesis import strategies as st
from pymongo.database import Database

from main import create_app
from prism.api.checklists import ChecklistPreview, count_applicants
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ExperienceRule, Rule
from tests.signing import SECRET, signed_headers

PATH = "/internal/checklists/preview"
RULES: tuple[Rule, ...] = (CgpaRule(value=8), BranchRule(any_of=("CSE", "IT")))
CLASS = [
    StudentFacts(cgpa=8.4, branch="Computer Science", batch=2028),
    StudentFacts(cgpa=7.6, branch="CSE", batch=2028),
    StudentFacts(cgpa=7.0, branch="it", batch=2027),
    StudentFacts(cgpa=9.0, branch="Mechanical", batch=2028),
    StudentFacts(cgpa=6.0, branch="ME", batch=2028),
    StudentFacts(cgpa=None, branch="CSE", batch=2028),
    StudentFacts(cgpa=9.0, branch=None),
    StudentFacts(cgpa=None, branch="ME"),
]


def adds(preview: ChecklistPreview, kind: str) -> dict[Any, int]:
    return {choice.value: choice.adds for choice in getattr(preview, kind)}


def test_counts_are_split_by_the_rule_that_stops_a_student() -> None:
    preview = count_applicants(RULES, CLASS)

    assert (preview.students, preview.eligible, preview.unknown, preview.excluded) == (8, 1, 2, 5)
    assert [(rule.rule, rule.only, rule.unknown) for rule in preview.rules] == [
        ("MIN_CGPA", 2, 1),
        ("BRANCH", 2, 1),
    ]
    assert preview.several == 1


def test_says_what_each_change_would_add() -> None:
    preview = count_applicants((*RULES, BatchRule(any_of=(2028,))), CLASS)

    assert adds(preview, "cgpa") == {7.5: 1, 7.0: 1}  # the third student is also from 2027
    assert adds(preview, "branches")["ME"] == 2
    assert adds(preview, "branches")["CSE"] == 0
    assert adds(preview, "batches") == {2027: 0, 2028: 0}


def test_a_rule_that_does_not_block_shuts_nobody_out() -> None:
    preview = count_applicants((CgpaRule(value=9.9, blocking=False),), CLASS)

    assert (preview.eligible, preview.unknown, preview.excluded) == (8, 0, 0)


def test_a_blocking_experience_rule_leaves_everyone_unknown() -> None:
    preview = count_applicants((ExperienceRule(value=6, blocking=True),), CLASS)

    assert (preview.unknown, preview.excluded) == (8, 0)


@pytest.mark.parametrize(
    ("cutoff", "expected"), [(8, [7.5, 7]), (7.25, [7, 6.5]), (0.5, []), (0, []), (1, [0.5])]
)
def test_offers_round_cutoffs_below_the_current_one(cutoff: float, expected: list[float]) -> None:
    assert [c.value for c in count_applicants((CgpaRule(value=cutoff),), []).cgpa] == expected


facts = st.builds(
    StudentFacts,
    cgpa=st.none() | st.floats(5, 10),
    branch=st.sampled_from([None, "CSE", "Mechanical", "Civil", "Comp. Sc."]),
    batch=st.sampled_from([None, 2027, 2028]),
)


@given(st.lists(facts, max_size=30), st.floats(6, 10), st.booleans())
def test_counts_add_up_and_a_change_does_what_it_said(
    students: list[StudentFacts], cutoff: float, blocking: bool
) -> None:
    rules = (CgpaRule(value=cutoff), BranchRule(any_of=("CSE",), blocking=blocking))
    preview = count_applicants(rules, students)

    assert preview.eligible + preview.unknown + preview.excluded == preview.students
    assert sum(rule.only for rule in preview.rules) + preview.several == preview.excluded
    for choice in preview.cgpa:
        after = count_applicants((CgpaRule(value=choice.value), rules[1]), students)
        assert preview.excluded - after.excluded == choice.adds
    wider = BranchRule(any_of=("CSE", "ME"), blocking=blocking)
    after = count_applicants((rules[0], wider), students)
    assert preview.excluded - after.excluded == adds(preview, "branches")["ME"]
    excluded = [s for s in students if eligibility(check_rules(rules, s)) == "NOT_ELIGIBLE"]
    assert len(excluded) == preview.excluded


# The route, on a real MongoDB


def ask(client: TestClient, body: object, role: str = "ADMIN") -> Any:
    sent = json.dumps(body).encode()
    headers = signed_headers("POST", PATH, sent, actor=("officer-1", role))
    return client.post(PATH, content=sent, headers=headers)


def add_student(database: Database, facts: dict[str, Any] | None, **fields: Any) -> str:
    student = ObjectId()
    wrapped = {name: {"value": value, "source": "STUDENT"} for name, value in (facts or {}).items()}
    has_resume = fields.pop("has_resume", True)
    user = {"_id": student, "role": "STUDENT", **fields}
    database["users"].insert_one({**user, **({"facts": wrapped} if facts is not None else {})})
    database["resumes"].insert_many(
        [{"studentId": str(student), "isPublished": has_resume, "role": role} for role in "ab"]
    )
    return str(student)


@pytest.fixture
def service(database: Database, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    return TestClient(create_app())


@pytest.mark.integration
def test_the_route_counts_available_students_with_a_resume(
    database: Database, service: TestClient
) -> None:
    good = {"cgpa": 9, "branch": "Computer Science", "batch": 2028}
    add_student(database, good)
    add_student(database, good, availableForPlacement=True)
    add_student(database, good, availableForPlacement=False)
    add_student(database, good, has_resume=False)
    # Placed by hand, and placed through a job here.
    for name, extra in (("placements", {}), ("shortlists", {"stage": "ACCEPTED"})):
        placed = add_student(database, good)
        database[name].insert_one({"studentId": placed, **extra})
    # The old fields are not the student's facts.
    add_student(database, None, branch="ME", batchYear=2020)

    answer = ask(service, {"rules": [{"type": "BRANCH", "anyOf": ["CSE"], "blocking": True}]})

    assert answer.status_code == 200
    counts = {k: answer.json()[k] for k in ("students", "eligible", "unknown", "excluded")}
    assert counts == {"students": 3, "eligible": 2, "unknown": 1, "excluded": 0}


@pytest.mark.integration
def test_the_route_refuses_students_and_wrong_rules(service: TestClient) -> None:
    cgpa = {"type": "MIN_CGPA", "value": 8}
    assert ask(service, {"rules": []}, role="STUDENT").status_code == 403
    assert ask(service, {"rules": [cgpa, cgpa]}).status_code == 400
    assert ask(service, {"rules": [{"type": "MIN_CGPA", "value": 11}]}).status_code == 400
    assert ask(service, {"rules": [{"type": "AGE", "value": 20}]}).status_code == 400


@pytest.mark.integration
def test_five_hundred_students_are_counted_in_time(database: Database, service: TestClient) -> None:
    pick = random.Random(1)  # noqa: S311
    for _ in range(500):
        branch = pick.choice(["Computer Science", "ECE", "Mechanical", "Civil"])
        add_student(database, {"cgpa": pick.uniform(5, 10), "branch": branch, "batch": 2028})
    rules = [
        {"type": "MIN_CGPA", "value": 8},
        {"type": "BRANCH", "anyOf": ["CSE", "IT"]},
        {"type": "BATCH", "anyOf": [2028]},
    ]
    ask(service, {"rules": rules})  # opens the connection

    start = time.perf_counter()
    answer = ask(service, {"rules": rules})
    took = time.perf_counter() - start

    assert answer.json()["students"] == 500
    assert took < 0.3
    print(f"\n500 students counted in {took * 1000:.0f} ms")
