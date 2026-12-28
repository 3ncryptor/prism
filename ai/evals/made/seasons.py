"""Two made-up placement seasons with outcomes, for Insights. Spec: buildPlan.md section 8.6.

Four real causes are planted and written to a separate file, so a test can check whether Insights
finds them. Totals are counted from the rows, so they always add up.
"""

from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, timedelta
from random import Random
from typing import Any

from evals.made.people import BRANCHES, COMPANIES
from evals.made.season_people import (
    SeasonJob,
    SeasonPlan,
    SeasonStudent,
    make_jobs,
    make_students,
)

LAST = SeasonPlan(
    2027, {"CSE": 235, "IT": 125, "ECE": 90, "ME": 40}, usual_cutoff=6.0, high_cutoff_jobs=1
)
THIS = SeasonPlan(
    2028,
    {"CSE": 190, "IT": 100, "ECE": 140, "ME": 70},
    usual_cutoff=6.5,
    high_cutoff_jobs=9,
    test_pass={"ECE": 0.36},
)
_TEST_PASS = 0.76
_NO_PROOF_PENALTY = 0.34  # a core skill that is only listed
_REASON_RECORDED = 0.75

# The first thing that stopped a student who is on no shortlist, checked in this order.
LEFT_BEHIND = ("NO_RESUME", "NO_CUTOFF_MET", "RANKED_BELOW", "NEEDS_A_LOOK", "ONLY_LISTED")
CORE_MISSING = "CORE_MISSING"

CAUSES = [
    {
        "id": "ece-test",
        "kind": "rate",
        "text": "ECE students fail the company test far more often in 2028 than in 2027. "
        "Other branches don't.",
        "where": {"season": 2028, "branch": "ECE", "stoppedBy": "TEST"},
    },
    {
        "id": "batch-mix",
        "kind": "mix",
        "text": "The 2028 batch has fewer CSE and IT students and more ECE and ME students.",
        "where": {"season": 2028, "branches": ["CSE", "IT"]},
    },
    {
        "id": "high-cutoffs",
        "kind": "rate",
        "text": "CGPA cutoffs went up: 6.5 instead of 6 for most jobs, and 8 for nine jobs "
        "instead of one. More students never meet a cutoff.",
        "where": {"season": 2028, "leftBehind": "NO_CUTOFF_MET"},
    },
    {
        "id": "listed-core-skill",
        "kind": "rate",
        "text": "In both seasons, students who only list a core skill are stopped by the test "
        "more often.",
        "where": {"seasons": [2027, 2028], "stoppedBy": "TEST"},
    },
]
NOT_CAUSES = [
    {
        "text": "CGPA has no effect on passing the test: the generator never looks at it.",
        "fact": "cgpa",
    },
]


@dataclass(frozen=True)
class Result:
    student: SeasonStudent
    group: str
    score: int


def make_seasons(seed: int) -> dict[str, Any]:
    """File name to content."""
    files: dict[str, Any] = {}
    for plan in (LAST, THIS):
        files[f"season-{plan.year}.json"] = _season(Random(f"{seed}:season-{plan.year}"), plan)
    files["causes.json"] = {"planted": CAUSES, "notCauses": NOT_CAUSES}
    return files


def _season(rng: Random, plan: SeasonPlan) -> dict[str, Any]:
    students, jobs = make_students(rng, plan), make_jobs(rng, plan)
    placed: set[str] = set()
    results: list[dict[str, Any]] = []
    shortlists: list[dict[str, Any]] = []
    for job in jobs:
        available = [s for s in students if s.id not in placed and _is_ready(s, job.uploaded_on)]
        eligible = [s for s in available if _meets_cutoff(s, job)]
        ranked = sorted(
            (_result(rng, student, job) for student in eligible),
            key=lambda r: (-r.score, r.student.id),
        )
        good = [r for r in ranked if r.group in ("STRONG", "GOOD")]
        sent = [_outcome(rng, plan, job, r) for r in good[: job.to_send]]
        _fill_openings(rng, job, sent)
        placed |= {row["studentId"] for row in sent if row["stage"] == "ACCEPTED"}
        shortlists += sent
        results.append(
            {
                "jobId": job.id,
                "columns": ["studentId", "group", "score"],
                "rows": [[r.student.id, r.group, r.score] for r in ranked],
                "notEligible": [s.id for s in available if not _meets_cutoff(s, job)],
            }
        )
    season = {
        "season": plan.year,
        "companies": [{"id": f"c{n}", "name": name} for n, name in enumerate(COMPANIES, 1)],
        "students": [s.as_json() for s in students],
        "jobs": [job.as_json() for job in jobs],
        "results": results,
        "shortlists": shortlists,
    }
    return season | {"totals": _totals(students, results, shortlists, jobs)}


def _is_ready(student: SeasonStudent, day: date) -> bool:
    return student.resume_ready_on is not None and student.resume_ready_on <= day


def _meets_cutoff(student: SeasonStudent, job: SeasonJob) -> bool:
    """A missing CGPA is unknown, not a failure."""
    return student.cgpa is None or student.cgpa >= job.min_cgpa


