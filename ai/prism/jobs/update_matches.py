"""Puts resumes that came after a run into the results of open jobs.

Spec: buildPlan.md section 11.6.
Each step takes one student of one job who has a resume in use that the job's latest finished run
does not know. It applies that run's own checklist, settings and skill list to that student alone.
Nothing about the other students changes except the numbers of their places.

    matches.update {"studentId"}   a student put another resume in use
    matches.update {"jobId"}       an officer opened a job
    resume.read, last stage        a resume was read
    run.match, last stage          resumes that came while the run was at work

A published result never changes by itself. The new one waits in `runUpdates` for the officer.
Whatever is missing by now (the resume, the student, the run) is left out, not an error.
"""

import logging
from typing import Any

from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.engine.groups import Candidate, core_used, positions
from prism.engine.match import Resume, measure, resume_fits
from prism.engine.run_results import Entries, rank_records
from prism.gateway.errors import AiOff, SettingMissing
from prism.jobs.match_run import (
    added_skills_of,
    checklist_of,
    first_result,
    match_run_step,
    order_of,
    read_one,
    settings_of,
    to_student,
    with_proof,
)
from prism.jobs.queue import JobRecord
from prism.jobs.runner import JobError, Step
from prism.models.checklist import Checklist
from prism.models.run_record import Applicant, ResumeInRun, ResumeResult, StudentRecord
from prism.models.settings import Settings
from prism.retrieval.match_vectors import embed_job
from prism.store.database import get_database
from prism.store.run_inputs import read_applicants_for_run, read_entries, read_match_vectors
from prism.store.runs import RunGoneError, RunStore

STAGE = "MATCHING"
PROVED_GROUPS = ("STRONG", "GOOD", "NEEDS_LOOK")  # the ones an officer opens first

type Fields = dict[str, Any]

logger = logging.getLogger(__name__)


def update_matches_step(job: JobRecord) -> Step:
    return update_matches(
        job, job_id=job.payload.get("jobId"), student_id=job.payload.get("studentId")
    )


def match_run_and_later_resumes(job: JobRecord) -> Step:
    """`run.match`. A resume that came while the run was at work is not in it yet."""
    if job.stage != STAGE:
        step = match_run_step(job)
        return Step.next(STAGE, {}) if step.is_done else step
    run = RunStore(get_database()).find(job.payload["runId"])
    return update_matches(job, job_id=run["jobId"]) if run else Step.finish()


def update_matches(
    job: JobRecord, *, job_id: str | None = None, student_id: str | None = None
) -> Step:
    """One student of one job, then the next. Finishes when nobody is left."""
    store = RunStore(get_database())
    found = _next_student(store, job_id, student_id, tuple(job.progress.get("after", ("", ""))))
    if found is None:
        return Step.finish()
    run, applicant = found
    # `failed` is what read_one looks at to see whether the model is down.
    job = job.model_copy(update={"progress": {"failed": 0, **job.progress}})
    failed = 0
    try:
        record = _match(store, job, run, applicant)
        _save(store, job, run, applicant, record)
        if any("READING_FAILED" in result.notes for result in record.resumes):
            failed = job.progress["failed"] + 1
    except RunGoneError:
        logger.info("Run %s was deleted before a new resume was added", run["_id"])
    except JobError as error:
        if error.can_retry:
            raise
        logger.warning("Run %s: a new resume was not added: %s", run["_id"], error.code)
    after = [run["jobId"], applicant.student_id]
    return Step.next(STAGE, {**job.progress, "after": after, "failed": failed})


def _next_student(
    store: RunStore, job_id: str | None, student_id: str | None, after: tuple[str, ...]
) -> tuple[Fields, Applicant] | None:
    """In the order of job and student, so a step that runs again finds the same one."""
    applicants, _ = read_applicants_for_run(get_database(), student_id)
    for run in store.latest_of_open_jobs(job_id):
        waiting = [a for a in applicants if (run["jobId"], a.student_id) > after]
        known = store.known_versions(run, student_id) if waiting else {}
        for applicant in waiting:
            in_use = {resume.version_id for resume in applicant.resumes}
            if not in_use <= known.get(applicant.student_id, set()):
                return run, applicant
    return None


