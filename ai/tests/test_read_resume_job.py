import logging
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
from pymongo.database import Database

import prism.jobs.match_run as match_run
import prism.jobs.read_resume as reader
import prism.jobs.read_work as read_work
import prism.jobs.review_resume as review_job
import prism.jobs.suggest_roles as suggest_roles
import prism.jobs.update_matches as update_matches
import prism.retrieval.match_vectors as match_vectors
import tests.build as build
from evals.data.sample_resume import SAMPLE
from prism.documents.extract_text import UnreadablePdfError
from prism.jobs.queue import JobQueue, LeaseLostError
from prism.jobs.read_resume import read_resume_step
from prism.retrieval.embed import MODEL_NAME, VECTOR_SIZE, Vectors
from prism.store.resumes import ResumeStore, item_vectors, unpack_vectors
from tests.gateway.fakes import HttpError, make_rig
from tests.match_run import (
    WordReader,
    add_applicant,
    add_checklist,
    add_run,
    create_run_indexes,
)
from tests.pdf import line, make_pdf, pdf_with
from tests.resumes import (
    RESUMES,
    add_resume,
    add_student,
    count_words,
    create_resume_indexes,
    fake_embed,
    find_job,
    run_waiting,
    saved_items,
)

pytestmark = pytest.mark.integration
FOLDER = Path(__file__).parents[1]


@pytest.fixture
def db(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    monkeypatch.setattr(reader, "embed_texts", fake_embed)
    monkeypatch.setattr(reader, "count_tokens", count_words)
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)
    create_resume_indexes(jobs_database)
    return jobs_database


def without_ids(items: list[dict]) -> list[dict]:
    ids = {"_id", "resumeId", "resumeVersionId", "studentId"}
    return [{key: value for key, value in item.items() if key not in ids} for item in items]


def test_upload_becomes_an_active_version(db: Database) -> None:
    resume_id = add_resume(db, add_student(db))

    assert run_waiting(db) == 1

    resume = db["resumes"].find_one({"_id": resume_id})
    version = db["resumeVersions"].find_one({"resumeId": resume_id})
    items = saved_items(db, resume_id)
    assert resume and version
    assert (resume["status"], resume["error"]) == ("READY", None)
    assert resume["activeVersionId"] == version["_id"]
    assert not resume["needsCheck"]
    assert (version["canSendToAi"], version["detailsLeft"]) == (True, [])
    assert len(items) == version["itemCount"] == 10
    assert [item["position"] for item in items] == list(range(10))
    for item in items:
        assert item["resumeVersionId"] == version["_id"]
        assert item["vectorModel"] == MODEL_NAME
        assert item_vectors(item).shape == (1, VECTOR_SIZE)
        assert item["isPublished"] is True
    saved = f"{version}{items}"
    assert not any(part in saved for part in SAMPLE.name.split())


def test_saves_the_vectors_a_run_compares(db: Database) -> None:
    resume_id = add_resume(db, add_student(db))

    run_waiting(db)

    version = db["resumeVersions"].find_one({"resumeId": resume_id})
    assert version
    text = "\n\n".join(item["text"] for item in saved_items(db, resume_id))
    lines = [line for line in text.split("\n") if line]
    saved = version["matchVectors"]
    assert saved["model"] == MODEL_NAME
    assert unpack_vectors(saved["lines"]) == pytest.approx(fake_embed(lines), abs=2e-3)
    assert unpack_vectors(saved["pieces"]).shape == (1, VECTOR_SIZE)


