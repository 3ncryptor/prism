"""Puts resumes that came after a run into the results of open jobs.

Spec: buildPlan.md section 11.6.
Each step takes one student of one job who has a resume in use that the job's latest finished run
does not know, or that AI has read since. It applies that run's own checklist, settings and skill
list to that student alone. Nothing about the other students changes except the numbers of their
places.

    matches.update {"studentId"}   a student put another resume in use
    matches.update {"jobId"}       an officer opened a job
    resume.read, last stage        a resume was read
    run.match, last stages         resumes that came while the run was at work, and those that AI
                                   has read since

A published result never changes by itself. The new one waits in `runUpdates` for the officer.
Whatever is missing by now (the resume, the student, the run) is left out, not an error.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.engine.groups import Candidate, core_used, positions
from prism.engine.match import Resume, measure, resume_fits
from prism.engine.run_results import rank_records
from prism.jobs.match_run import (
    checklist_of,
    entries_of,
    first_result,
    match_run_step,
    order_of,
    settings_of,
    to_student,
)
from prism.jobs.queue import JobRecord
from prism.jobs.read_work import read_missed_resumes
from prism.jobs.runner import JobError, Step
from prism.models.checklist import Checklist
from prism.models.run_record import (
    Applicant,
    ReadState,
    ResumeInRun,
    ResumeResult,
    StudentRecord,
)
from prism.models.settings import Settings
from prism.retrieval.match_vectors import embed_job
from prism.store.database import get_database
from prism.store.run_inputs import read_applicants_for_run, read_match_vectors
from prism.store.runs import RunGoneError, RunStore

STAGE = "MATCHING"
CATCHING_UP = "CATCHING_UP"
MAX_AGE = timedelta(days=3)  # a run that waits for the daily limit goes on the next day

type Fields = dict[str, Any]

logger = logging.getLogger(__name__)


def update_matches_step(job: JobRecord) -> Step:
    return update_matches(
        job, job_id=job.payload.get("jobId"), student_id=job.payload.get("studentId")
    )


def match_run_and_later_resumes(job: JobRecord) -> Step:
    """`run.match`. The results are ready after the first stages. What follows only adds to them:
    resumes that came while the run was at work, then those that AI had not read yet."""
    if job.stage not in (STAGE, CATCHING_UP):
        step = match_run_step(job)
        return Step.next(STAGE, {"thenRead": True}) if step.is_done else step
    run = RunStore(get_database()).find(job.payload["runId"])
    if run is None or run["status"] != "DONE":
        return Step.finish()
    if job.stage == CATCHING_UP:
        return _catch_up(job, run)
    step = update_matches(job, job_id=run["jobId"])
    if step.is_done and job.progress.get("thenRead"):
        return Step.next(CATCHING_UP, {"read": 0})
    return step


def _catch_up(job: JobRecord, run: Fields) -> Step:
    """A few resumes per step. Their results follow when none is left, or before a wait."""
    batch, wait = read_missed_resumes()
    is_new = batch == "SOME" or job.progress["read"] > 0
    if batch != "SOME" or _is_too_old(run):
        return Step.next(STAGE, {"thenRead": False}) if is_new else Step.finish()
    if wait is None:
        return Step.next(CATCHING_UP, {"read": job.progress["read"] + 1})
    if job.progress["read"] > 0:
        return Step.next(STAGE, {"thenRead": True})
    raise wait


def _is_too_old(run: Fields) -> bool:
    # MongoDB gives times without a zone. They are in UTC.
    return datetime.now(UTC) - run["startedAt"].replace(tzinfo=UTC) > MAX_AGE


def update_matches(
    job: JobRecord, *, job_id: str | None = None, student_id: str | None = None
) -> Step:
    """One student of one job, then the next. Finishes when nobody is left."""
    store = RunStore(get_database())
    found = _next_student(store, job_id, student_id, tuple(job.progress.get("after", ("", ""))))
    if found is None:
        return Step.finish()
    run, applicant = found
    try:
        record = _match(store, run, applicant)
        _save(store, job, run, applicant, record)
    except RunGoneError:
        logger.info("Run %s was deleted before a new resume was added", run["_id"])
    except JobError as error:
        if error.can_retry:
            raise
        logger.warning("Run %s: a new resume was not added: %s", run["_id"], error.code)
    after = [run["jobId"], applicant.student_id]
    return Step.next(STAGE, {**job.progress, "after": after})


def _next_student(
    store: RunStore, job_id: str | None, student_id: str | None, after: tuple[str, ...]
) -> tuple[Fields, Applicant] | None:
    """In the order of job and student, so a step that runs again finds the same one."""
    applicants, _ = read_applicants_for_run(get_database(), student_id)
    for run in store.latest_of_open_jobs(job_id):
        waiting = [a for a in applicants if (run["jobId"], a.student_id) > after]
        known = store.known_versions(run, student_id) if waiting else {}
        for applicant in waiting:
            if _has_news(applicant, known.get(applicant.student_id)):
                return run, applicant
    return None


def _has_news(applicant: Applicant, known: dict[str, ReadState] | None) -> bool:
    """`known` has the resumes the run measured. None for one it never saw or that a rule shut
    out: then the rules are checked again."""
    states = known or {}
    return any(
        resume.version_id not in states
        or (states[resume.version_id] == "WAITING" and resume.ai_reading is not None)
        for resume in applicant.resumes
    )


def _match(store: RunStore, run: Fields, applicant: Applicant) -> StudentRecord:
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
    results = _results(store, run, applicant, checklist, settings)
    record = record.model_copy(update={"resumes": results})
    entries = entries_of(run, [resume.version_id for resume in applicant.resumes])
    order = order_of(run["usesAi"])
    (ranked,) = rank_records(checklist, [record], entries, settings, order, is_final=True)
    return ranked


def _results(
    store: RunStore, run: Fields, applicant: Applicant, checklist: Checklist, settings: Settings
) -> tuple[ResumeResult, ...]:
    """Fit and marks. A resume that the run knows keeps its fit, and its marks unless AI has read
    it since."""
    before = store.current(run, applicant.student_id)
    known = {r.resume.version_id: r for r in before.resumes} if before else {}
    if all(resume.version_id in known for resume in applicant.resumes):
        own = _own_resumes(run, applicant)
        fits = {result.resume.resume_id: result.fit for result in known.values()}
    else:
        own, fits = _measure_again(store, run, applicant, checklist, settings)
    return tuple(
        _result(
            known.get(in_run.version_id),
            in_run,
            own[in_run.resume_id],
            fits,
            checklist,
            settings,
            run["usesAi"],
        )
        for in_run in applicant.resumes
    )


def _own_resumes(run: Fields, applicant: Applicant) -> dict[str, Resume]:
    versions = [resume.version_id for resume in applicant.resumes]
    vectors = read_match_vectors(get_database(), versions)
    student = to_student(applicant, entries_of(run, versions), vectors)
    return {resume.id: resume for resume in student.resumes}


def _measure_again(
    store: RunStore, run: Fields, applicant: Applicant, checklist: Checklist, settings: Settings
) -> tuple[dict[str, Resume], dict[str, float]]:
    """The student's resumes, and the fit of every resume.

    Fit says how a resume compares with the others in its run, so one resume alone has none. The
    run's resumes are measured again together with the new one, and only the new one's fit is
    used: exactly what a run with this resume in it would give. The others keep their fits, which
    were compared with an average without it. One resume moves that average very little.
    """
    others = [
        Applicant(student_id=r.student_id, resumes=tuple(result.resume for result in r.resumes))
        for r in store.students(run["_id"])
        if r.student_id != applicant.student_id and r.resumes
    ]
    everyone = [applicant, *others]
    versions = [resume.version_id for one in everyone for resume in one.resumes]
    entries, vectors = entries_of(run, versions), read_match_vectors(get_database(), versions)
    students = [to_student(one, entries, vectors) for one in everyone]
    # A resume deleted since the run has no text left to compare with.
    resumes = [resume for student in students for resume in student.resumes if resume.entries]
    own = {resume.id: resume for resume in students[0].resumes}
    return own, _fits(checklist, resumes, settings)


def _fits(checklist: Checklist, resumes: list[Resume], settings: Settings) -> dict[str, float]:
    signals = measure(embed_job(checklist), resumes)
    fits = resume_fits(checklist, resumes, signals, settings)
    return dict(zip((resume.id for resume in resumes), fits.tolist(), strict=True))


def _result(
    before: ResumeResult | None,
    in_run: ResumeInRun,
    resume: Resume,
    fits: dict[str, float],
    checklist: Checklist,
    settings: Settings,
    uses_ai: bool,
) -> ResumeResult:
    if before and (before.state != "WAITING" or in_run.ai_reading is None):
        return before
    # Without a fit it was deleted a moment ago: _save finds that out and saves nothing.
    fit = before.fit if before else fits.get(resume.id, 0.0)
    return first_result(in_run, resume, {resume.id: fit}, checklist, settings, uses_ai)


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
