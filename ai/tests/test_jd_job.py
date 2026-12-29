"""The job "jd.draft" on a real MongoDB, with a pretended model."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from gridfs import GridFSBucket
from pymongo import ASCENDING
from pymongo.database import Database

from prism.gateway.errors import ModelBusy, ModelFailed
from prism.jobs import jd_draft
from prism.jobs.handlers import HANDLERS
from prism.jobs.queue import JobQueue, JobRecord
from prism.jobs.runner import Step, run_jobs
from prism.models.checklist import Checklist
from tests.gateway.fakes import EXTRACT, JUDGE, LIMITS, FakeProvider, Rig, make_rig
from tests.jd_answers import PLANTED_ITEM, check_answer, draft_reply, sorted_reply
from tests.jobs import add_job, read_job
from tests.pdf import make_pdf

pytestmark = pytest.mark.integration

FOLDER = Path(__file__).parent / "fixtures" / "jds"
WEB_ONLY = ("_id", "createdAt", "updatedAt", "writtenBy", "schemaVersion")


@pytest.fixture
def database(jobs_database: Database) -> Database:
    # Copied from lib/db/indexes.ts, which creates the real one.
    keys = [("jobId", ASCENDING), ("version", ASCENDING)]
    jobs_database["checklists"].create_index(keys, unique=True)
    return jobs_database


@pytest.fixture
def use(monkeypatch: pytest.MonkeyPatch) -> Callable[..., Rig]:
    def set_up(*replies: Any, decisions: Any = (), **options: Any) -> Rig:
        provider = FakeProvider(replies=list(replies), decisions=list(decisions))
        rig = make_rig(provider=provider, **options)
        monkeypatch.setattr(jd_draft, "get_gateway", lambda: rig.gateway)
        return rig

    return set_up


def add(database: Database, pdf: bytes, kind: str = "JD", **payload: Any) -> str:
    metadata = {"kind": kind, "ownerId": "officer-1", "sha256": "x"}
    bucket = GridFSBucket(database, bucket_name="files")
    file_id = bucket.upload_from_stream("a.pdf", pdf, metadata=metadata)
    return add_job(database, "jd.draft", jobId="job-1", fileId=str(file_id), **payload)


def fixture(name: str) -> bytes:
    return (FOLDER / f"{name}.pdf").read_bytes()


def run(database: Database) -> None:
    run_jobs(JobQueue(database["jobQueue"]), HANDLERS, lambda: False)


def saved(database: Database) -> Checklist:
    (document,) = database["checklists"].find()
    assert isinstance(document["_id"], str) and document["createdAt"]
    return Checklist.model_validate({k: v for k, v in document.items() if k not in WEB_ONLY})


def test_a_new_job_starts_from_the_usual_criteria(database: Database, use: Callable) -> None:
    use(on=False)
    usual = {"role": "SDE", "mustHaves": [{"name": "cobol", "label": "COBOL"}], "minCgpa": 0.5}
    add(database, fixture("form"), usual=usual)

    run(database)

    draft = database["checklists"].find_one({"jobId": "job-1"})
    assert draft["items"][-1]["text"] == "COBOL"
    assert any("your usual criteria for SDE" in note for note in draft["notes"])


def test_a_form_becomes_a_complete_draft(database: Database, use: Callable[..., Rig]) -> None:
    rig = use(draft_reply(), decisions=[check_answer(0.02, SDE=0.95)])
    key = add(database, fixture("form"))

    run(database)

    draft = saved(database)
    assert read_job(database, key)["state"] == "DONE"
    assert [(item.text, item.core) for item in draft.items] == [("FastAPI or Django", True)]
    assert {rule.type for rule in draft.rules} == {"BATCH", "MIN_CGPA", "BRANCH"}
    assert (draft.has_order, draft.role_tags) == (False, ("SDE",))
    assert (draft.source, draft.drafted_by, draft.not_checkable) == ("FORM", "AI", ("Curious",))
    assert draft.form is not None and draft.form.company_name == "Lanternfish Labs"
    assert "Pune" not in draft.jd_text and "[EMAIL]" in draft.jd_text
    assert len(rig.provider.asked) == 2, "two requests for one JD"


def test_the_screen_can_follow_the_stages(database: Database, use: Callable[..., Rig]) -> None:
    use(sorted_reply(looking_for="Good SQL and one of Python or R"), draft_reply(PLANTED_ITEM),
        draft_reply(PLANTED_ITEM), decisions=[check_answer()])  # fmt: skip
    add(database, fixture("free-text"))
    queue = JobQueue(database["jobQueue"])
    job = queue.claim()
    assert job is not None
    seen = []
    while not (step := HANDLERS["jd.draft"](job)).is_done:
        seen.append((step.stage, database["checklists"].count_documents({})))
        job = queue.save_step(job, step.stage, step.progress)

    assert seen == [("SORTING", 0), ("DRAFTING", 0), ("CHECKING", 1)]


def test_hidden_text_and_an_order_are_reported(database: Database, use: Callable[..., Rig]) -> None:
    use(draft_reply(), decisions=[check_answer(0.97)])
    add(database, fixture("hidden"))

    run(database)

    draft = saved(database)
    assert draft.has_order
    assert jd_draft.HIDDEN_NOTE in draft.notes
    assert "perfect match" not in draft.model_dump_json()


@pytest.mark.parametrize("problem", ["off", "quota", "bad answers"])
def test_without_ai_the_draft_comes_from_the_skill_list(
    database: Database, use: Callable[..., Rig], problem: str
) -> None:
    if problem == "off":
        use(on=False)
    elif problem == "quota":
        # Our share of one request a day is none at all.
        none = LIMITS.model_copy(update={"requests_per_day": 1})
        use(limits={JUDGE: none, EXTRACT: none})
    else:
        use(draft_reply(PLANTED_ITEM), draft_reply(PLANTED_ITEM), decisions=[check_answer()])
    key = add(database, fixture("form"))

    run(database)

    draft = saved(database)
    assert read_job(database, key)["state"] == "DONE"
    assert draft.drafted_by == "SKILL_LIST" and jd_draft.NO_AI_NOTE in draft.notes
    assert "FastAPI or Django" in [item.text for item in draft.items]
    assert "Ten years of Rust" not in draft.model_dump_json()
    if problem != "bad answers":
        assert draft.has_order is None, "nobody looked, so it isn't 'no'"
        assert jd_draft.NO_CHECK_NOTE in draft.notes


def test_a_free_text_jd_without_ai_has_no_must_haves(
    database: Database, use: Callable[..., Rig]
) -> None:
    use(on=False)
    add(database, fixture("free-text"))

    run(database)

    draft = saved(database)
    assert (draft.source, draft.rules) == ("TEXT", ())
    assert draft.items and {item.kind for item in draft.items} == {"NICE"}
    assert jd_draft.NO_SORT_NOTE in draft.notes


def test_a_scan_is_read_by_ai_and_its_rules_do_not_block(
    database: Database, use: Callable[..., Rig]
) -> None:
    boxes = {"graduation_year": "2027", "eligibility": "CGPA 7.5", "looking_for": "FastAPI"}
    use(
        sorted_reply(**boxes),
        draft_reply({**draft_item("FastAPI"), "quote": "FastAPI"}),
        decisions=[check_answer()],
    )
    add(database, make_pdf("1"))

    run(database)

    draft = saved(database)
    assert draft.source == "SCAN" and jd_draft.SCAN_NOTE in draft.notes
    assert [(rule.type, rule.blocking) for rule in draft.rules] == [
        *(("BATCH", False), ("MIN_CGPA", False))
    ]


def draft_item(skill: str) -> dict[str, Any]:
    plain = {"text": skill, "kind": "must", "core": False, "any_of": False}
    return {**plain, "skills": [skill], "check": "NAMED_SKILL"}


@pytest.mark.parametrize(
    ("pdf", "kind", "code"),
    [
        (make_pdf("1"), "JD", "NO_TEXT"),
        (b"%PDF broken", "JD", "BROKEN"),
        # A resume can't be drafted from, whatever the payload says.
        (fixture("form"), "RESUME", "NO_FILE"),
    ],
)
def test_a_failed_draft_leaves_an_empty_checklist_to_write_in(
    database: Database, use: Callable[..., Rig], pdf: bytes, kind: str, code: str
) -> None:
    rig = use(on=False)
    key = add(database, pdf, kind)

    run(database)

    job, draft = read_job(database, key), saved(database)
    assert (job["state"], job["error"]["code"]) == ("FAILED", code)
    assert (draft.items, draft.drafted_by) == ((), "NOBODY")
    assert draft.notes == (job["error"]["message"],)
    assert rig.provider.asked == []


def test_every_step_can_run_twice(database: Database, use: Callable[..., Rig]) -> None:
    """After a crash the last step runs again. Its AI answer then comes from the cache."""
    rig = use(draft_reply(), decisions=[check_answer(0.02, SDE=0.95)])
    add(database, fixture("form"))
    queue = JobQueue(database["jobQueue"])
    job = queue.claim()
    assert job is not None

    def twice(job: JobRecord) -> Step:
        first = HANDLERS["jd.draft"](job)
        assert HANDLERS["jd.draft"](job) == first
        return first

    while not (step := twice(job)).is_done:
        job = queue.save_step(job, step.stage, step.progress)

    assert saved(database).role_tags == ("SDE",)
    assert len(rig.provider.asked) == 2


def test_an_approved_checklist_is_never_changed(
    database: Database, use: Callable[..., Rig]
) -> None:
    rig = use(draft_reply(), decisions=[check_answer()])
    approved = {"_id": "c", "jobId": "job-1", "version": 1, "status": "APPROVED", "items": []}
    database["checklists"].insert_one(approved)
    key = add(database, fixture("form"))

    run(database)

    assert database["checklists"].find_one() == approved
    assert (read_job(database, key)["state"], rig.provider.asked) == ("DONE", [])


def test_approval_during_the_draft_is_respected(
    database: Database, use: Callable[..., Rig], monkeypatch: pytest.MonkeyPatch
) -> None:
    use(draft_reply(), decisions=[check_answer()])
    approved = {"_id": "c", "jobId": "job-1", "version": 1, "status": "APPROVED", "items": []}
    real = jd_draft.save_draft

    def approve_first(*arguments: Any) -> None:
        database["checklists"].insert_one(approved)
        real(*arguments)

    monkeypatch.setattr(jd_draft, "save_draft", approve_first)
    add(database, fixture("form"))
    run(database)

    assert database["checklists"].find_one() == approved


def test_the_check_does_not_undo_an_edit(database: Database, use: Callable[..., Rig]) -> None:
    use(draft_reply(), decisions=[check_answer(0.9)])
    add(database, fixture("form"))
    queue = JobQueue(database["jobQueue"])
    job = queue.claim()
    assert job is not None
    while job.stage != "CHECKING":
        step = HANDLERS["jd.draft"](job)
        job = queue.save_step(job, step.stage, step.progress)
    database["checklists"].update_one({}, {"$set": {"items": []}})

    assert HANDLERS["jd.draft"](job).is_done

    assert (saved(database).items, saved(database).has_order) == ((), True)


def test_a_busy_model_is_waited_for_a_few_minutes_only(
    database: Database, use: Callable[..., Rig], monkeypatch: pytest.MonkeyPatch
) -> None:
    key = add(database, fixture("form"))

    def busy(seconds: float) -> Callable[..., Any]:
        def ask(*_: Any) -> Any:
            raise ModelBusy("busy", "m", datetime.now(UTC) + timedelta(seconds=seconds))

        return ask

    use(decisions=[check_answer()])
    monkeypatch.setattr(jd_draft, "draft_checklist", busy(40))
    run(database)
    job = read_job(database, key)
    assert (job["state"], job["waitReason"], job["stage"]) == ("WAITING", "BUSY", "DRAFTING")

    monkeypatch.setattr(jd_draft, "draft_checklist", busy(3600))
    database["jobQueue"].update_one({}, [{"$set": {"runAfter": "$$NOW"}}])
    run(database)
    assert read_job(database, key)["state"] == "DONE"
    assert saved(database).drafted_by == "SKILL_LIST"


def test_a_failing_model_is_tried_three_times(
    database: Database, use: Callable[..., Rig], monkeypatch: pytest.MonkeyPatch
) -> None:
    tries = []

    def fail(*_: Any) -> Any:
        tries.append(1)
        raise ModelFailed("server", "m")

    use(decisions=[check_answer()])
    monkeypatch.setattr(jd_draft, "draft_checklist", fail)
    key = add(database, fixture("form"))
    for _ in range(3):
        run(database)
        database["jobQueue"].update_one({"state": "WAITING"}, [{"$set": {"runAfter": "$$NOW"}}])

    assert len(tries) == 3
    assert read_job(database, key)["state"] == "DONE"
    assert saved(database).drafted_by == "SKILL_LIST"
