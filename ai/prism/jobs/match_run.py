"""The `run.match` job: every available student against one approved checklist.

Spec: buildPlan.md section 11.6. The web app creates the run and adds the job with the payload
{"runId": ...}. Every step can run twice.

Stage      What happens                                            Afterwards
(none)     students, resume versions, settings and skills          the run can't change any more
PLACING    rules, fit and marks from the saved readings            everyone has a first result
RANKING    groups and order; everyone is counted                   status DONE

No step calls the AI, so 500 students take seconds. AI read each resume after its upload
(read_work.py). When it has read fewer than half of them, marks come from code and the order is by
fit, so that everyone is measured the same way.
"""

from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import numpy as np

from prism.documents.added_skills import AddedSkills
from prism.engine.code_marks import marks_after_reading, names_many_tools
from prism.engine.eligibility import StudentFacts
from prism.engine.groups import Order
from prism.engine.match import Resume, Student, code_marks, place_by_fit
from prism.engine.reading_watch import reading_stats, reading_warnings
from prism.engine.run_results import Entries, rank_records
from prism.engine.tune import with_tuning
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord, LeaseLostError
from prism.jobs.runner import JobError, Step
from prism.judge.unnamed_skills import PROMPT as WORK_PROMPT
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run_record import (
    Applicant,
    Note,
    ReadState,
    ResumeInRun,
    ResumeResult,
    StudentRecord,
    count_results,
)
from prism.models.settings import Settings
from prism.models.tuning import Tuning
from prism.retrieval.embed import VECTOR_SIZE, Vectors
from prism.retrieval.match_vectors import embed_job
from prism.store.database import get_database
from prism.store.run_inputs import (
    read_applicants_for_run,
    read_checklist,
    read_entries,
    read_match_vectors,
    read_settings,
)
from prism.store.runs import RunGoneError, RunStore
from prism.store.skills import read_added_skills

ENOUGH_READ = 0.5  # of the resumes that AI may read

type Fields = dict[str, Any]


def match_run_step(job: JobRecord) -> Step:
    store = RunStore(get_database())
    run_id = job.payload["runId"]
    run = store.find(run_id)
    if run is None or run["status"] == "FAILED" or (job.stage is None and run["status"] == "DONE"):
        return Step.finish()
    stages = {
        None: _start,
        "PLACING": _place,
        "RANKING": _rank,
    }
    try:
        return stages[job.stage](store, job, run)
    except RunGoneError:
        return Step.finish()
    except LeaseLostError:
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
        "settings": _settings_for(run["jobId"]).model_dump(by_alias=True),
        "addedSkills": read_added_skills(database).model_dump(by_alias=True),
        "students": len(applicants),
        "resumes": sum(len(applicant.resumes) for applicant in applicants),
        "withoutResume": without_resume,
        "usesAi": _is_mostly_read(applicants),
        "prompts": [WORK_PROMPT],
        "error": None,
    }
    store.update(job, run["_id"], changes)
    return Step.next("PLACING", {})


def _settings_for(job_id: str) -> Settings:
    """The usual numbers, with those the team chose for this job (section 11.10)."""
    settings = read_settings(get_database())
    job = get_database()["jobs"].find_one({"_id": job_id}, {"tuning": 1})
    tuning = job and job.get("tuning")
    return with_tuning(settings, Tuning.model_validate(tuning)) if tuning else settings


def _is_mostly_read(applicants: Sequence[Applicant]) -> bool:
    can_send = [r for applicant in applicants for r in applicant.resumes if r.can_send_to_ai]
    read = sum(resume.ai_reading is not None for resume in can_send)
    return read > 0 and read >= ENOUGH_READ * len(can_send)


def _place(store: RunStore, job: JobRecord, run: Fields) -> Step:
    checklist, settings = checklist_of(run), settings_of(run)
    applicants = [Applicant.model_validate(a) for a in store.read_list(run["_id"], "applicants")]
    versions = [resume.version_id for a in applicants for resume in a.resumes]
    entries = entries_of(run, versions)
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
    return Step.next("RANKING", {})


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
    state, problem = _state_of(in_run, resume, uses_ai)
    notes: list[Note] = []
    if in_run.has_hidden_text:
        notes.append("HIDDEN_TEXT")
    if any(names_many_tools(entry, checklist.items) for entry in resume.entries):
        notes.append("MANY_TOOLS")
    if in_run.has_message:
        notes.append("MESSAGE_TO_READER")
    if problem:
        notes.append(problem)
    marks = (
        marks_after_reading(checklist.items, resume.entries, settings)
        if state == "READ"
        else code_marks(checklist, resume, settings)
    )
    return ResumeResult(
        resume=in_run,
        fit=fits[resume.id],
        state=state,
        marks=tuple(marks.values()),
        notes=tuple(notes),
    )


def _state_of(in_run: ResumeInRun, resume: Resume, uses_ai: bool) -> tuple[ReadState, Note | None]:
    if not resume.entries:
        return "NOT_READ", "DELETED"  # nothing to judge it by, so a person looks
    if not uses_ai:
        return "CODE", None
    if not in_run.can_send_to_ai or in_run.ai_reading == "REFUSED":
        return "NOT_READ", "DETAILS_LEFT"
    if in_run.ai_reading == "FAILED":
        return "NOT_READ", "READING_FAILED"
    return ("READ", None) if in_run.ai_reading else ("WAITING", None)


def _rank(store: RunStore, job: JobRecord, run: Fields) -> Step:
    checklist, settings, uses_ai = checklist_of(run), settings_of(run), run["usesAi"]
    records = store.students(run["_id"])
    if len(records) != run["students"]:
        raise JobError("STUDENTS_MISSING", "Some students have no result. Start the run again")
    versions = [r.resume.version_id for record in records for r in record.resumes]
    entries = entries_of(run, versions)
    ranked = rank_records(checklist, records, entries, settings, order_of(uses_ai), is_final=True)
    store.save_students(job, ranked)
    changes = {
        **count_results(ranked),
        "warnings": reading_warnings(ranked, store.earlier_readings(run["_id"])),
        "readingStats": reading_stats(ranked),
        "applicants": [],  # facts about students are not kept longer than needed
    }
    store.finish(job, run["_id"], changes)
    return Step.finish()


def checklist_of(run: Fields) -> Checklist:
    checklist = read_checklist(get_database(), run["jobId"], run["checklistVersion"])
    if checklist is None:
        raise JobError("NO_CHECKLIST", "Approve the checklist first", can_retry=False)
    return checklist


def settings_of(run: Fields) -> Settings:
    return Settings.model_validate(run["settings"])


def entries_of(run: Fields, versions: Sequence[str]) -> Entries:
    """What the AI found counts only when nearly everyone's resume was read."""
    added = AddedSkills.model_validate(run.get("addedSkills", {}))
    return read_entries(get_database(), versions, added, with_ai=run["usesAi"])


def order_of(uses_ai: bool) -> Order:
    return "SCORE" if uses_ai else "FIT"
