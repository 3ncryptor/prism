"""Turns hidden facts into resume text, with the phrase bank. Adds nothing the facts don't say."""

import json
from collections import defaultdict
from functools import lru_cache
from random import Random
from typing import Any

from evals.data.layouts import Item, Resume
from evals.made.facts import DATA, Facts, Level, abilities
from evals.made.people import BRANCH_NAMES, COMPANIES, Person

MAX_JOBS = 2
_MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


@lru_cache(maxsize=1)
def wording() -> dict[str, Any]:
    return json.loads((DATA / "wording.json").read_text())


def write_resume(
    rng: Random, person: Person, facts: Facts, branch: str = "CSE", cgpa: float | None = None
) -> Resume:
    words = wording()
    work = _work(rng, facts)
    listed = [a for a, fact in facts.items() if fact.level is Level.LISTED]
    learning = [a for a, fact in facts.items() if fact.level is Level.LEARNING]
    # Most people also list the tools they used. A tool that is never named stays out.
    used = [
        a
        for a, fact in facts.items()
        if fact.level >= Level.USED and fact.how == "named" and abilities()[a].domain != "club"
    ]
    skill_lines = _lists(rng, sorted([*listed, *(a for a in used if rng.random() < 0.6)]))
    certificates: list[str] = []
    if listed and rng.random() < 0.3:
        certificate = rng.choice(words["certificates"])
        certificates.append(_first_upper(certificate.format(x=_label(rng.choice(listed)))))

    summary = [rng.choice(words["summaries"])]
    for ability_id in learning:
        place = rng.choice(("learningSummary", "learningSkills", "learningEntry"))
        text = rng.choice(words[place]).format(x=_label(ability_id))
        projects = [n for n, (kind, _) in enumerate(work) if kind == "PROJECT"]
        if place == "learningSkills":
            skill_lines.append(text)
        elif place == "learningEntry" and projects:
            _add_point(work, rng.choice(projects), text)
        else:
            text = rng.choice(words["learningSummary"]).format(x=_label(ability_id))
            summary.append(text)

    grade = "" if cgpa is None else f", CGPA {cgpa:.1f}"
    return Resume(
        name=person.name,
        email=person.email,
        phone=person.phone,
        link=person.link,
        address=person.address,
        college=person.college,
        education=f"B.Tech in {BRANCH_NAMES[branch]}{grade}, 2024 - 2028",
        summary=" ".join(summary),
        skills=tuple(skill_lines),
        projects=tuple(item for kind, item in work if kind == "PROJECT"),
        jobs=tuple(item for kind, item in work if kind == "JOB"),
        clubs=tuple(item for kind, item in work if kind == "CLUB"),
        achievements=tuple(rng.sample(words["achievements"], rng.randint(0, 2))),
        certificates=tuple(certificates),
    )


def as_text(resume: Resume) -> str:
    """The resume as plain text, without the header. For reading by a person or a simple system."""
    parts = [resume.summary, "", resume.college, resume.education]
    if resume.skills:
        parts += ["", "SKILLS", *resume.skills]
    for (_, items), heading in zip(
        resume.work, ("PROJECTS", "EXPERIENCE", "POSITIONS OF RESPONSIBILITY"), strict=True
    ):
        for number, item in enumerate(items):
            parts += ["", *([heading] if number == 0 else [])]
            parts += [f"{item.title} ({item.dates})", item.detail, *(f"- {p}" for p in item.points)]
    for heading, lines in (
        ("CERTIFICATES", resume.certificates),
        ("ACHIEVEMENTS", resume.achievements),
    ):
        if lines:
            parts += ["", heading, *(f"- {line}" for line in lines)]
    return "\n".join(parts)


def used_sentence(rng: Random, ability_id: str, how: str, thing: str) -> str:
    ability = abilities()[ability_id]
    return rng.choice(ability.named if how == "named" else ability.unnamed).format(thing=thing)


