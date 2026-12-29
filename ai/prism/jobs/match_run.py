"""The `run.match` job: every available student against one approved checklist.

Spec: buildPlan.md section 11.6. The web app creates the run and adds the job with the payload
{"runId": ...}. Every step can run twice.

Stage      What happens                                            Afterwards
(none)     students, resume versions, settings, skills, prompts    the run can't change any more
PLACING    rules, fit and marks from code                          everyone has a first result
CHECKING   AI reads one made-up resume with known answers       a wrong answer pauses the run
READING    AI reads one resume, the best fit first                 that student's result is better
RANKING    final marks, groups and order; everyone is counted      status DONE
PROVING    AI picks the best proof for the top of the list         only the shown entry changes

Without AI, CHECKING, READING and PROVING are left out and the order is by fit.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np

from prism.documents.added_skills import AddedSkills
from prism.engine.answers import names_many_tools
from prism.engine.eligibility import StudentFacts
from prism.engine.groups import Order
from prism.engine.match import Resume, Student, code_marks, place_by_fit
from prism.engine.reading_watch import reading_stats, reading_warnings
from prism.engine.run_results import rank_records
from prism.gateway.errors import (
    AiOff,
    BadAnswer,
    GatewayError,
    ModelFailed,
    Refused,
    SettingMissing,
    TryLater,
)
from prism.gateway.service import get_gateway
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord, LeaseLostError
from prism.jobs.runner import JobError, PostponeJob, Step
from prism.judge.known_answers import known_resumes, wrong_answers
from prism.judge.proof import PROMPT as PROOF_PROMPT
from prism.judge.proof import pick_proof
from prism.judge.read import PROMPT as READ_PROMPT
from prism.judge.read import ResumeToRead, read_and_mark
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run import ItemMark
from prism.models.run_record import (
    Applicant,
    Note,
    ResumeInRun,
    ResumeResult,
    StudentRecord,
    count_results,
)
from prism.models.settings import Settings
from prism.retrieval.embed import VECTOR_SIZE, Vectors
from prism.retrieval.match_vectors import embed_job
from prism.store.database import get_database
from prism.store.run_inputs import (
    read_applicants_for_run,
    read_checklist,
    read_entries,
    read_match_vectors,
    read_name,
    read_settings,
)
from prism.store.runs import RunGoneError, RunStore
from prism.store.skills import read_added_skills

MAX_AGE = timedelta(days=3)  # a run that waits for the daily limit goes on the next day
FAILURES_IN_A_ROW = 2  # after these the model is down, not the resume unreadable
MODEL_DOWN_S = 15 * 60
CHECK_AGAIN_S = 60 * 60  # after a wrong answer about a made-up resume

type Fields = dict[str, Any]

logger = logging.getLogger(__name__)


def match_run_step(job: JobRecord) -> Step:
    store = RunStore(get_database())
    run_id = job.payload["runId"]
    run = store.find(run_id)
    if run is None or run["status"] == "FAILED" or (job.stage is None and run["status"] == "DONE"):
        return Step.finish()
    stages = {
        None: _start,
        "PLACING": _place,
        "CHECKING": _check_ai,
        "READING": _read,
        "RANKING": _rank,
        "PROVING": _prove,
    }
    try:
        return stages[job.stage](store, job, run)
    except RunGoneError:
        return Step.finish()
    except (LeaseLostError, PostponeJob):
        raise
    except JobError as error:
        if not error.can_retry or job.attempts >= MAX_ATTEMPTS:
            store.fail(run_id, error.code, error.message)
        raise
    except Exception:
        if job.attempts >= MAX_ATTEMPTS:
            store.fail(run_id, "UNEXPECTED", "Something went wrong. Start the run again")
        raise


def _start(store: RunStore, job: JobRecord, run: Fields) -> Step:
    database = get_database()
    applicants, without_resume = read_applicants_for_run(database)
    checklist_of(run)  # fails early when it is not approved
    if not applicants:
        raise JobError("NO_STUDENTS", "No student has a resume in use yet", can_retry=False)
    changes = {
        "status": "RUNNING",
        "startedAt": datetime.now(UTC),
        "applicants": [applicant.model_dump(by_alias=True) for applicant in applicants],
        "settings": read_settings(database).model_dump(by_alias=True),
        "addedSkills": read_added_skills(database).model_dump(by_alias=True),
        "students": len(applicants),
        "resumes": sum(len(applicant.resumes) for applicant in applicants),
        "withoutResume": without_resume,
        "usesAi": _can_use_ai(),
        "prompts": [READ_PROMPT, PROOF_PROMPT],
        "error": None,
    }
    store.update(job, run["_id"], changes)
    return Step.next("PLACING", {})


def _can_use_ai() -> bool:
    try:
        get_gateway().check_on()
    except AiOff:
        return False
    except SettingMissing as error:
        logger.warning("Matching without AI: %s", error)  # names the setting, never its value
        return False
    return True


def _place(store: RunStore, job: JobRecord, run: Fields) -> Step:
    checklist, settings = checklist_of(run), settings_of(run)
    applicants = [Applicant.model_validate(a) for a in store.read_list(run["_id"], "applicants")]
    versions = [resume.version_id for a in applicants for resume in a.resumes]
    entries = read_entries(get_database(), versions, added_skills_of(run))
    vectors = read_match_vectors(get_database(), versions)
    matching = embed_job(checklist)
    students = [to_student(applicant, entries, vectors) for applicant in applicants]
    in_run = {resume.resume_id: resume for a in applicants for resume in a.resumes}
    uses_ai = run["usesAi"]

    records = [
        StudentRecord(
            run_id=run["_id"],
            job_id=run["jobId"],
            student_id=place.student.id,
            eligible=place.eligible,
            rules=place.rules,
            group="NOT_ELIGIBLE",  # until rank_records says otherwise
            resumes=tuple(
                first_result(in_run[resume.id], resume, place.fits, checklist, settings, uses_ai)
                for resume in place.student.resumes
                if resume.id in place.fits
            ),
        )
        for place in place_by_fit(matching, students, settings)
    ]
    ranked = rank_records(checklist, records, entries, settings, order_of(uses_ai), is_final=False)
    store.save_students(job, ranked)
    waiting = [r for record in ranked for r in record.resumes if r.state == "WAITING"]
    waiting.sort(key=lambda result: (-result.fit, result.resume.resume_id))
    store.update(job, run["_id"], {"readQueue": [r.resume.resume_id for r in waiting]})
    return Step.next("CHECKING" if waiting else "RANKING", {"next": 0, "failed": 0})


def to_student(
    applicant: Applicant,
    entries: dict[str, tuple[ProofItem, ...]],
    vectors: dict[str, tuple[Vectors, Vectors]],
) -> Student:
    facts = StudentFacts(cgpa=applicant.cgpa, branch=applicant.branch, batch=applicant.batch)
    nothing = np.zeros((0, VECTOR_SIZE), dtype=np.float32)
    resumes = []
    for resume in applicant.resumes:
        # Without both, the resume was deleted or its record is damaged.
        is_whole = resume.version_id in vectors
        own = entries.get(resume.version_id, ()) if is_whole else ()
        pieces, lines = vectors.get(resume.version_id, (nothing, nothing))
        text = "\n\n".join(entry.text for entry in own)
        resumes.append(Resume(resume.resume_id, text, own, pieces, lines, resume.role))
    return Student(applicant.student_id, facts, tuple(resumes))


def first_result(
    in_run: ResumeInRun,
    resume: Resume,
    fits: Any,  # noqa: ANN401
    checklist: Checklist,
    settings: Settings,
    uses_ai: bool,
) -> ResumeResult:
    notes: list[Note] = []
    if in_run.has_hidden_text:
        notes.append("HIDDEN_TEXT")
    if any(names_many_tools(entry, checklist.items) for entry in resume.entries):
        notes.append("MANY_TOOLS")
    if not resume.entries:
        notes.append("DELETED")
    elif uses_ai and not in_run.can_send_to_ai:
        notes.append("DETAILS_LEFT")
    if not resume.entries:
        state = "NOT_READ"  # nothing to judge it by, so a person looks, also without AI
    elif not uses_ai:
        state = "CODE"
    else:
        state = "WAITING" if in_run.can_send_to_ai else "NOT_READ"
    return ResumeResult(
        resume=in_run,
        fit=fits[resume.id],
        state=state,
        marks=tuple(code_marks(checklist, resume, settings).values()),
        notes=tuple(notes),
    )


def _check_ai(store: RunStore, job: JobRecord, run: Fields) -> Step:
    """One made-up resume per step. No student is read until every answer is right."""
    place, known = job.progress["next"], known_resumes()
    if place >= len(known):
        return Step.next("READING", {"next": 0, "failed": 0})
    if _is_too_old(run):
        return _go_on_without_ai(store, job, run)
    try:
        wrong = wrong_answers(get_gateway(), known[place], run["_id"])
    except (AiOff, SettingMissing) as error:
        logger.warning("Run %s: AI is not available: %s", run["_id"], error)
        return _go_on_without_ai(store, job, run)
    except TryLater as error:
        raise wait_for(error) from None
    except ModelFailed:
        raise PostponeJob(MODEL_DOWN_S, "AI_DOWN") from None
    except BadAnswer:
        wrong = [f"{known[place].id}: no usable answer"]
    if wrong:
        logger.error("Run %s paused, the AI gave wrong answers: %s", run["_id"], "; ".join(wrong))
        raise PostponeJob(CHECK_AGAIN_S, "AI_CHECK_FAILED")
    return Step.next("CHECKING", {"next": place + 1, "failed": 0})


def _read(store: RunStore, job: JobRecord, run: Fields) -> Step:
    place, failed = job.progress["next"], job.progress["failed"]
    resume_id = store.queued(run["_id"], "readQueue", place)
    if resume_id is None or _is_too_old(run):
        return Step.next("RANKING", {})
    record = store.student_with_resume(run["_id"], resume_id)
    if record is None:
        return Step.next("READING", {"next": place + 1, "failed": failed})

    checklist, settings = checklist_of(run), settings_of(run)
    versions = [result.resume.version_id for result in record.resumes]
    entries = read_entries(get_database(), versions, added_skills_of(run))
    before = next(r for r in record.resumes if r.resume.resume_id == resume_id)
    own = entries.get(before.resume.version_id, ())
    try:
        after = read_one(job, run, record, before, own, checklist, settings)
    except (AiOff, SettingMissing) as error:
        logger.warning("Run %s: AI is not available: %s", run["_id"], error)
        if place == 0:
            return _go_on_without_ai(store, job, run)
        return Step.next("RANKING", {})  # the rest stays unread, which the results say

    changed = record.model_copy(
        update={"resumes": tuple(after if r is before else r for r in record.resumes)}
    )
    ranked = rank_records(checklist, [changed], entries, settings, "SCORE", is_final=False)
    store.save_students(job, ranked)
    is_failure = "READING_FAILED" in after.notes
    return Step.next("READING", {"next": place + 1, "failed": failed + 1 if is_failure else 0})


def read_one(
    job: JobRecord,
    run: Fields,
    record: StudentRecord,
    before: ResumeResult,
    entries: tuple[ProofItem, ...],
    checklist: Checklist,
    settings: Settings,
) -> ResumeResult:
    resume = _resume_to_read(record, before.resume, entries)
    if resume is None:
        return _not_read(before, "DELETED")
    try:
        reading, marks = read_and_mark(
            get_gateway(), resume, checklist.items, settings, run_id=run["_id"]
        )
    except TryLater as error:
        raise wait_for(error) from None
    except ModelFailed:
        if job.attempts < MAX_ATTEMPTS:
            raise JobError("AI_FAILED", "The AI model did not answer") from None
        if job.progress["failed"] >= FAILURES_IN_A_ROW:
            raise PostponeJob(MODEL_DOWN_S, "AI_DOWN") from None
        return _not_read(before, "READING_FAILED")
    except BadAnswer:
        return _not_read(before, "READING_FAILED")
    except Refused as error:
        logger.warning("Run %s: a resume was not sent: %s", run["_id"], error.reason)
        return _not_read(before, "DETAILS_LEFT")
    notes: tuple[Note, ...] = (
        (*before.notes, "MESSAGE_TO_READER") if reading.has_order else before.notes
    )
    read = {"state": "READ", "marks": tuple(marks.values()), "notes": notes}
    return before.model_copy(update=read)


def _not_read(before: ResumeResult, note: Note) -> ResumeResult:
    """Keeps the marks from code. The student goes to Needs a look, never to the bottom."""
    return before.model_copy(update={"state": "NOT_READ", "notes": (*before.notes, note)})


def _resume_to_read(
    record: StudentRecord, resume: ResumeInRun, entries: tuple[ProofItem, ...]
) -> ResumeToRead | None:
    name = read_name(get_database(), record.student_id)
    if name is None or not entries:
        return None
    return ResumeToRead(resume.resume_id, name, entries, resume.can_send_to_ai)


def wait_for(error: TryLater) -> PostponeJob:
    seconds = (error.retry_at - datetime.now(UTC)).total_seconds()
    return PostponeJob(max(1.0, seconds), type(error).__name__)


def _go_on_without_ai(store: RunStore, job: JobRecord, run: Fields) -> Step:
    """No resume was read yet, so everyone can still be compared the same way."""
    records = [
        record.model_copy(update={"resumes": tuple(_by_code(r) for r in record.resumes)})
        for record in store.students(run["_id"])
    ]
    store.save_students(job, records)
    store.update(job, run["_id"], {"usesAi": False})
    return Step.next("RANKING", {})


def _by_code(result: ResumeResult) -> ResumeResult:
    if "DELETED" in result.notes:
        return result
    notes = tuple(note for note in result.notes if note != "DETAILS_LEFT")
    return result.model_copy(update={"state": "CODE", "notes": notes})


def _rank(store: RunStore, job: JobRecord, run: Fields) -> Step:
    checklist, settings, uses_ai = checklist_of(run), settings_of(run), run["usesAi"]
    records = store.students(run["_id"])
    if len(records) != run["students"]:
        raise JobError("STUDENTS_MISSING", "Some students have no result. Start the run again")
    versions = [r.resume.version_id for record in records for r in record.resumes]
    entries = read_entries(get_database(), versions, added_skills_of(run))
    ranked = rank_records(checklist, records, entries, settings, order_of(uses_ai), is_final=True)
    store.save_students(job, ranked)
    proof_for = [
        record.student_id
        for record in ranked
        if (record.position and record.position <= settings.read.proof_for)
        or record.group == "NEEDS_LOOK"
    ]
    changes = {
        **count_results(ranked),
        "proofQueue": proof_for if uses_ai else [],
        "warnings": reading_warnings(ranked, store.earlier_readings(run["_id"])),
        "readingStats": reading_stats(ranked),
        "applicants": [],  # facts about students are not kept longer than needed
    }
    store.finish(job, run["_id"], changes)
    return Step.next("PROVING", {"next": 0}) if uses_ai and proof_for else Step.finish()


def _prove(store: RunStore, job: JobRecord, run: Fields) -> Step:
    place = job.progress["next"]
    student_id = store.queued(run["_id"], "proofQueue", place)
    if student_id is None or _is_too_old(run):
        return Step.finish()
    record = store.student(run["_id"], student_id)
    if record:
        store.save_students(job, [with_proof(run, record)])
    return Step.next("PROVING", {"next": place + 1})


def with_proof(run: Fields, record: StudentRecord) -> StudentRecord:
    chosen = next((r for r in record.resumes if r.resume.resume_id == record.resume_id), None)
    if chosen is None or chosen.state != "READ":
        return record
    shown = {mark.item_id for mark in record.marks if mark.mark > 0}
    items = [item for item in checklist_of(run).items if item.id in shown]
    version_id = chosen.resume.version_id
    entries = read_entries(get_database(), [version_id], added_skills_of(run)).get(version_id, ())
    resume = _resume_to_read(record, chosen.resume, entries)
    if resume is None:
        return record
    try:
        proof = pick_proof(get_gateway(), resume, items, run_id=run["_id"])
    except TryLater as error:
        raise wait_for(error) from None
    except GatewayError as error:
        # The mark stands and keeps the entry that code found, if any.
        logger.warning("Run %s: no proof picked: %s", run["_id"], type(error).__name__)
        return record
    marks = tuple(_proved(mark, proof) for mark in record.marks)
    resumes = tuple(
        r.model_copy(update={"marks": marks}) if r is chosen else r for r in record.resumes
    )
    return record.model_copy(update={"marks": marks, "resumes": resumes})


def _proved(mark: ItemMark, proof: dict[str, str]) -> ItemMark:
    return mark.model_copy(update={"proof_item_id": proof.get(mark.item_id, mark.proof_item_id)})


def checklist_of(run: Fields) -> Checklist:
    checklist = read_checklist(get_database(), run["jobId"], run["checklistVersion"])
    if checklist is None:
        raise JobError("NO_CHECKLIST", "Approve the checklist first", can_retry=False)
    return checklist


def settings_of(run: Fields) -> Settings:
    return Settings.model_validate(run["settings"])


def added_skills_of(run: Fields) -> AddedSkills:
    return AddedSkills.model_validate(run.get("addedSkills", {}))


def order_of(uses_ai: bool) -> Order:
    return "SCORE" if uses_ai else "FIT"


def _is_too_old(run: Fields) -> bool:
    # MongoDB gives times without a zone. They are in UTC.
    return datetime.now(UTC) - run["startedAt"].replace(tzinfo=UTC) > MAX_AGE
