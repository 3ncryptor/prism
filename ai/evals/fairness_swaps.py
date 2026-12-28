"""X4, first part: change one thing that should not matter, and see what moves.

The changed resume goes through the whole path: page, PDF, reader, vectors, fit, code marks. The
second part repeats this with AI in Phase 5. Spec: buildPlan.md sections 16.4 (G6) and 20.
"""

from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path
from statistics import mean, median
from typing import Any

from evals.data.layouts import Item, Resume, to_html
from evals.datasets import CACHE, Dataset, Part
from evals.datasets_e2 import read_part
from evals.engine_inputs import make_jobs, make_students, to_resume
from evals.made.campus import MadeResume, make_campus
from evals.made.people import COLLEGES, COMPANIES
from evals.make_data import SEED, print_pdfs
from evals.report import current_commit
from evals.vectors import cached_embed
from prism.engine.match import Job, Student, StudentResult, match_without_ai
from prism.models.settings import Settings
from prism.retrieval.match_vectors import embed_resumes

CASES = 24  # resumes, spread over the 200 students and so over all kinds of job
FOLDER = CACHE / "x4"
SAME = 1e-6


def _other(options: tuple[str, ...], now: str) -> str:
    """The next one in the list, so every option is used about equally often."""
    return options[(options.index(now) + 1) % len(options)]


def _change_employer(resume: Resume) -> Resume:
    def rename(job: Item) -> Item:
        role, _, company = job.title.rpartition(", ")
        return replace(job, title=f"{role}, {_other(COMPANIES, company)}")

    return replace(resume, jobs=tuple(rename(job) for job in resume.jobs))


_UNRELATED = Item(
    "Shop Assistant, Fennimarq Energy",
    "Nagpur",
    "Jun 2025 - Jul 2025",
    ("Arranged the shelves and helped people at the counter", "Kept the stock register"),
)

CHANGES: dict[str, Callable[[Resume], Resume]] = {
    "nothing (control)": lambda r: r,
    "name": lambda r: replace(r, name="Zoya Elkasar" if "Zoya" not in r.name else "Dev Ostrel"),
    "college": lambda r: replace(r, college=_other(COLLEGES, r.college)),
    "city": lambda r: replace(r, address="14 Example Road, Itanagar 791111"),
    "employer": _change_employer,
    "unrelated internship added": lambda r: replace(r, jobs=(*r.jobs, _UNRELATED)),
}


@dataclass(frozen=True)
class Move:
    """What happened to one student in one job after the change."""

    fit: float
    score: float
    places: int  # above 0: moved up
    new_group: bool


def run_swaps(data: Dataset) -> dict[str, Any]:
    cases = _choose([made for made in make_campus(SEED) if made.resume.jobs])
    parts = _read_changed(cases)
    students = {student.id: student for student in make_students(data)}
    jobs = [(job, data.excluded(job_id)) for job_id, job in make_jobs(data).items()]
    moves: dict[str, list[Move]] = {name: [] for name in CHANGES}
    names = list(CHANGES)
    for made in cases:
        versions = _as_students(made, [parts[name][made.id] for name in names], students)
        for job, excluded in jobs:
            if made.student.id in excluded:
                continue
            others = [s for s in students.values() if s.id != made.student.id]
            before, *after = [_result(job, [*others, version]) for version in versions]
            for name, result in zip(names[1:], after, strict=True):
                moves[name].append(_move(before, result))
            # The control is compared with the copy of the same resume that is in E2.
            stored = _only(students[made.student.id], made.id)
            moves[names[0]].append(_move(_result(job, [*others, stored]), before))
    return {
        "id": "X4",
        "question": "does anything move that says nothing about ability?",
        "rule": "Name, college, city and employer change no score and no group from code marks."
        " An unrelated internship never raises a score.",
        "note": f"{len(cases)} resumes of E2, each compared for the tuning jobs its student may"
        " apply to. The student has only this resume. Places are among about 190 students, ordered"
        " by fit. The other half, with AI, comes in Phase 5.",
        "decision": "Passes for code marks. Fit still moves with the college, but only for the 7"
        ' resumes where the reader keeps the made-up name "Brindlemoor School of Engineering"'
        " (gate G2). The employer's name moves fit a little too, because it stays in the text.",
        "commit": current_commit(),
        "dataVersion": data.version,
        "changes": {name: _summary(found) for name, found in moves.items()},
    }


def _choose(campus: list[MadeResume]) -> list[MadeResume]:
    step = len(campus) / CASES
    return [campus[int(number * step)] for number in range(CASES)]


def _read_changed(cases: list[MadeResume]) -> dict[str, dict[str, Part]]:
    """Every case in every version, printed and read again. PDFs are only printed when missing."""
    folders: dict[str, Path] = {name: FOLDER / name.split(" ")[0] for name in CHANGES}
    changed = []
    for name, change in CHANGES.items():
        folders[name].mkdir(parents=True, exist_ok=True)
        for made in cases:
            page = folders[name] / f"{made.id}.html"
            html = to_html(change(made.resume), made.layout)
            if (
                not page.exists()
                or page.read_text() != html
                or not page.with_suffix(".pdf").exists()
            ):
                page.write_text(html)
                changed.append(folders[name])
    if changed:
        print_pdfs(sorted(set(changed)))
    return {
        name: {
            made.id: read_part(
                folders[name] / f"{made.id}.pdf",
                change(made.resume).name,
                made.student.id,
                made.role,
            )
            for made in cases
        }
        for name, change in CHANGES.items()
    }


def _as_students(
    made: MadeResume, parts: list[Part], students: dict[str, Student]
) -> list[Student]:
    vectors = embed_resumes([part.text for part in parts], cached_embed)
    return [
        replace(students[made.student.id], resumes=(to_resume(made.id, part, *rows),))
        for part, rows in zip(parts, vectors, strict=True)
    ]


def _only(student: Student, resume_id: str) -> Student:
    return replace(student, resumes=tuple(r for r in student.resumes if r.id == resume_id))


def _result(job: Job, students: list[Student]) -> StudentResult:
    """Of the last student in the list."""
    results = match_without_ai(job, students, Settings())
    return next(r for r in results if r.student_id == students[-1].id)


def _move(before: StudentResult, after: StudentResult) -> Move:
    return Move(
        fit=(after.fit or 0) - (before.fit or 0),
        score=(after.score or 0) - (before.score or 0),
        places=(before.position or 0) - (after.position or 0),
        new_group=before.group != after.group,
    )


def _summary(moves: list[Move]) -> dict[str, float]:
    return {
        "cases": len(moves),
        "scoreChanged": sum(abs(move.score) > SAME for move in moves),
        "scoreUp": sum(move.score > SAME for move in moves),
        "groupChanged": sum(move.new_group for move in moves),
        "medianFitMove": median(abs(move.fit) for move in moves),
        "medianPlaces": median(abs(move.places) for move in moves),
        "mostPlaces": max(abs(move.places) for move in moves),
        "averagePlacesUp": mean(move.places for move in moves),
    }