def result_sentence(rng: Random, domain: str) -> str:
    low = rng.randint(2, 9)
    return rng.choice(wording()["results"][domain]).format(
        n=rng.randrange(40, 900, 10), a=low * rng.randint(2, 4), b=low, p=rng.randrange(12, 60)
    )


def _work(rng: Random, facts: Facts) -> list[tuple[str, Item]]:
    """One entry holds skills of one field and one level, so a result belongs to all of them."""
    groups: dict[tuple[str, Level], list[str]] = defaultdict(list)
    for ability_id, fact in facts.items():
        if fact.level >= Level.USED and fact.how != "implied":
            groups[abilities()[ability_id].domain, fact.level].append(ability_id)
    entries: list[tuple[str, Item]] = []
    themes = {name: rng.sample(pairs, len(pairs)) for name, pairs in wording()["themes"].items()}
    year = 2027
    for (domain, level), members in sorted(groups.items(), key=lambda g: (-g[0][1], g[0][0])):
        rng.shuffle(members)
        while members:
            size = rng.randint(2, 4)
            chunk, members = members[:size], members[size:]
            jobs = sum(kind == "JOB" for kind, _ in entries)
            is_job = domain in wording()["jobTitles"] and jobs < MAX_JOBS and rng.random() < 0.25
            theme = themes[domain].pop()
            points = level is Level.USED_WITH_RESULT
            entries.append(_entry(rng, domain, chunk, facts, theme, is_job, points, year))
            year = max(2025, year - rng.randint(0, 1))
    if not entries:
        title, detail, point = rng.choice(wording()["plainEntry"])
        entries.append(("PROJECT", Item(title, detail, "2025", (point,))))
    return entries


def _entry(
    rng: Random,
    domain: str,
    chunk: list[str],
    facts: Facts,
    theme: list[str],
    is_job: bool,
    has_result: bool,
    year: int,
) -> tuple[str, Item]:
    words = wording()
    title, thing = theme
    kind = "JOB" if is_job else "CLUB" if domain == "club" else "PROJECT"
    if is_job:
        thing = rng.choice(words["jobThemes"][domain])
        title = f"{words['jobTitles'][domain]}, {rng.choice(COMPANIES)}"
        detail = rng.choice(words["places"])
    elif kind == "CLUB":
        detail = rng.choice(words["clubKinds"])
    else:
        named = [_label(a) for a in chunk if facts[a].how == "named"]
        is_tool_line = bool(named) and rng.random() < 0.5
        detail = (
            _first_upper(", ".join(named)) if is_tool_line else rng.choice(words["projectKinds"])
        )
    points = [used_sentence(rng, a, facts[a].how, thing) for a in chunk]
    if has_result:
        points.append(result_sentence(rng, domain))
    elif rng.random() < 0.5:
        points.insert(rng.randint(0, len(points)), rng.choice(words["fillers"]))
    return kind, Item(title, detail, _dates(rng, year), tuple(points))


def _dates(rng: Random, year: int) -> str:
    start = rng.randint(0, 8)
    return f"{_MONTHS[start]} {year} - {_MONTHS[start + rng.randint(1, 3)]} {year}"


def _lists(rng: Random, ability_ids: list[str]) -> list[str]:
    rng.shuffle(ability_ids)
    lines = []
    patterns = rng.sample(wording()["listed"], len(wording()["listed"]))
    while ability_ids:
        # The last line takes everything that is left, so no wording is used twice.
        size = rng.randint(2, 6) if len(patterns) > 1 else len(ability_ids)
        chunk, ability_ids = ability_ids[:size], ability_ids[size:]
        lines.append(patterns.pop().format(x=", ".join(_label(a) for a in chunk)))
    return lines


def _add_point(work: list[tuple[str, Item]], index: int, text: str) -> None:
    kind, item = work[index]
    work[index] = kind, Item(item.title, item.detail, item.dates, (*item.points, text))


def _label(ability_id: str) -> str:
    return abilities()[ability_id].label


def _first_upper(text: str) -> str:
    return text[:1].upper() + text[1:]