def _result(rng: Random, student: SeasonStudent, job: SeasonJob) -> Result:
    marks = {"USED": rng.choice((0.8, 1.0)), "LISTED": 0.35}
    weights = [(skill, 2) for skill in job.core] + [(skill, 1) for skill in job.other]
    total = sum(weight * marks.get(student.skills.get(s, ""), 0) for s, weight in weights)
    score = round(100 * total / sum(weight for _, weight in weights))
    core_used = sum(student.skills.get(skill) == "USED" for skill in job.core)
    if student.cgpa is None:
        group = "NEEDS_A_LOOK"
    elif score >= 75 and core_used == len(job.core):
        group = "STRONG"
    elif score >= 50 and core_used >= len(job.core) - 1:
        group = "GOOD"
    else:
        group = "PARTIAL" if score >= 35 else "FEW"
    return Result(student, group, score)


def _outcome(rng: Random, plan: SeasonPlan, job: SeasonJob, result: Result) -> dict[str, Any]:
    student = result.student
    passes = plan.test_pass.get(student.branch, _TEST_PASS)
    if any(student.skills.get(skill) != "USED" for skill in job.core):
        passes -= _NO_PROOF_PENALTY
    stage, stopped_by = "SENT", None
    if rng.random() < 0.04:
        stopped_by = "WITHDREW"
    elif rng.random() >= passes:
        stopped_by = "TEST"
    else:
        stage = "INTERVIEWED"
        # Strong students do better in the interview, so Prism's groups mean something here.
        if rng.random() >= (0.62 if result.group == "STRONG" else 0.45):
            stopped_by = rng.choice(("INTERVIEW_DEPTH", "INTERVIEW_DEPTH", "COMMUNICATION"))
    interviewed = job.exported_on + timedelta(days=rng.randint(6, 12))
    return {
        "jobId": job.id,
        "studentId": student.id,
        "group": result.group,
        "score": result.score,
        "sentOn": job.exported_on.isoformat(),
        "stage": stage,
        "interviewedOn": interviewed.isoformat() if stage == "INTERVIEWED" else None,
        "offerOn": None,
        "stoppedBy": stopped_by,
        "reasonRecorded": stopped_by is not None and rng.random() < _REASON_RECORDED,
    }


def _fill_openings(rng: Random, job: SeasonJob, sent: list[dict[str, Any]]) -> None:
    """Offers go out in score order until the openings are full."""
    offers = 0
    for row in sent:
        if row["stoppedBy"] or row["stage"] != "INTERVIEWED":
            continue
        if offers == job.openings:
            row |= {"stoppedBy": "ROLE_FILLED", "reasonRecorded": True}
            continue
        offers += 1
        offered = date.fromisoformat(row["interviewedOn"]) + timedelta(days=rng.randint(2, 6))
        row |= {
            "stage": "ACCEPTED" if rng.random() < 0.9 else "OFFER",
            "offerOn": offered.isoformat(),
        }


def _totals(
    students: list[SeasonStudent],
    results: list[dict[str, Any]],
    shortlists: list[dict[str, Any]],
    jobs: list[SeasonJob],
) -> dict[str, Any]:
    funnel = _funnel_sets(students, results, shortlists)
    stopped = [row for row in shortlists if row["stoppedBy"]]
    return {
        "funnel": {step: len(ids) for step, ids in funnel.items()},
        "byBranch": {
            branch: {
                step: sum(s.branch == branch and s.id in ids for s in students)
                for step, ids in funnel.items()
            }
            for branch in BRANCHES
        },
        "sent": len(shortlists),
        "offers": sum(row["offerOn"] is not None for row in shortlists),
        "stoppedBy": _counted(row["stoppedBy"] for row in stopped if row["reasonRecorded"]),
        "reasonMissing": sum(not row["reasonRecorded"] for row in stopped),
        "leftBehind": _counted(_left_behind(students, results, funnel, jobs)),
    }


def _funnel_sets(
    students: list[SeasonStudent], results: list[dict[str, Any]], shortlists: list[dict[str, Any]]
) -> dict[str, set[str]]:
    return {
        "students": {s.id for s in students},
        "resumeReady": {s.id for s in students if s.resume_ready_on},
        "eligible": {row[0] for result in results for row in result["rows"]},
        "shortlisted": {row["studentId"] for row in shortlists},
        "interviewed": {row["studentId"] for row in shortlists if row["interviewedOn"]},
        "placed": {row["studentId"] for row in shortlists if row["stage"] == "ACCEPTED"},
    }


def _left_behind(
    students: list[SeasonStudent],
    results: list[dict[str, Any]],
    funnel: dict[str, set[str]],
    jobs: list[SeasonJob],
) -> Iterable[str]:
    core = {job.id: job.core for job in jobs}
    for student in students:
        if student.id in funnel["shortlisted"]:
            continue
        own = [
            (score, group, result["jobId"])
            for result in results
            for student_id, group, score in result["rows"]
            if student_id == student.id
        ]
        groups = {group for _, group, _ in own}
        best_job = max(own)[2] if own else None
        missing = [s for s in core.get(best_job or "", ()) if student.skills.get(s) != "USED"]
        checks = (
            student.resume_ready_on is None,
            not own,
            bool(groups & {"STRONG", "GOOD"}),
            "NEEDS_A_LOOK" in groups,
            all(student.skills.get(skill) == "LISTED" for skill in missing),
        )
        yield next((n for n, true in zip(LEFT_BEHIND, checks, strict=True) if true), CORE_MISSING)


def _counted(values: Iterable[str]) -> dict[str, int]:
    return dict(sorted(Counter(values).items()))
