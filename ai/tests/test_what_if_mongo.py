# ruff: noqa: F811 - pytest passes a fixture by the name it was imported with
"""The what-if endpoints against a real run of the changed checklist. Spec: section 8.5."""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from main import create_app
from prism.models.checklist import BranchRule, CgpaRule, ChecklistItem, Rule
from tests.build import item
from tests.match_run import add_applicant, add_checklist, add_run, results, work
from tests.signing import SECRET, signed_headers
from tests.test_update_matches import db, id_of, reader  # noqa: F401

pytestmark = pytest.mark.integration

ITEMS = (
    item("react", "MUST", "react", core=True),
    item("sql", "MUST", "sql"),
    item("teamwork", "MUST"),
)
RULES = (CgpaRule(value=8), BranchRule(any_of=("CSE",)))
GOOD = {"STRONG", "GOOD"}


@pytest.fixture
def service(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    return TestClient(create_app())


def ask(client: TestClient, path: str, body: Any, role: str = "ADMIN") -> Any:
    sent = json.dumps(body).encode()
    headers = signed_headers("POST", path, sent, actor=("officer-1", role))
    return client.post(path, content=sent, headers=headers)


def run_with(db: Database, items: tuple[ChecklistItem, ...], rules: tuple[Rule, ...]) -> str:
    job_id = add_checklist(db, items, rules)
    db["jobs"].insert_one({"_id": job_id, "title": "Intern", "isOpen": True})
    run_id = add_run(db, job_id)
    assert work(db) == 1
    return run_id


def add_class(db: Database) -> None:
    every = {"react": "USED", "sql": "USED", "teamwork": "USED"}
    people = [
        ("Asha", every, 9, "CSE"),
        ("Bela", {"react": "USED", "teamwork": "USED"}, 9, "CSE"),
        ("Chad", {"sql": "USED"}, 9, "CSE"),
        ("Dev", {"cooking": "USED"}, 9, "CSE"),
        ("Esha", every, 7.6, "CSE"),
        ("Farid", {"react": "USED"}, 7.2, "CSE"),
        ("Gita", every, 9, "ME"),
        ("Hari", every, 7, "ME"),
    ]
    for name, uses, cgpa, branch in people:
        add_applicant(db, name, uses, facts={"cgpa": cgpa, "branch": branch})


def count(db: Database, run_id: str) -> tuple[int, int]:
    groups = [record["group"] for record in results(db, run_id).values()]
    return sum(g != "NOT_ELIGIBLE" for g in groups), sum(g in GOOD for g in groups)


@pytest.mark.usefixtures("reader")
def test_every_change_equals_a_real_run_of_the_changed_checklist(
    db: Database, service: TestClient
) -> None:
    add_class(db)
    run_id = run_with(db, ITEMS, RULES)
    eligible, good = count(db, run_id)
    saved = list(db["runResults"].find())

    answer = ask(service, "/internal/runs/what-if", {"runId": run_id}).json()

    assert list(db["runResults"].find()) == saved
    rules = {(c["rule"], c["value"]): c for c in answer["rules"]}
    assert rules.keys() == {("MIN_CGPA", 7.5), ("MIN_CGPA", 7.0), ("BRANCH", "ME")}
    changed = {
        ("MIN_CGPA", 7.5): (CgpaRule(value=7.5), RULES[1]),
        ("MIN_CGPA", 7.0): (CgpaRule(value=7), RULES[1]),
        ("BRANCH", "ME"): (RULES[0], BranchRule(any_of=("CSE", "ME"))),
    }
    for key, new_rules in changed.items():
        real_eligible, real_good = count(db, run_with(db, ITEMS, new_rules))
        assert rules[key]["eligible"] == real_eligible - eligible, key
        assert rules[key]["goodLow"] <= real_good - good <= rules[key]["goodHigh"], key

    assert [(c["itemId"], c["to"]) for c in answer["items"]] == [
        ("react", "MUST"),
        ("sql", "NICE"),
        ("teamwork", "NICE"),
    ]
    for change in answer["items"]:
        new_items = tuple(
            i.model_copy(update={"kind": change["to"], "core": False})
            if i.id == change["itemId"]
            else i
            for i in ITEMS
        )
        _, real_good = count(db, run_with(db, new_items, RULES))
        assert (change["good"], change["isExact"]) == (real_good - good, True), change


@pytest.mark.usefixtures("reader")
def test_what_would_have_helped_one_student(db: Database, service: TestClient) -> None:
    add_class(db)
    first, second = run_with(db, ITEMS, RULES), run_with(db, ITEMS[:1], ())
    chad = id_of(db, "Chad")
    path = "/internal/students/what-would-help"
    body = {"studentId": chad, "runIds": [first, second, "gone"]}

    openings = ask(service, path, body).json()["openings"]

    assert {"runId": second, "itemId": "react"} in openings
    shut_out = {"studentId": id_of(db, "Hari"), "runIds": [first]}
    assert ask(service, path, shut_out).json() == {"openings": []}
    assert ask(service, path, {"studentId": chad, "runIds": []}).json() == {"openings": []}


def test_only_an_officer_may_ask(db: Database, service: TestClient) -> None:  # noqa: ARG001
    ask_run, ask_help = "/internal/runs/what-if", "/internal/students/what-would-help"
    help_body = {"studentId": "s", "runIds": []}
    assert ask(service, ask_run, {"runId": "x"}, role="STUDENT").status_code == 403
    assert ask(service, ask_help, help_body, role="STUDENT").status_code == 403
    assert ask(service, ask_run, {"runId": "x"}).status_code == 404
    assert ask(service, ask_run, {}).status_code in {400, 422}
