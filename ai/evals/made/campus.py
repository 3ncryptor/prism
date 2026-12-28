"""E2: 200 students with 400 resumes, and the right answer for each of the 8 jobs."""

from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from random import Random
from typing import Any

from evals.data.layouts import LAYOUTS, Resume
from evals.made.facts import Facts, Level, abilities, settle
from evals.made.jobs import all_jobs, answers, eligibility, is_good, must_mark, related
from evals.made.people import BRANCHES, make_people
from evals.made.write_resume import as_text, write_resume

STUDENTS = 200
RESUMES_PER_STUDENT = [1] * 60 + [2] * 80 + [3] * 60  # 400 together
LETTERS = {
    Level.USED_WITH_RESULT: "R",
    Level.USED: "U",
    Level.LISTED: "L",
    Level.LEARNING: "G",
    Level.NONE: "N",
}
# How many students aim at each kind of job. Product and consulting share few requirements with the
# other jobs, so they need more students to give about 20 good ones each.
TRACKS = {
    "fullstack-ai": 12,
    "ml": 24,
    "frontend": 20,
    "data-analyst": 30,
    "product": 40,
    "ai-features": 20,
    "backend": 8,
    "consulting": 40,
    "other": 6,
}
_ROLE_TAGS = ("SDE", "AI", "DATA", "PRODUCT", "CONSULTING")

# Chances of: used with a result, used, only listed, learning. The rest is "none".
_IN_TRACK = {
    "strong": (0.45, 0.40, 0.07, 0.04),
    "middle": (0.16, 0.36, 0.24, 0.12),
    "weak": (0.03, 0.12, 0.38, 0.20),
}
_NEXT_TO_TRACK = (0.05, 0.11, 0.18, 0.08)
_ELSEWHERE = (0.015, 0.035, 0.05, 0.03)


@dataclass(frozen=True)
class Student:
    id: str
    branch: str
    batch: int
    cgpa: float | None
    track: str


@dataclass(frozen=True)
class MadeResume:
    id: str
    student: Student
    role: str
    layout: str
    facts: Facts
    resume: Resume


def make_campus(seed: int) -> list[MadeResume]:
    rng = Random(f"{seed}:E2")
    tracks = [track for track, count in TRACKS.items() for _ in range(count)]
    counts = rng.sample(RESUMES_PER_STUDENT, STUDENTS)
    people = make_people(rng, STUDENTS)
    made: list[MadeResume] = []
    for number, person in enumerate(people):
        student = _student(rng, f"s{number + 1:03}", tracks[number])
        # The hidden facts come first. The text is written from them afterwards.
        levels = draw_levels(rng, student.track)
        roles = _roles(rng, student.track, counts[number])
        for index, role in enumerate(roles):
            facts = settle(rng, levels if index == 0 else _shorter(rng, levels))
            made.append(
                MadeResume(
                    id=f"{student.id}-{index + 1}",
                    student=student,
                    role=role,
                    layout=LAYOUTS[len(made) % len(LAYOUTS)],
                    facts=facts,
                    resume=write_resume(rng, person, facts, student.branch, student.cgpa),
                )
            )
    return made


def resume_rows(campus: list[MadeResume]) -> list[dict[str, Any]]:
    return [
        {
            "id": made.id,
            "studentId": made.student.id,
            "name": made.resume.name,
            "role": made.role,
            "layout": made.layout,
            "facts": {
                ability: {"level": LETTERS[fact.level], "how": fact.how}
                for ability, fact in made.facts.items()
            },
            "text": as_text(made.resume),
        }
        for made in campus
    ]


def answer_file(campus: list[MadeResume]) -> dict[str, Any]:
    """One letter per requirement, in checklist order, so 32,000 answers stay a small file."""
    students = {made.student.id: made.student for made in campus}
    jobs = {}
    for job in all_jobs():
        levels = {made.id: answers(job, made.facts) for made in campus}
        eligible = {s.id: eligibility(job, vars(s)) for s in students.values()}
        good = [
            m for m in campus if is_good(job, levels[m.id]) and eligible[m.student.id] != "FAIL"
        ]
        best: dict[str, list[str]] = {}
        for student_id in students:
            own = [m.id for m in campus if m.student.id == student_id]
            top = max(must_mark(job, levels[i]) for i in own)
            if top > 0 and len(own) > 1:
                best[student_id] = [i for i in own if must_mark(job, levels[i]) == top]
        jobs[job.id] = {
            "split": job.split,
            "requirements": [need.id for need in job.needs],
            "answers": {
                resume_id: "".join(LETTERS[level] for level in row)
                for resume_id, row in levels.items()
            },
            "related": {m.id: close for m in campus if (close := related(job, m.facts))},
            "notEligible": sorted(s for s, result in eligible.items() if result == "FAIL"),
            "eligibilityUnknown": sorted(s for s, r in eligible.items() if r == "UNKNOWN"),
            "goodStudents": sorted({m.student.id for m in good}),
            "goodResumes": [m.id for m in good],
            "bestResumes": best,
        }
    return {
        "letters": {letter: level.name for level, letter in LETTERS.items()},
        "students": [vars(student) for student in students.values()],
        "jobs": jobs,
    }


def _student(rng: Random, student_id: str, track: str) -> Student:
    return Student(
        id=student_id,
        branch=rng.choices(BRANCHES, (42, 22, 24, 12))[0],
        batch=2027 if rng.random() < 0.08 else 2028,
        cgpa=None if rng.random() < 0.05 else round(min(9.8, max(5.2, rng.gauss(7.6, 0.8))), 1),
        track=track,
    )


def draw_levels(rng: Random, track: str, strength: str | None = None) -> dict[str, Level]:
    """The hidden facts of one student. `track` is the job they aim at, or "other"."""
    needed = {job.id: [a for need in job.needs for a in need.abilities] for job in all_jobs()}
    own = set(needed.get(track, ()))
    # Jobs that share many requirements with the student's own one are "next to" it.
    beside = {a for ids in needed.values() if len(own.intersection(ids)) >= 3 for a in ids} - own
    strength = strength or rng.choices(tuple(_IN_TRACK), (45, 35, 20))[0]
    levels = {}
    for ability_id in abilities():
        chances: tuple[float, ...] = _ELSEWHERE
        if ability_id in own:
            chances = _IN_TRACK[strength]
        elif ability_id in beside:
            chances = _NEXT_TO_TRACK
        order = (Level.USED_WITH_RESULT, Level.USED, Level.LISTED, Level.LEARNING, Level.NONE)
        levels[ability_id] = rng.choices(order, (*chances, 1 - sum(chances)))[0]
    return levels


def _shorter(rng: Random, levels: Mapping[str, Level]) -> dict[str, Level]:
    """Another resume of the same student leaves some things out, or only lists them."""
    shorter = {}
    for ability_id, level in levels.items():
        if level >= Level.USED and rng.random() < 0.35:
            level = rng.choice((Level.USED, Level.LISTED, Level.NONE))
        elif level is Level.LISTED and rng.random() < 0.3:
            level = Level.NONE
        shorter[ability_id] = level
    return shorter


def _roles(rng: Random, track: str, count: int) -> list[str]:
    own = next((job.role_tags[0] for job in all_jobs() if job.id == track), rng.choice(_ROLE_TAGS))
    others = [role for role in _ROLE_TAGS if role != own]
    return [own, *rng.sample(others, count - 1)]


def level_counts(campus: list[MadeResume]) -> Counter[Level]:
    return Counter(
        level for job in all_jobs() for made in campus for level in answers(job, made.facts)
    )
