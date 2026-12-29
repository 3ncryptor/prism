# ruff: noqa: F811 - pytest passes a fixture by the name it was imported with
"""Tuning one job against a real run with the same numbers. Spec: buildPlan.md section 11.10."""

import time
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

from prism.jobs.queue import JobRecord
from prism.store.runs import RunBusyError, RunStore
from tests.match_run import add_run, results, work
from tests.test_update_matches import db, id_of, reader  # noqa: F401
from tests.test_what_if_mongo import GOOD, ITEMS, RULES, add_class, ask, run_with, service  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("reader")]

USUAL = {"good": 55, "strong": 75, "goodCoreMisses": 1, "listed": 0.35, "nice": 0.2}
WIDE = {"good": 35, "strong": 62, "goodCoreMisses": 2, "listed": 0.6, "nice": 0.3}
PREVIEW, USE = "/internal/runs/tune-preview", "/internal/runs/tune"
SAVED = ("group", "otherwise", "position", "score", "confidence", "marks", "resumeId")


def shown(db: Database, run_id: str) -> dict[str, Any]:
    return {n: {k: r[k] for k in SAVED} for n, r in results(db, run_id).items()}


def test_the_preview_the_saved_result_and_a_new_run_agree(
    db: Database, service: TestClient
) -> None:
    add_class(db)
    first = run_with(db, ITEMS, RULES)
    job_id = db["runs"].find_one({"_id": first})["jobId"]
    # The pretend AI reads the resumes at the end of the first run, so only later runs compare.
    run_id = add_run(db, job_id)
    assert work(db) == 1
    before = shown(db, run_id)

    now = ask(service, PREVIEW, {"runId": run_id}).json()
    assert (now["tuning"], now["usual"], now["comesIn"], now["leaves"]) == (USUAL, USUAL, [], [])

    preview = ask(service, PREVIEW, {"runId": run_id, "tuning": WIDE}).json()
    assert shown(db, run_id) == before  # nothing is saved
    in_steps = sum(count for step in preview["scores"] for count in step.values())
    assert (len(preview["scores"]), in_steps) == (20, 4)  # the four whom the rules let in

    used = ask(service, USE, {"runId": run_id, "tuning": WIDE})
    assert used.json()["groups"] == preview["groups"]
    after = shown(db, run_id)
    came_in = {n for n in after if after[n]["group"] in GOOD and before[n]["group"] not in GOOD}
    assert came_in
    assert set(preview["comesIn"]) == {id_of(db, name) for name in came_in}
    assert db["runs"].find_one({"_id": run_id})["groups"] == preview["groups"]

    # A new run of the job starts from its own numbers and gives the same result.
    second = add_run(db, job_id)
    assert work(db) == 1
    assert shown(db, second) == after

    # The usual numbers give back exactly the first result, and the job forgets the others.
    assert ask(service, USE, {"runId": run_id, "tuning": USUAL}).status_code == 200
    assert shown(db, run_id) == before
    assert "tuning" not in db["jobs"].find_one({"_id": job_id})


def test_past_cases_are_judged_by_their_own_run(db: Database, service: TestClient) -> None:
    add_class(db)
    run_id = run_with(db, ITEMS, RULES)
    found = results(db, run_id).values()
    low = [r["studentId"] for r in found if r["group"] in {"PARTIAL", "FEW"}]
    good = next(r["studentId"] for r in found if r["group"] in GOOD)
    cases = [{"runId": run_id, "studentId": s} for s in [*low, good, "gone"]]

    answer = ask(service, PREVIEW, {"runId": run_id, "tuning": WIDE, "cases": cases}).json()

    assert answer["cases"] == len(low)  # not the one who was good already
    assert answer["found"] == len(set(answer["comesIn"]) & set(low))


def test_a_late_result_made_with_the_old_numbers_is_not_added(
    db: Database, service: TestClient
) -> None:
    add_class(db)
    run_id = run_with(db, ITEMS, RULES)
    store = RunStore(db)
    old = store.find(run_id)
    assert old
    record = store.students(run_id)[0]
    assert ask(service, USE, {"runId": run_id, "tuning": WIDE}).status_code == 200
    after = shown(db, run_id)

    job = JobRecord(id="late", key="late", type="matches.update", claim=1)
    with pytest.raises(RunBusyError):
        store.save_later_student(job, record, [], lambda _: {}, old["settings"])
    assert shown(db, run_id) == after


def test_a_published_or_busy_run_is_refused(db: Database, service: TestClient) -> None:
    add_class(db)
    run_id = run_with(db, ITEMS, RULES)
    before = shown(db, run_id)
    body = {"runId": run_id, "tuning": WIDE}

    db["runUpdates"].insert_one({"runId": run_id, "studentId": "s"})
    assert ask(service, USE, body).json()["error"]["code"] == "CHANGED"
    db["runUpdates"].delete_many({})
    db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": True}})
    assert ask(service, USE, body).json()["error"]["code"] == "PUBLISHED"

    assert shown(db, run_id) == before
    assert db["runs"].find_one({"_id": run_id})["settings"]["groups"]["good"] == 55
    assert ask(service, USE, body, role="STUDENT").status_code == 403
    assert ask(service, USE, {"runId": "gone", "tuning": WIDE}).status_code == 404


@pytest.mark.parametrize(
    "wrong", [{"good": 20}, {"good": 70, "strong": 65}, {"listed": 0.9}, {"goodCoreMisses": 5}]
)
def test_numbers_out_of_range_are_refused(
    db: Database,  # noqa: ARG001
    service: TestClient,
    wrong: dict[str, float],
) -> None:
    body = {"runId": "x", "tuning": {**WIDE, **wrong}}
    assert ask(service, USE, body).status_code in {400, 422}


def test_five_hundred_students_take_less_than_a_second(db: Database, service: TestClient) -> None:
    add_class(db)
    run_id = run_with(db, ITEMS, RULES)
    model = db["runResults"].find_one({"runId": run_id, "group": "STRONG"}, {"_id": 0})
    db["runResults"].insert_many([{**model, "studentId": f"copy-{n}"} for n in range(500)])

    started = time.perf_counter()
    answer = ask(service, PREVIEW, {"runId": run_id, "tuning": WIDE})

    assert sum(answer.json()["groups"].values()) == 508
    assert time.perf_counter() - started < 1
    assert ask(service, USE, {"runId": run_id, "tuning": WIDE}).status_code == 200
