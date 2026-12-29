"""A whole matching run on a real MongoDB, with a pretended AI. Spec: buildPlan.md section 11.6."""

from collections.abc import Callable
from typing import Any

import pytest
from pymongo.database import Database

import prism.jobs.match_run as match_run
import prism.jobs.read_work as read_work
import prism.retrieval.match_vectors as match_vectors
from prism.gateway.errors import AiOff, SettingMissing
from prism.models.checklist import CgpaRule
from tests.build import item
from tests.gateway.fakes import HttpError, Rig, make_rig
from tests.match_run import (
    MESSAGE,
    WordReader,
    add_applicant,
    add_checklist,
    add_ready_resume,
    add_run,
    create_run_indexes,
    read_everything,
    results,
    wake,
    work,
)
from tests.resumes import count_words, fake_embed

pytestmark = pytest.mark.integration

# Django is asked for, and the work shows it without its name. Only AI finds that.
ITEMS = (
    item("react", "MUST", "react", core=True),
    item("django", "MUST", "django", check="NEEDS_READING"),
)
USED = {"react": "USED", "manage.py": "USED"}


@pytest.fixture
def db(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    embed = match_vectors.embed_job
    monkeypatch.setattr(match_run, "embed_job", lambda checklist: embed(checklist, fake_embed))
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)
    create_run_indexes(jobs_database)
    return jobs_database


@pytest.fixture
def reader() -> WordReader:
    return WordReader()


@pytest.fixture
def rig(db: Database, reader: WordReader, monkeypatch: pytest.MonkeyPatch) -> Rig:  # noqa: ARG001
    rig = make_rig(provider=reader)
    monkeypatch.setattr(read_work, "get_gateway", lambda: rig.gateway)
    return rig


def raises(error: Exception) -> Callable[[], None]:
    def fail() -> None:
        raise error

    return fail


def find_run(db: Database, run_id: str) -> dict:
    run = db["runs"].find_one({"_id": run_id})
    assert run is not None
    return run


@pytest.mark.usefixtures("rig")
def test_a_run_uses_saved_readings_and_never_asks_the_ai(db: Database, reader: WordReader) -> None:
    job_id = add_checklist(db, ITEMS, [CgpaRule(value=7)])
    add_applicant(db, "Asha", USED, {"java": "USED"}, facts={"cgpa": 8})
    add_applicant(db, "Bela", {"cooking": "USED"}, facts={"cgpa": 9})
    add_applicant(db, "Chad", USED, facts={"cgpa": 6})
    add_applicant(db, "Dev", USED)
    add_applicant(db, "Esha")  # no resume
    read_everything()
    asked = len(reader.asked)
    assert asked > 0
    run_id = add_run(db, job_id)

    assert work(db) == 1

    assert len(reader.asked) == asked
    run, found = find_run(db, run_id), results(db, run_id)
    assert (run["status"], run["usesAi"]) == ("DONE", True)
    assert (run["students"], run["withoutResume"], len(found)) == (4, 1, 4)
    assert (run["resumesRead"], run["resumesNotRead"]) == (4, 0)
    assert run["groups"] == {"STRONG": 1, "FEW": 1, "NOT_ELIGIBLE": 1, "NEEDS_LOOK": 1}
    assert run["applicants"] == []
    assert {name: r["group"] for name, r in found.items()} == {
        "Asha": "STRONG",
        "Bela": "FEW",
        "Chad": "NOT_ELIGIBLE",
        "Dev": "NEEDS_LOOK",
    }
    assert found["Dev"]["otherwise"] == "STRONG", "an unknown CGPA is not a failure"
    asha = found["Asha"]
    assert (asha["position"], asha["score"]) == (1, pytest.approx(80))
    assert [m["basis"] for m in asha["marks"]] == ["AI", "AI"]
    assert asha["resumeId"] == next(
        r["resume"]["resumeId"] for r in asha["resumes"] if r["marks"] == asha["marks"]
    )
    proof = {mark["proofItemId"] for mark in asha["marks"]}
    assert proof == {f"{asha['versionId']}:project-1"}, "also for a skill without its name"
    assert found["Chad"]["resumes"] == [], "a student shut out by a rule is not measured"
    assert not any(name in text for text in reader.asked for name in ("Asha", "Bela", "Dev"))