def test_every_kill_point_gives_the_same_single_version(db: Database) -> None:
    # MongoDB ends the open transaction of a dead client after this time. Usually it is 60 s, and
    # by then the lease of the job has run out too.
    db.client.admin.command({"setParameter": 1, "transactionLifetimeLimitSeconds": 1})
    clean_id = add_resume(db, add_student(db))
    run_waiting(db)
    expected = without_ids(saved_items(db, clean_id))

    died_at = []
    for number in range(4, 260, 3):
        # Another student each time, so no vector is reused.
        resume_id = add_resume(db, add_student(db))
        runner = subprocess.run(  # noqa: S603
            [sys.executable, "-m", "tests.resumes", str(number)],
            cwd=FOLDER,
            env=os.environ,
            capture_output=True,
            text=True,
        )
        if runner.returncode == 0:
            break
        assert runner.returncode == 9, runner.stderr
        died_at.append(f"{runner.stdout.strip()} in {find_job(db, resume_id)['stage']}")
        # The lease runs out.
        db["jobQueue"].update_many({"state": "RUNNING"}, [{"$set": {"leaseUntil": "$$NOW"}}])
        run_waiting(db)

        assert find_job(db, resume_id)["state"] == "DONE"
        assert db["resumeVersions"].count_documents({"resumeId": resume_id}) == 1
        resume = db["resumes"].find_one({"_id": resume_id})
        version = db["resumeVersions"].find_one({"resumeId": resume_id})
        assert resume and version
        assert (resume["status"], resume["activeVersionId"]) == ("READY", version["_id"])
        assert without_ids(saved_items(db, resume_id)) == expected
    else:
        pytest.fail("the runner never finished")
    print(died_at)
    assert {place.rpartition(" ")[2] for place in died_at} == {
        "None",
        "INDEXING",
        "ACTIVATING",
        "READING_WORK",
        "SUGGESTING",
        "REVIEWING",
        "MATCHING",
    }


@pytest.mark.parametrize("broken", ["extract_pages", "read_resume", "embed_texts"])
def test_failed_step_is_tried_again(
    db: Database, monkeypatch: pytest.MonkeyPatch, broken: str
) -> None:
    works = getattr(reader, broken)
    calls = []

    def fail_once(*arguments: object) -> object:
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("stopped")
        return works(*arguments)

    monkeypatch.setattr(reader, broken, fail_once)
    resume_id = add_resume(db, add_student(db))

    assert run_waiting(db) == 0
    db["jobQueue"].update_many({}, [{"$set": {"runAfter": "$$NOW"}}])
    assert run_waiting(db) == 1

    resume = db["resumes"].find_one({"_id": resume_id})
    assert resume and resume["status"] == "READY"
    assert db["resumeVersions"].count_documents({"resumeId": resume_id}) == 1
    assert len(saved_items(db, resume_id)) == 10


@pytest.mark.parametrize(
    ("pdf", "code"),
    [
        pytest.param(make_pdf("Page 1"), "NO_TEXT", id="scan"),
        pytest.param(b"%PDF-1.7 nothing here", "BROKEN", id="broken"),
        pytest.param(pdf_with(*[line("Page")] * 11), "TOO_MANY_PAGES", id="too long"),
    ],
)
def test_unreadable_file_fails_at_once_and_says_what_to_do(
    db: Database, pdf: bytes, code: str
) -> None:
    resume_id = add_resume(db, add_student(db), pdf)

    run_waiting(db)

    resume, job = db["resumes"].find_one({"_id": resume_id}), find_job(db, resume_id)
    assert resume
    assert (resume["status"], resume["error"]["code"]) == ("FAILED", code)
    assert resume["error"]["canRetry"] is False
    assert len(resume["error"]["message"]) > 20
    assert (job["state"], job["attempts"], job["error"]["code"]) == ("FAILED", 1, code)
    assert db["resumeVersions"].count_documents({}) == 0


@pytest.mark.parametrize(("problem", "can_retry"), [("LOCKED", False), ("SLOW", True)])
def test_other_file_problems(
    db: Database, monkeypatch: pytest.MonkeyPatch, problem: str, can_retry: bool
) -> None:
    def refuse(_pdf: bytes) -> None:
        raise UnreadablePdfError(problem)  # type: ignore[arg-type]

    monkeypatch.setattr(reader, "extract_pages", refuse)
    resume_id = add_resume(db, add_student(db))

    run_waiting(db)

    resume = db["resumes"].find_one({"_id": resume_id})
    assert resume
    assert (resume["error"]["code"], resume["error"]["canRetry"]) == (problem, can_retry)
    assert find_job(db, resume_id)["attempts"] == 1


