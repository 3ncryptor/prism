"""E4: 30 resumes and 10 JDs as PDFs, with every line, section and field known."""

from collections.abc import Sequence
from dataclasses import dataclass, replace
from random import Random
from typing import Any

from evals.data.layouts import LAYOUTS, Look, Resume, to_html
from evals.made.campus import draw_levels
from evals.made.facts import settle
from evals.made.jd_page import expected_fields, jd_html
from evals.made.jobs import all_jobs
from evals.made.people import Person, make_people
from evals.made.write_resume import write_resume

RESUMES = 30
_JD_STYLES = ("plain", "bullets", "split", "nested", "large")

_HEADINGS = {
    "Summary": ("About Me", "Objective", "Profile", "Career Objective"),
    "Education": ("Academic Background", "Qualifications", "Education Details"),
    "Technical Skills": ("Skills", "Tools and Technologies", "Core Competencies", "Skill Set"),
    "Projects": ("Academic Projects", "Personal Projects", "Things I Have Built", "Project Work"),
    "Experience": ("Work Experience", "Internships", "Professional Experience", "Work History"),
    "Positions of Responsibility": (
        "Leadership",
        "Extra-Curricular Activities",
        "Clubs and Societies",
        "Beyond the Classroom",
    ),
    "Certificates": ("Certifications", "Courses and Certificates"),
    "Achievements": ("Awards and Honours", "Awards", "Honours and Awards"),
}
_ORDERS = (
    (),
    ("Summary", "Technical Skills", "Projects", "Experience", "Education"),
    ("Education", "Experience", "Projects", "Positions of Responsibility", "Technical Skills"),
)
_BULLETS = ("disc", "square", '"- "', '"\\27A2  "')


@dataclass(frozen=True)
class Document:
    id: str
    html: str
    known: dict[str, Any]


def make_resumes(seed: int) -> list[Document]:
    rng = Random(f"{seed}:E4")
    people = make_people(rng, RESUMES)
    tracks = [job.id for job in all_jobs()]
    made = []
    for number, person in enumerate(people):
        layout = LAYOUTS[number % len(LAYOUTS)]
        round_ = number // len(LAYOUTS)  # the first six use the usual headings
        facts = settle(rng, draw_levels(rng, tracks[number % len(tracks)], "strong"))
        resume = write_resume(rng, person, facts, cgpa=7.0 + number % 20 / 10)
        look = _look(rng) if round_ else Look()
        shown, extra_details = _with_details_inside(resume, person, round_)
        made.append(
            Document(
                id=f"resume-{number + 1:02}-{layout}",
                html=to_html(shown, layout, look),
                known={
                    "layout": layout,
                    "headings": dict(look.headings),
                    "name": person.name,
                    "details": personal_details(person) + extra_details,
                    "lines": known_lines(resume),
                },
            )
        )
    return made


def make_jds(practice_forms: Sequence[tuple[str, dict[str, str]]]) -> list[Document]:
    """Never one of the three final JDs: whoever builds the form reader looks at these files."""
    forms = [(job.id, job.form) for job in all_jobs() if job.split == "tuning"]
    made = []
    for number, (name, form) in enumerate([*forms, *practice_forms]):
        style = _JD_STYLES[number % len(_JD_STYLES)]
        made.append(
            Document(
                id=f"jd-{number + 1:02}-{name}",
                html=jd_html(form, style),
                known={"style": style, "fields": expected_fields(form)},
            )
        )
    return made


def known_lines(resume: Resume) -> list[dict[str, str | None]]:
    """Every line that must survive, with its section and the entry it belongs to."""
    lines: list[dict[str, str | None]] = [
        {"section": kind, "entry": item.title, "text": text}
        for kind, items in resume.work
        for item in items
        for text in (item.title, item.detail, *item.points)
    ]
    for section, texts in (
        ("OTHER", (resume.summary,)),
        ("SKILL_LIST", resume.skills),
        ("CERTIFICATE", resume.certificates),
        ("ACHIEVEMENT", resume.achievements),
        ("OTHER", (resume.education,)),
    ):
        lines += [{"section": section, "entry": None, "text": text} for text in texts]
    return lines


def personal_details(person: Person) -> list[dict[str, str]]:
    first, last = person.name.split()
    return [
        {"kind": "NAME", "text": first},
        {"kind": "NAME", "text": last},
        {"kind": "EMAIL", "text": person.email},
        {"kind": "PHONE", "text": person.phone},
        {"kind": "LINK", "text": person.link},
        {"kind": "ADDRESS", "text": person.address},
        # The word that gives the college away, whatever stands around it.
        {"kind": "COLLEGE", "text": person.college.split()[0]},
    ]


def _look(rng: Random) -> Look:
    return Look(
        headings={usual: rng.choice(others) for usual, others in _HEADINGS.items()},
        order=rng.choice(_ORDERS),
        bullet=rng.choice(_BULLETS),
    )


def _with_details_inside(
    resume: Resume, person: Person, round_: int
) -> tuple[Resume, list[dict[str, str]]]:
    """Real resumes repeat personal details further down. One kind for each round of six."""
    first = resume.projects[0] if resume.projects else None
    handle = person.link.rpartition("/")[2]
    if round_ == 0 or first is None:
        return resume, []
    if round_ == 1:
        return replace(resume, name=person.name.upper()), []
    line = {
        2: f"Code: github.com/{handle}/{first.title.lower().replace(' ', '-')}",
        3: f"Shown at the open day of {person.college}",
        4: f"Made by {person.name}, call {person.phone} for a demo",
    }[round_]
    changed = replace(first, points=(*first.points, line))
    return replace(resume, projects=(changed, *resume.projects[1:])), [
        {"kind": "LINK", "text": handle}
    ] * (round_ == 2)
