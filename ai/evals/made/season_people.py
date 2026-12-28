"""Students, companies and jobs of a made-up placement season."""

from dataclasses import dataclass, field
from datetime import date, timedelta
from random import Random
from typing import Any

from evals.made.people import BRANCHES, COMPANIES, make_people

# Chance that a student has proof of a skill, and chance that they only list it.
_SKILLS = {
    "Python": (0.24, 0.34),
    "SQL": (0.22, 0.32),
    "React": (0.17, 0.16),
    "Java": (0.14, 0.28),
    "Docker": (0.07, 0.20),
    "LLM apps": (0.10, 0.18),
    "Excel": (0.20, 0.32),
    "Machine learning": (0.13, 0.24),
    "User research": (0.09, 0.10),
    "Market research": (0.14, 0.10),
}
_BRANCH_FACTOR = {"CSE": 1.35, "IT": 1.15, "ECE": 1.0, "ME": 0.55}
# Role, title, core skills, other skills
_JOB_KINDS = (
    ("SDE", "Software Engineer", ("Python", "SQL"), ("Docker", "React")),
    ("SDE", "Web Developer", ("React",), ("SQL", "Docker")),
    ("SDE", "Backend Engineer", ("Java", "SQL"), ("Docker",)),
    ("AI", "AI Engineer", ("Python", "LLM apps"), ("Docker", "Machine learning")),
    ("DATA", "Data Analyst", ("SQL", "Excel"), ("Python",)),
    ("DATA", "Data Scientist", ("Python", "Machine learning"), ("SQL",)),
    ("PRODUCT", "Product Analyst", ("User research",), ("SQL", "Excel")),
    ("CONSULTING", "Business Analyst", ("Excel",), ("Market research", "SQL")),
)
JOBS = 24
HIGH_CUTOFF = 8.0


@dataclass(frozen=True)
class SeasonStudent:
    id: str
    name: str
    email: str
    branch: str
    batch: int
    cgpa: float | None
    resume_ready_on: date | None
    skills: dict[str, str]  # "USED" or "LISTED"

    def as_json(self) -> dict[str, Any]:
        ready = self.resume_ready_on
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "branch": self.branch,
            "batch": self.batch,
            "cgpa": self.cgpa,
            "resumeReadyOn": ready.isoformat() if ready else None,
            "skills": self.skills,
        }


@dataclass(frozen=True)
class SeasonJob:
    id: str
    company_id: str
    title: str
    role: str
    uploaded_on: date
    exported_on: date
    min_cgpa: float
    core: tuple[str, ...]
    other: tuple[str, ...]
    to_send: int
    openings: int

    def as_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "companyId": self.company_id,
            "title": self.title,
            "role": self.role,
            "uploadedOn": self.uploaded_on.isoformat(),
            "exportedOn": self.exported_on.isoformat(),
            "minCgpa": self.min_cgpa,
            "coreSkills": list(self.core),
            "otherSkills": list(self.other),
            "toSend": self.to_send,
            "openings": self.openings,
        }


@dataclass(frozen=True)
class SeasonPlan:
    """What differs between the two seasons. Everything else uses the same chances."""

    year: int
    branch_sizes: dict[str, int]
    usual_cutoff: float
    high_cutoff_jobs: int  # jobs that ask for a CGPA of 8 instead
    test_pass: dict[str, float] = field(default_factory=dict)  # branches unlike the rest


def make_students(rng: Random, plan: SeasonPlan) -> list[SeasonStudent]:
    branches = [b for b in BRANCHES for _ in range(plan.branch_sizes[b])]
    students = []
    for number, (person, branch) in enumerate(
        zip(make_people(rng, len(branches)), branches, strict=True), start=1
    ):
        skills = {}
        for skill, (used, listed) in _SKILLS.items():
            draw = rng.random()
            used *= _BRANCH_FACTOR[branch]
            if draw < used:
                skills[skill] = "USED"
            elif draw < used + listed:
                skills[skill] = "LISTED"
        has_resume = rng.random() < (0.8 if branch == "ME" else 0.94)
        ready = date(plan.year - 1, 8, 1) + timedelta(days=rng.randint(0, 25))
        students.append(
            SeasonStudent(
                id=f"{plan.year}-{number:03}",
                name=person.name,
                email=person.email,
                branch=branch,
                batch=plan.year,
                cgpa=None
                if rng.random() < 0.02
                else round(min(9.8, max(5.0, rng.gauss(7.4, 0.8))), 1),
                resume_ready_on=ready if has_resume else None,
                skills=skills,
            )
        )
    return students


def make_jobs(rng: Random, plan: SeasonPlan) -> list[SeasonJob]:
    high = set(rng.sample(range(JOBS), plan.high_cutoff_jobs))
    jobs = []
    for number in range(JOBS):
        role, title, core, other = _JOB_KINDS[number % len(_JOB_KINDS)]
        uploaded = date(plan.year - 1, 8, 28) + timedelta(days=number * 4 + rng.randint(0, 2))
        jobs.append(
            SeasonJob(
                id=f"{plan.year}-j{number + 1:02}",
                company_id=f"c{number % len(COMPANIES) + 1}",
                title=title,
                role=role,
                uploaded_on=uploaded,
                exported_on=uploaded + timedelta(days=rng.randint(1, 3)),
                min_cgpa=HIGH_CUTOFF if number in high else plan.usual_cutoff,
                core=core,
                other=other,
                to_send=rng.choice((18, 20, 22, 24)),
                openings=rng.choice((5, 6, 7, 8)),
            )
        )
    return jobs