def test_details_that_could_not_be_removed_keep_the_version_away_from_ai(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        "prism.documents.resume.details_left", lambda _text, _name: frozenset({"PHONE"})
    )
    resume_id = add_resume(db, add_student(db))

    run_waiting(db)

    version = db["resumeVersions"].find_one({"resumeId": resume_id})
    assert version
    assert (version["canSendToAi"], version["detailsLeft"]) == (False, ["PHONE"])


def test_same_text_is_embedded_once_per_student(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    embedded: list[int] = []

    def counting(texts: list[str]) -> Vectors:
        embedded.append(len(texts))
        return fake_embed(texts)

    monkeypatch.setattr(reader, "embed_texts", counting)
    student = add_student(db)
    first = add_resume(db, student)
    run_waiting(db)
    for_first = sum(embedded)
    second = add_resume(db, student, role="AI")
    run_waiting(db)

    # The second time only the text for matching is embedded, not the 10 entries.
    assert sum(embedded) - for_first == for_first - 10
    assert without_ids(saved_items(db, first)) == without_ids(saved_items(db, second))


def test_long_entry_keeps_a_vector_for_each_piece(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reader, "MAX_TOKENS", 20)
    resume_id = add_resume(db, add_student(db))

    run_waiting(db)

    shapes = [item_vectors(item).shape[0] for item in saved_items(db, resume_id)]
    assert max(shapes) > 1
    assert db["resumes"].count_documents({"status": "READY"}) == 1


def test_first_reading_puts_a_resume_in_use_and_replaces_the_earlier_one(db: Database) -> None:
    student, other = add_student(db), add_student(db, "Ravi Nair")
    table = (RESUMES / "table.pdf").read_bytes()
    earlier = add_resume(db, student)
    for_ai = add_resume(db, student, role="AI")
    of_other = add_resume(db, other)
    run_waiting(db)

    newer = add_resume(db, student, table)
    run_waiting(db)

    in_use = {for_ai, of_other, newer}
    assert set(db["resumes"].distinct("_id", {"isPublished": True})) == in_use
    assert set(db["proofItems"].distinct("resumeId", {"isPublished": True})) == in_use
    assert db["proofItems"].count_documents({"resumeId": earlier}) > 0


def test_reading_again_does_not_put_back_a_resume_the_student_stopped_using(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    resume_id = add_resume(db, add_student(db))
    run_waiting(db)
    db["resumes"].update_one({"_id": resume_id}, {"$set": {"isPublished": False}})
    monkeypatch.setattr(reader, "PIPELINE_VERSION", 99)
    db["jobQueue"].update_many({}, {"$set": {"state": "WAITING", "attempts": 0}})

    run_waiting(db)

    assert db["resumes"].count_documents({"isPublished": True}) == 0
    assert db["proofItems"].count_documents({"isPublished": True}) == 0


def test_new_reading_of_a_published_resume_replaces_the_old_one(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    resume_id = add_resume(db, add_student(db))
    run_waiting(db)
    monkeypatch.setattr(reader, "PIPELINE_VERSION", 99)
    db["jobQueue"].update_many({}, {"$set": {"state": "WAITING", "attempts": 0}})

    run_waiting(db)

    resume = db["resumes"].find_one({"_id": resume_id})
    assert resume and resume["activeVersionId"].endswith(":99")
    published = db["proofItems"].distinct("resumeVersionId", {"isPublished": True})
    assert published == [resume["activeVersionId"]]
    assert db["resumeVersions"].count_documents({"resumeId": resume_id}) == 2


@pytest.mark.parametrize("steps", [0, 1, 2, 3])
def test_nothing_is_written_for_a_deleted_resume(db: Database, steps: int) -> None:
    resume_id = add_resume(db, add_student(db))
    queue = JobQueue(db["jobQueue"])
    job = queue.claim()
    assert job
    for _ in range(steps):
        step = read_resume_step(job)
        job = queue.save_step(job, step.stage, step.progress)
    db["resumes"].delete_one({"_id": resume_id})
    for name in ("resumeVersions", "proofItems"):
        db[name].delete_many({})

    assert read_resume_step(job).is_done

    left = [db[name].count_documents({}) for name in ("resumes", "resumeVersions", "proofItems")]
    assert left == [0, 0, 0]


def test_resume_deleted_in_the_middle_of_a_step(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    add_resume(db, add_student(db))

    def delete_then_embed(texts: list[str]) -> Vectors:
        for name in ("resumes", "resumeVersions", "proofItems", "jobQueue"):
            db[name].delete_many({})
        return fake_embed(texts)

    monkeypatch.setattr(reader, "embed_texts", delete_then_embed)

    assert run_waiting(db) == 0
    assert db["proofItems"].count_documents({}) == 0
    assert db["resumes"].count_documents({}) == 0


def test_old_runner_cannot_change_a_resume(db: Database) -> None:
    resume_id = add_resume(db, add_student(db))
    old = JobQueue(db["jobQueue"]).claim()
    assert old
    db["jobQueue"].update_many({}, [{"$set": {"leaseUntil": "$$NOW"}}])
    run_waiting(db)

    with pytest.raises(LeaseLostError):
        ResumeStore(db).show_status(old, resume_id, "READING")

    assert db["resumes"].count_documents({"status": "READY"}) == 1


def test_logs_hold_no_resume_text(db: Database, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG, logger="prism")
    add_resume(db, add_student(db))
    add_resume(db, add_student(db), make_pdf(f"{SAMPLE.name} canteen"))

    run_waiting(db)

    assert "NO_TEXT" in caplog.text
    assert not any(word in caplog.text for word in ("Canteen", "canteen", *SAMPLE.name.split()))


@pytest.mark.model
def test_real_vectors(jobs_database: Database) -> None:
    create_resume_indexes(jobs_database)
    resume_id = add_resume(jobs_database, add_student(jobs_database))

    run_waiting(jobs_database)

    rows = np.concatenate([item_vectors(item) for item in saved_items(jobs_database, resume_id)])
    assert np.linalg.norm(rows, axis=1) == pytest.approx(1, abs=1e-5)


def test_a_ready_resume_gets_roles_and_joins_open_jobs(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    rig = make_rig(provider=WordReader())
    embed = match_vectors.embed_job
    for module in (read_work, suggest_roles, review_job):
        monkeypatch.setattr(module, "get_gateway", lambda: rig.gateway)
    for module in (match_run, update_matches):
        monkeypatch.setattr(module, "embed_job", lambda checklist: embed(checklist, fake_embed))
    create_run_indexes(db)
    job_id = add_checklist(db, [build.item("react", "MUST", "react")])
    db["jobs"].insert_one({"_id": job_id, "isOpen": True})
    add_applicant(db, "Asha", {"react": "USED"})
    run_id = add_run(db, job_id)
    run_waiting(db)
    student = add_student(db)
    resume_id = add_resume(db, student)

    assert run_waiting(db) == 1

    resume = db["resumes"].find_one({"_id": resume_id})
    assert resume
    assert (resume["status"], resume["suggestedRoles"]) == ("READY", ["SDE", "AI"])
    assert db["runResults"].count_documents({"runId": run_id, "studentId": student}) == 1
    version = db["resumeVersions"].find_one({"_id": resume["activeVersionId"]})
    assert version and version["aiReading"]["state"] == "READ"


@pytest.mark.parametrize("can_send", [True, False])
def test_a_problem_with_suggestions_leaves_the_resume_ready(
    db: Database, monkeypatch: pytest.MonkeyPatch, can_send: bool
) -> None:
    reader_model = WordReader()
    reader_model.problems = [HttpError(500)] * 50
    rig = make_rig(provider=reader_model)
    for module in (read_work, suggest_roles, review_job):
        monkeypatch.setattr(module, "get_gateway", lambda: rig.gateway)
    if not can_send:
        details = lambda _text, _name: frozenset({"PHONE"})  # noqa: E731
        monkeypatch.setattr("prism.documents.resume.details_left", details)
    resume_id = add_resume(db, add_student(db))

    for _ in range(3):
        run_waiting(db)
        resume = db["resumes"].find_one({"_id": resume_id})
        assert resume and (resume["status"], resume["isPublished"]) == ("READY", True)
        db["jobQueue"].update_many({}, [{"$set": {"runAfter": "$$NOW"}}])

    assert "suggestedRoles" not in resume
    assert bool(reader_model.asked) is can_send, "a resume with details left is never sent"