def _match(store: RunStore, job: JobRecord, run: Fields, applicant: Applicant) -> StudentRecord:
    checklist, settings = checklist_of(run), settings_of(run)
    facts = StudentFacts(cgpa=applicant.cgpa, branch=applicant.branch, batch=applicant.batch)
    rules = check_rules(checklist.rules, facts)
    record = StudentRecord(
        run_id=run["_id"],
        job_id=run["jobId"],
        student_id=applicant.student_id,
        eligible=eligibility(rules),
        rules=rules,
        group="NOT_ELIGIBLE",  # until rank_records says otherwise
    )
    if record.eligible == "NOT_ELIGIBLE":
        return record
    versions = [resume.version_id for resume in applicant.resumes]
    entries = read_entries(get_database(), versions, added_skills_of(run))
    results = _first_results(store, run, applicant, checklist, settings)
    record = record.model_copy(update={"resumes": results})
    if run["usesAi"]:
        read = tuple(
            _read(job, run, record, result, entries, checklist, settings) for result in results
        )
        record = record.model_copy(update={"resumes": read})
    order = order_of(run["usesAi"])
    (ranked,) = rank_records(checklist, [record], entries, settings, order, is_final=True)
    is_proved = run["usesAi"] and ranked.group in PROVED_GROUPS
    return with_proof(run, ranked) if is_proved else ranked


def _first_results(
    store: RunStore, run: Fields, applicant: Applicant, checklist: Checklist, settings: Settings
) -> tuple[ResumeResult, ...]:
    """Fit and the marks from code. A resume that the run knows keeps what it has.

    Fit says how a resume compares with the others in its run, so one resume alone has none. The
    run's resumes are measured again together with the new one, and only the new one's fit is
    used: exactly what a run with this resume in it would give. The others keep their fits, which
    were compared with an average without it. One resume moves that average very little.
    """
    records = store.students(run["_id"])
    before = store.current(run, applicant.student_id)
    known = {r.resume.version_id: r for r in before.resumes} if before else {}
    others = [
        Applicant(student_id=r.student_id, resumes=tuple(result.resume for result in r.resumes))
        for r in records
        if r.student_id != applicant.student_id and r.resumes
    ]
    everyone = [applicant, *others]
    versions = [resume.version_id for one in everyone for resume in one.resumes]
    entries = read_entries(get_database(), versions, added_skills_of(run))
    vectors = read_match_vectors(get_database(), versions)
    # A resume deleted since the run has no text left to compare with.
    resumes = [
        resume
        for one in everyone
        for resume in to_student(one, entries, vectors).resumes
        if resume.entries
    ]
    fits = _fits(checklist, resumes, settings)
    own = {resume.id: resume for resume in to_student(applicant, entries, vectors).resumes}
    return tuple(
        known.get(in_run.version_id)
        or _first_result(in_run, own[in_run.resume_id], fits, checklist, settings, run["usesAi"])
        for in_run in applicant.resumes
    )


def _fits(checklist: Checklist, resumes: list[Resume], settings: Settings) -> dict[str, float]:
    signals = measure(embed_job(checklist), resumes)
    fits = resume_fits(checklist, resumes, signals, settings)
    return dict(zip((resume.id for resume in resumes), fits.tolist(), strict=True))


def _first_result(
    in_run: ResumeInRun,
    resume: Resume,
    fits: dict[str, float],
    checklist: Checklist,
    settings: Settings,
    uses_ai: bool,
) -> ResumeResult:
    # Deleted a moment ago: _save finds that out and saves nothing.
    known = {resume.id: fits.get(resume.id, 0.0)}
    return first_result(in_run, resume, known, checklist, settings, uses_ai)


def _read(
    job: JobRecord,
    run: Fields,
    record: StudentRecord,
    result: ResumeResult,
    entries: Entries,
    checklist: Checklist,
    settings: Settings,
) -> ResumeResult:
    """Every new resume of the student in one step. A repeated step reuses the saved answers."""
    if result.state != "WAITING":
        return result
    own = entries.get(result.resume.version_id, ())
    try:
        return read_one(job, run, record, result, own, checklist, settings)
    except (AiOff, SettingMissing) as error:
        # The others were read by AI, so marks from code alone would not be fair to compare.
        logger.warning("Run %s: AI is not available: %s", run["_id"], error)
        return result.model_copy(update={"state": "NOT_READ"})


def _save(
    store: RunStore, job: JobRecord, run: Fields, applicant: Applicant, record: StudentRecord
) -> None:
    checklist, settings, order = checklist_of(run), settings_of(run), order_of(run["usesAi"])

    def place(records: list[StudentRecord]) -> dict[str, int]:
        candidates = [
            Candidate(
                id=r.student_id,
                group=r.group,
                score=r.score,
                core_used=core_used(
                    checklist.items, {mark.item_id: mark for mark in r.marks}, settings.groups
                ),
                fit=r.fit,
            )
            for r in records
            if r.fit is not None
        ]
        return positions(candidates, order)

    versions = [resume.version_id for resume in applicant.resumes]
    if not store.save_later_student(job, record, versions, place):
        logger.info("Run %s: a resume changed while it was matched", run["_id"])
