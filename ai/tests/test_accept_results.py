# ruff: noqa: F811 - pytest passes a fixture by the name it was imported with
"""POST /internal/runs/accept on a real MongoDB with a pretended AI. Spec: section 11.6."""

import json
from datetime import UTC
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from main import create_app
from tests.match_run import add_applicant, add_ready_resume, add_run, results, work
from tests.signing import SECRET, signed_headers
from tests.test_update_matches import (  # noqa: F401
    BOTH,
    NEITHER,
    ONE,
    db,
    find_run,
    finished_run,
    id_of,
    reader,
    update_all,
)

pytestmark = pytest.mark.integration
PATH = "/internal/runs/accept"


@pytest.fixture
def service(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    return TestClient(create_app())


@pytest.fixture
def run_id(db: Database, reader: Any) -> str:  # noqa: ARG001
    """Published with Asha and Chad. Bela is new and Chad has a better resume, and both wait."""
    run_id = finished_run(db)
    db["jobs"].update_one({}, {"$set": {"title": "Intern"}})
    db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": True}})
    chad = id_of(db, "Chad")
    db["resumes"].update_many({"studentId": chad}, {"$set": {"isPublished": False}})
    add_ready_resume(db, chad, BOTH)
    add_applicant(db, "Bela", ONE)
    update_all(db, run_id)
    assert find_run(db, run_id)["newResults"] == 2
    return run_id


def seen(db: Database, *names: str) -> list[dict[str, str]]:
    ids = {id_of(db, name) for name in names}
    return [
        {"studentId": r["studentId"], "updatedAt": r["updatedAt"].replace(tzinfo=UTC).isoformat()}
        for r in db["runUpdates"].find({"studentId": {"$in": list(ids)}})
    ]


def accept(client: TestClient, run_id: str, wanted: Any, role: str = "ADMIN") -> Any:
    sent = json.dumps({"runId": run_id, "results": wanted}).encode()
    return client.post(
        PATH, content=sent, headers=signed_headers("POST", PATH, sent, actor=("officer-1", role))
    )


def test_only_the_accepted_student_joins_and_places_are_made_again(
    db: Database,
    service: TestClient,
    run_id: str,
) -> None:
    before = results(db, run_id)

    answer = accept(service, run_id, seen(db, "Bela"))

    assert answer.json() == {"accepted": 1, "left": 1}
    after, run = results(db, run_id), find_run(db, run_id)
    assert {n: r["position"] for n, r in after.items()} == {"Asha": 1, "Bela": 2, "Chad": 3}
    assert after["Chad"]["resumeId"] == before["Chad"]["resumeId"]
    assert (run["students"], run["resumes"], run["newResults"]) == (3, 3, 1)
    assert sum(run["groups"].values()) == 3
    assert run["isPublished"] is True


def test_accepting_everything_gives_what_a_new_run_gives(
    db: Database,
    service: TestClient,
    run_id: str,
) -> None:
    assert accept(service, run_id, seen(db, "Bela", "Chad")).json() == {"accepted": 2, "left": 0}
    accepted, run = results(db, run_id), find_run(db, run_id)
    assert db["runUpdates"].count_documents({}) == 0

    again = add_run(db, run["jobId"])
    assert work(db) == 1
    fresh = results(db, again)

    for field in ("group", "score", "resumeId"):
        assert {n: r[field] for n, r in accepted.items()} == {n: r[field] for n, r in fresh.items()}
    assert run["groups"] == find_run(db, again)["groups"]
    # Asha and Chad have the same score. Fit decides, and it depends on who else was in the run.
    assert accepted["Bela"]["position"] == fresh["Bela"]["position"] == 3


def test_nothing_changes_when_one_result_is_not_the_one_that_was_seen(
    db: Database,
    service: TestClient,
    run_id: str,
) -> None:
    published, both = results(db, run_id), seen(db, "Bela", "Chad")
    older = [{**both[0], "updatedAt": "2020-01-01T00:00:00Z"}, both[1]]
    unknown = [both[0], {**both[1], "studentId": id_of(db, "Asha")}]

    for wrong in (older, unknown):
        assert accept(service, run_id, wrong).status_code == 409
    assert accept(service, run_id, [both[0], both[0]]).status_code == 400
    assert accept(service, run_id, []).status_code == 400
    assert accept(service, "nothing", both).status_code == 404
    assert accept(service, run_id, both, role="STUDENT").status_code == 403

    assert results(db, run_id) == published
    assert find_run(db, run_id)["newResults"] == 2
