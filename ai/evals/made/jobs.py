"""The 8 made-up jobs of E2, their checklists, and the right answers for a resume."""

import json
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from evals.made.facts import DATA, Facts, Level, abilities, best_level, related_used

# The boxes of the college form that say what the job needs (buildPlan.md section 10.0).
MATCHING_BOXES = ("Role Overview", "What we look for", "Good to have")
MUST_SHARE = 0.7  # of must-have weight that a good student has used
# Marks from buildPlan.md section 11.2. Used only to say which of a student's resumes is best.
_MARKS = {Level.USED_WITH_RESULT: 1.0, Level.USED: 0.8, Level.LISTED: 0.35}


@dataclass(frozen=True)
class Need:
    id: str
    kind: str
    core: bool
    text: str
    abilities: tuple[str, ...]  # any one of these is enough
    check: str
    quote: str

    @property
    def weight(self) -> int:
        return 2 if self.core else 1 if self.kind == "MUST" else 0


@dataclass(frozen=True)
class Job:
    id: str
    split: str  # "tuning" or "final"
    role_tags: tuple[str, ...]
    form: dict[str, str]
    rules: tuple[dict[str, Any], ...]
    needs: tuple[Need, ...]
    not_checkable: tuple[str, ...]
    unfair: tuple[str, ...]

    @property
    def text(self) -> str:
        return "\n\n".join(self.form[box] for box in MATCHING_BOXES)

    def checklist(self) -> dict[str, Any]:
        """In the shape of prism.models.checklist.Checklist."""
        return {
            "jobId": self.id,
            "version": 1,
            "status": "APPROVED",
            "items": [_item(need) for need in self.needs],
            "rules": list(self.rules),
            "notCheckable": list(self.not_checkable),
            "unfair": list(self.unfair),
            "hasOrder": False,
            "roleTags": list(self.role_tags),
            "jdText": self.text,
        }


@lru_cache(maxsize=1)
def all_jobs() -> tuple[Job, ...]:
    return tuple(_job(row) for row in json.loads((DATA / "jds.json").read_text()))


def answers(job: Job, facts: Facts) -> list[Level]:
    return [best_level(facts, need.abilities) for need in job.needs]


def related(job: Job, facts: Facts) -> dict[str, list[str]]:
    """Requirements that aren't used, but where a close skill was. "Related" is fair there."""
    found = {}
    for need in job.needs:
        close = related_used(facts, need.abilities)
        if close and best_level(facts, need.abilities) < Level.USED:
            found[need.id] = close
    return found


def is_good(job: Job, levels: list[Level]) -> bool:
    """Every core item used, and at least 70% of the must-have weight used."""
    pairs = list(zip(job.needs, levels, strict=True))
    if any(need.core and level < Level.USED for need, level in pairs):
        return False
    used = sum(need.weight for need, level in pairs if level >= Level.USED)
    return used >= MUST_SHARE * sum(need.weight for need in job.needs)


def must_mark(job: Job, levels: list[Level]) -> float:
    marks = (n.weight * _MARKS.get(level, 0.0) for n, level in zip(job.needs, levels, strict=True))
    return round(sum(marks) / sum(need.weight for need in job.needs), 6)


def eligibility(job: Job, facts: dict[str, Any]) -> str:
    """PASS, FAIL or UNKNOWN, from the student's own record. All the rules here are blocking."""
    results = []
    for rule in job.rules:
        if rule["type"] == "BATCH":
            results.append("PASS" if facts["batch"] in rule["anyOf"] else "FAIL")
        elif facts["cgpa"] is None:
            results.append("UNKNOWN")
        else:
            results.append("PASS" if facts["cgpa"] >= rule["value"] else "FAIL")
    return next((r for r in ("FAIL", "UNKNOWN") if r in results), "PASS")


def _item(need: Need) -> dict[str, Any]:
    skills = [abilities()[a].skill for a in need.abilities]
    return {
        "id": need.id,
        "kind": need.kind,
        "core": need.core,
        "text": need.text,
        "skills": [skill for skill in skills if skill],
        "anyOf": len(need.abilities) > 1,
        "jdQuote": need.quote,
        "check": need.check,
    }


def _job(row: dict[str, Any]) -> Job:
    return Job(
        id=row["id"],
        split=row["split"],
        role_tags=tuple(row["roleTags"]),
        form=row["form"],
        rules=tuple(row["rules"]),
        needs=tuple(Need(**{**n, "abilities": tuple(n["abilities"])}) for n in row["items"]),
        not_checkable=tuple(row["notCheckable"]),
        unfair=tuple(row["unfair"]),
    )