@pytest.mark.usefixtures("rig")
def test_the_first_run_after_ai_is_turned_on_does_not_wait_for_it(
    db: Database, reader: WordReader
) -> None:
    for number in range(6):  # more than one batch
        add_applicant(db, f"Student {number}", {**USED, f"tool{number}": "USED"})
    job_id = add_checklist(db, ITEMS)
    db["jobs"].insert_one({"_id": job_id, "isOpen": True})
    first = add_run(db, job_id)

    assert work(db) == 1

    assert (find_run(db, first)["status"], find_run(db, first)["usesAi"]) == ("DONE", False)
    assert len(reader.asked) == 6, "read afterwards, for the next run"

    second = add_run(db, job_id)
    assert work(db) == 1
    assert (find_run(db, second)["usesAi"], find_run(db, second)["resumesRead"]) == (True, 6)
    assert len(reader.asked) == 6, "nothing is paid for twice"


@pytest.mark.usefixtures("rig")
def test_a_resume_read_after_the_run_improves_its_result(db: Database) -> None:
    job_id = add_checklist(db, ITEMS)
    db["jobs"].insert_one({"_id": job_id, "isOpen": True})
    add_applicant(db, "Asha", USED)
    add_applicant(db, "Bela", USED)
    read_everything()
    add_applicant(db, "Chad", USED)
    run_id = add_run(db, job_id)

    assert work(db) == 1

    run, chad = find_run(db, run_id), results(db, run_id)["Chad"]
    assert (chad["group"], chad["resumes"][0]["state"]) == ("STRONG", "READ")
    assert (run["resumesRead"], run["resumesNotRead"]) == (3, 0)


