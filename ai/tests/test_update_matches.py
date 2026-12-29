"""Resumes that come after a run, on a real MongoDB with a pretended AI. Spec: section 11.6."""

from collections.abc import Callable
from typing import Any

import pytest
from pymongo.database import Database

import prism.jobs.match_run as match_run
import prism.jobs.read_work as read_work
import prism.jobs.suggest_roles as suggest_roles
import prism.jobs.update_matches as update_matches
import prism.retrieval.match_vectors as match_vectors
from prism.gateway.errors import AiOff
from prism.models.checklist import CgpaRule
from tests.build import item
from tests.gateway.fakes import make_rig
from tests.jobs import add_job
from tests.match_run import (
    WordReader,
    add_applicant,
    add_checklist,
    add_ready_resume,
    add_run,
    create_run_indexes,
    read_everything,
    results,
    work,
)
from tests.resumes import count_words, fake_embed

pytestmark = pytest.mark.integration

ITEMS = (
    item("react", "MUST", "react", core=True),
    item("django", "MUST", "django", check="NEEDS_READING"),
)
BOTH = {"react": "USED", "manage.py": "USED"}
ONE = {"react": "USED"}
NEITHER = {"cooking": "USED"}


@pytest.fixture
def db(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    embed = match_vectors.embed_job
    for module in (match_run, update_matches):
        monkeypatch.setattr(module, "embed_job", lambda checklist: embed(checklist, fake_embed))
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)
    create_run_indexes(jobs_database)
    return jobs_database


@pytest.fixture
def reader(db: Database, monkeypatch: pytest.MonkeyPatch) -> WordReader:  # noqa: ARG001
    reader = WordReader()
    rig = make_rig(provider=reader)
    for module in (read_work, suggest_roles):
        monkeypatch.setattr(module, "get_gateway", lambda: rig.gateway)
    return reader