@pytest.mark.parametrize("error", [AiOff(), SettingMissing("GEMINI_API_KEY is missing")])
def test_without_ai_the_run_still_finishes(
    db: Database, monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    monkeypatch.setattr(read_work, "get_gateway", raises(error))
    job_id = add_checklist(db, ITEMS)
    add_applicant(db, "Asha", USED)
    add_applicant(db, "Bela", {"cooking": "USED"})
    run_id = add_run(db, job_id)

    assert work(db) == 1

    run, found = find_run(db, run_id), results(db, run_id)
    assert (run["status"], run["usesAi"], run["resumesRead"]) == ("DONE", False, 0)
    assert found["Asha"]["group"] == "STRONG"
    assert {mark["basis"] for mark in found["Asha"]["marks"]} == {"CODE_ONLY", "NOT_CHECKED"}
    assert all(record["position"] for record in found.values())
    assert run["resumesNotRead"] == 0, "nothing was meant to be read by AI"


def test_a_model_without_limits_means_a_run_without_ai(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    rig = make_rig(provider=WordReader(), limits={})
    monkeypatch.setattr(read_work, "get_gateway", lambda: rig.gateway)
    add_applicant(db, "Asha", USED)
    run_id = add_run(db, add_checklist(db, ITEMS))
    assert work(db) == 1
    assert find_run(db, run_id)["usesAi"] is False
    assert results(db, run_id)["Asha"]["resumes"][0]["state"] == "CODE"


@pytest.mark.usefixtures("rig")
def test_results_are_ready_while_reading_waits_for_the_daily_limit(
    db: Database, reader: WordReader
) -> None:
    add_applicant(db, "Asha", USED)
    run_id = add_run(db, add_checklist(db, ITEMS))
    reader.problems = [HttpError(429, "PerDay")] * 2  # also of the model that steps in

    assert work(db) == 0

    waiting = db["jobQueue"].find_one({"payload.runId": run_id})
    assert waiting and waiting["state"] == "WAITING" and waiting["waitReason"]
    assert find_run(db, run_id)["status"] == "DONE"
    assert results(db, run_id)["Asha"]["position"] == 1


@pytest.mark.usefixtures("rig")
def test_an_unreadable_resume_needs_a_look_and_is_not_asked_about_again(
    db: Database, reader: WordReader
) -> None:
    add_applicant(db, "Asha", USED)
    add_applicant(db, "Bela", USED)
    reader.problems = [HttpError(400)]  # one resume
    read_everything()
    run_id = add_run(db, add_checklist(db, ITEMS))

    assert work(db) == 1

    run, found = find_run(db, run_id), results(db, run_id)
    assert (run["resumesRead"], run["resumesNotRead"]) == (1, 1)
    assert run["groups"] == {"STRONG": 1, "NEEDS_LOOK": 1}
    unread = next(r for r in found.values() if r["group"] == "NEEDS_LOOK")
    assert unread["notes"] == ["READING_FAILED"]
    assert unread["otherwise"] == "STRONG"
    assert len(reader.asked) == 2


@pytest.mark.usefixtures("rig")
def test_when_the_model_is_down_no_resume_is_given_up(db: Database, reader: WordReader) -> None:
    for number in range(5):
        add_applicant(db, f"Student {number}", {**USED, f"tool{number}": "USED"})
    run_id = add_run(db, add_checklist(db, ITEMS))
    reader.problems = [HttpError(400)] * 4

    assert work(db) == 0

    waiting = db["jobQueue"].find_one({"payload.runId": run_id})
    assert waiting and waiting["waitReason"] == "AI_DOWN"
    assert db["resumeVersions"].count_documents({"aiReading": {"$type": "object"}}) == 0
    wake(db)
    assert work(db) == 1
    assert db["resumeVersions"].count_documents({"aiReading.state": "READ"}) == 5


@pytest.mark.usefixtures("rig")
def test_flags_and_resumes_that_must_not_be_sent(db: Database, reader: WordReader) -> None:
    add_applicant(db, "Trick", {MESSAGE: "USED", "manage.py": "USED"})
    private = add_applicant(db, "Private")
    add_ready_resume(db, private, {"react": "USED", "secret": "USED"}, canSendToAi=False)
    hidden = add_applicant(db, "Hidden")
    add_ready_resume(db, hidden, USED, hasHiddenText=True)
    read_everything()
    run_id = add_run(db, add_checklist(db, ITEMS))

    assert work(db) == 1

    found = results(db, run_id)
    assert (found["Trick"]["group"], found["Trick"]["notes"]) == (
        "NEEDS_LOOK",
        ["MESSAGE_TO_READER"],
    )
    assert all(mark["mark"] == 0 for mark in found["Trick"]["marks"]), "its claims don't count"
    assert (found["Private"]["group"], found["Private"]["notes"]) == (
        "NEEDS_LOOK",
        ["DETAILS_LEFT"],
    )
    assert found["Hidden"]["group"] == "NEEDS_LOOK"
    assert not any("secret" in text for text in reader.asked)


@pytest.mark.usefixtures("rig")
@pytest.mark.parametrize(
    ("collection", "damage"),
    [
        ("resumeVersions", {"$unset": {"matchVectors": ""}}),
        ("proofItems", {"$unset": {"text": ""}}),
        ("proofItems", {"$set": {"type": "UNKNOWN"}}),
    ],
)
def test_a_damaged_resume_needs_a_look_and_everyone_else_is_matched(
    db: Database, monkeypatch: pytest.MonkeyPatch, collection: str, damage: dict[str, Any]
) -> None:
    monkeypatch.setattr(read_work, "get_gateway", raises(AiOff()))
    job_id = add_checklist(db, ITEMS)
    add_applicant(db, "Asha", USED)
    damaged = add_applicant(db, "Bela", USED)
    version = db["resumes"].find_one({"studentId": damaged})["activeVersionId"]
    key = "_id" if collection == "resumeVersions" else "resumeVersionId"
    assert db[collection].update_one({key: version}, damage).modified_count == 1

    run_id = add_run(db, job_id)
    assert work(db) == 1

    found = results(db, run_id)
    assert (found["Asha"]["group"], found["Bela"]["group"]) == ("STRONG", "NEEDS_LOOK")
    assert find_run(db, run_id)["resumesNotRead"] == 1


def test_a_run_that_cannot_start_says_why(db: Database) -> None:
    add_applicant(db, "Asha", USED)
    run_id = add_run(db, "no-such-job")
    assert work(db) == 0
    run = find_run(db, run_id)
    assert (run["status"], run["error"]["code"]) == ("FAILED", "NO_CHECKLIST")


@pytest.mark.usefixtures("rig")
def test_a_deleted_run_ends_quietly(db: Database) -> None:
    add_applicant(db, "Asha", USED)
    run_id = add_run(db, add_checklist(db, ITEMS))
    db["runs"].delete_one({"_id": run_id})
    assert work(db) == 1
    assert db["runs"].count_documents({}) == 0


@pytest.mark.usefixtures("rig")
def test_every_step_can_run_twice(db: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    """As after a crash between the writes of a step and saving its progress."""
    add_applicant(db, "Asha", USED, {"java": "USED"})
    add_applicant(db, "Bela", {"cooking": "USED"})
    read_everything()
    job_id = add_checklist(db, ITEMS)
    once = add_run(db, job_id)
    work(db)
    step = match_run.match_run_step

    def twice(job: object) -> object:
        step(job)
        return step(job)

    monkeypatch.setitem(match_run_handlers(), "run.match", twice)
    again = add_run(db, job_id)
    assert work(db) == 1

    changing = {"_id", "runId", "writtenBy", "createdAt", "updatedAt"}

    def plain(run_id: str) -> dict:
        found = results(db, run_id)
        return {n: {k: v for k, v in r.items() if k not in changing} for n, r in found.items()}

    assert plain(again) == plain(once)
    assert find_run(db, again)["resumesRead"] == find_run(db, once)["resumesRead"] == 3


def match_run_handlers() -> dict:
    from prism.jobs.handlers import HANDLERS

    return HANDLERS