@pytest.fixture
def without_ai(db: Database, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: ARG001
    def refuse() -> None:
        raise AiOff

    for module in (read_work, suggest_roles):
        monkeypatch.setattr(module, "get_gateway", refuse)


def finished_run(db: Database, *rules: CgpaRule, is_open: bool = True) -> str:
    """Asha shows both requirements and Chad neither."""
    job_id = add_checklist(db, ITEMS, rules)
    db["jobs"].insert_one({"_id": job_id, "isOpen": is_open})
    add_applicant(db, "Asha", BOTH, facts={"cgpa": 9})
    add_applicant(db, "Chad", NEITHER, facts={"cgpa": 9})
    read_everything()
    run_id = add_run(db, job_id)
    assert work(db) == 1
    return run_id


def update_all(db: Database, run_id: str) -> None:
    read_everything()
    run = db["runs"].find_one({"_id": run_id})
    assert run
    add_job(db, "matches.update", jobId=run["jobId"])
    assert work(db) == 1


def find_run(db: Database, run_id: str) -> dict[str, Any]:
    run = db["runs"].find_one({"_id": run_id})
    assert run
    return run


def id_of(db: Database, name: str) -> str:
    user = db["users"].find_one({"name": name})
    assert user
    return str(user["_id"])


def without(record: dict[str, Any], *names: str) -> dict[str, Any]:
    return {key: value for key, value in record.items() if key not in names}


def test_a_new_resume_joins_the_finished_run(db: Database, reader: WordReader) -> None:
    run_id = finished_run(db)
    before, asked = results(db, run_id), len(reader.asked)
    add_applicant(db, "Bela", ONE)
    read_everything()
    add_job(db, "matches.update", studentId=id_of(db, "Bela"))

    assert work(db) == 1

    after, run = results(db, run_id), find_run(db, run_id)
    assert {name: record["position"] for name, record in after.items()} == {
        "Asha": 1,
        "Bela": 2,
        "Chad": 3,
    }
    assert after["Bela"]["resumes"][0]["state"] == "READ"
    for name in ("Asha", "Chad"):
        assert without(after[name], "position") == without(before[name], "position")
    assert (run["students"], run["resumes"], run["resumesRead"], run["newResults"]) == (3, 3, 3, 0)
    assert sum(run["groups"].values()) == 3

    # Nothing is left to do, so nobody is read again.
    asked_now = len(reader.asked)
    assert asked_now > asked
    update_all(db, run_id)
    assert (len(reader.asked), results(db, run_id)) == (asked_now, after)


@pytest.mark.usefixtures("without_ai")
def test_the_fit_is_the_one_a_new_run_with_everyone_gives(db: Database) -> None:
    for number, uses in enumerate((ONE, NEITHER, BOTH, NEITHER, ONE)):
        add_applicant(db, f"Student {number}", {**uses, f"tool{number}": "USED"})
    run_id = finished_run(db)
    add_applicant(db, "Bela", ONE)
    update_all(db, run_id)
    added = results(db, run_id)["Bela"]

    again = add_run(db, find_run(db, run_id)["jobId"])
    assert work(db) == 1
    fresh = results(db, again)["Bela"]

    assert added["fit"] == pytest.approx(fresh["fit"])
    assert abs(added["fit"]) > 0.01
    assert (added["group"], added["resumes"][0]["state"]) == (fresh["group"], "CODE")


@pytest.mark.usefixtures("reader")
def test_a_replaced_resume_takes_the_place_of_the_old_one(db: Database) -> None:
    run_id = finished_run(db)
    chad = id_of(db, "Chad")
    db["resumes"].update_many({"studentId": chad}, {"$set": {"isPublished": False}})
    newer = add_ready_resume(db, chad, BOTH)

    update_all(db, run_id)

    found = results(db, run_id)["Chad"]
    assert (found["group"], found["resumeId"], len(found["resumes"])) == ("STRONG", newer, 1)
    assert find_run(db, run_id)["students"] == 2


@pytest.mark.usefixtures("reader")
def test_a_published_result_stays_until_the_officer_changes_it(db: Database) -> None:
    run_id = finished_run(db)
    db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": True}})
    published = list(db["runResults"].find())
    chad = id_of(db, "Chad")
    db["resumes"].update_many({"studentId": chad}, {"$set": {"isPublished": False}})
    add_ready_resume(db, chad, BOTH)
    add_applicant(db, "Bela", ONE)

    update_all(db, run_id)
    update_all(db, run_id)

    assert list(db["runResults"].find()) == published
    waiting = {record["studentId"]: record["group"] for record in db["runUpdates"].find()}
    assert waiting.keys() == {chad, id_of(db, "Bela")}
    assert waiting[chad] == "STRONG"
    run = find_run(db, run_id)
    assert (run["newResults"], run["students"]) == (2, 2)

    db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": False}})
    update_all(db, run_id)
    assert results(db, run_id)["Chad"]["group"] == "STRONG"
    assert db["runUpdates"].count_documents({}) == 0
    assert (find_run(db, run_id)["newResults"], find_run(db, run_id)["students"]) == (0, 3)


@pytest.mark.usefixtures("reader")
def test_rules_come_first_and_change_nothing_when_they_still_fail(
    db: Database,
) -> None:
    run_id = finished_run(db, CgpaRule(value=8))
    add_applicant(db, "Bela", BOTH, facts={"cgpa": 5})
    update_all(db, run_id)
    bela = results(db, run_id)["Bela"]
    assert (bela["group"], bela["resumes"], bela["position"]) == ("NOT_ELIGIBLE", [], None)

    db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": True}})
    update_all(db, run_id)
    assert find_run(db, run_id)["newResults"] == 0


@pytest.mark.usefixtures("reader")
def test_closed_jobs_and_unavailable_students_are_left_alone(db: Database) -> None:
    run_id = finished_run(db, is_open=False)
    add_applicant(db, "Bela", BOTH)
    update_all(db, run_id)
    assert "Bela" not in results(db, run_id)

    db["jobs"].update_many({}, {"$set": {"isOpen": True}})
    db["users"].update_one({"name": "Bela"}, {"$set": {"availableForPlacement": False}})
    update_all(db, run_id)
    assert "Bela" not in results(db, run_id)

    db["users"].update_one({"name": "Bela"}, {"$set": {"availableForPlacement": True}})
    db["placements"].insert_one({"studentId": id_of(db, "Bela")})
    update_all(db, run_id)
    assert "Bela" not in results(db, run_id)


def delete_resume(db: Database, run_id: str) -> None:  # noqa: ARG001
    db["resumes"].delete_many({"studentId": id_of(db, "Bela")})


def delete_student(db: Database, run_id: str) -> None:
    delete_resume(db, run_id)
    db["users"].delete_one({"name": "Bela"})


def delete_run(db: Database, run_id: str) -> None:
    db["runs"].delete_one({"_id": run_id})


@pytest.mark.usefixtures("reader")
@pytest.mark.parametrize("delete", [delete_resume, delete_student, delete_run])
def test_nothing_is_saved_for_what_was_deleted_meanwhile(
    db: Database, monkeypatch: pytest.MonkeyPatch, delete: Callable[[Database, str], None]
) -> None:
    run_id = finished_run(db)
    add_applicant(db, "Bela", BOTH)
    bela = id_of(db, "Bela")
    job_id = find_run(db, run_id)["jobId"]
    match = update_matches._match  # noqa: SLF001

    def match_then_delete(*arguments: Any) -> Any:  # noqa: ANN401
        answer = match(*arguments)
        delete(db, run_id)
        return answer

    monkeypatch.setattr(update_matches, "_match", match_then_delete)
    add_job(db, "matches.update", jobId=job_id)

    assert work(db) == 1

    assert db["runResults"].count_documents({"studentId": bela}) == 0
    assert db["runUpdates"].count_documents({}) == 0


@pytest.mark.usefixtures("reader")
def test_publishing_during_the_work_keeps_the_published_result(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_id = finished_run(db)
    add_applicant(db, "Bela", BOTH)
    match = update_matches._match  # noqa: SLF001

    def publish_then_match(*arguments: Any) -> Any:  # noqa: ANN401
        db["runs"].update_one({"_id": run_id}, {"$set": {"isPublished": True}})
        return match(*arguments)

    monkeypatch.setattr(update_matches, "_match", publish_then_match)
    update_all(db, run_id)

    assert "Bela" not in results(db, run_id)
    assert find_run(db, run_id)["newResults"] == 1


@pytest.mark.usefixtures("reader")
def test_a_resume_that_came_during_the_run_is_added_at_its_end(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    job_id = add_checklist(db, ITEMS)
    db["jobs"].insert_one({"_id": job_id, "isOpen": True})
    add_applicant(db, "Asha", BOTH)
    read_everything()
    place = match_run._place  # noqa: SLF001

    def place_while_one_comes(*arguments: Any) -> Any:  # noqa: ANN401
        add_applicant(db, "Bela", ONE)
        return place(*arguments)

    monkeypatch.setattr(match_run, "_place", place_while_one_comes)
    run_id = add_run(db, job_id)

    assert work(db) == 1

    found = results(db, run_id)
    assert {name: record["position"] for name, record in found.items()} == {"Asha": 1, "Bela": 2}
    assert found["Bela"]["resumes"][0]["state"] == "READ"


@pytest.mark.usefixtures("reader")
def test_an_unread_resume_needs_a_look_when_ai_is_gone(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_id = finished_run(db)
    add_applicant(db, "Bela", BOTH)

    def refuse() -> None:
        raise AiOff

    monkeypatch.setattr(read_work, "get_gateway", refuse)
    update_all(db, run_id)

    bela = results(db, run_id)["Bela"]
    assert (bela["group"], bela["resumes"][0]["state"]) == ("NEEDS_LOOK", "WAITING")
