"""Asks the AI what one resume shows about each requirement. Spec: buildPlan.md section 13.1.

One request holds the whole resume and every question. The answers are chances, which
engine/answers.py turns into marks. The model never sees a name, a score or another student.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass, replace
from functools import lru_cache
from typing import Any

from prism.documents.skills import default_skills
from prism.engine.answers import marks_from_answers, second_looks
from prism.gateway.calls import Links
from prism.gateway.errors import BadAnswer, Refused
from prism.gateway.guardrails import Choice, YesNo
from prism.gateway.prompt_files import load_prompt
from prism.gateway.quota import Purpose
from prism.gateway.service import Gateway
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

ORDER_FROM = 0.5
OPTIONS = ("a_result", "b_used", "c_related", "d_listed", "e_not_shown")
ORDER = "aimed_at_reader"


@dataclass(frozen=True)
class ResumeToRead:
    id: str
    student_name: str  # only to check that it is not in the text
    entries: tuple[ProofItem, ...]
    can_send_to_ai: bool  # False when personal details could not be removed


@dataclass(frozen=True)
class Reading:
    chances: dict[str, Chances]  # by checklist item ID
    order: float  # the chance that the resume talks to its reader
    model: str
    cached: bool

    @property
    def has_order(self) -> bool:
        return self.order >= ORDER_FROM


def read_and_mark(
    gateway: Gateway,
    resume: ResumeToRead,
    items: Sequence[ChecklistItem],
    settings: Settings,
    *,
    run_id: str | None = None,
    purpose: Purpose = "run",
) -> tuple[Reading, dict[str, ItemMark]]:
    """Reads the resume, and asks again about a skill that the AI missed but the text names."""
    reading = read_resume(gateway, resume, items, run_id=run_id, purpose=purpose)
    by_id = {entry.id: entry for entry in resume.entries}
    second: dict[str, Chances] = {}
    for entry_id, missed in second_looks(items, resume.entries, reading.chances, settings).items():
        alone = replace(resume, entries=(by_id[entry_id],))
        try:
            again = read_resume(gateway, alone, missed, run_id=run_id, purpose=purpose)
        except BadAnswer:
            continue  # the first answer stands
        second = {**second, **again.chances}
    marks = marks_from_answers(items, resume.entries, reading.chances, second, settings)
    return reading, marks


def read_resume(
    gateway: Gateway,
    resume: ResumeToRead,
    items: Sequence[ChecklistItem],
    *,
    run_id: str | None = None,
    purpose: Purpose = "run",
) -> Reading:
    """Raises one of gateway/errors.py. BadAnswer means that a second try was wrong too."""
    if not resume.can_send_to_ai:
        raise Refused("details-left")
    prompt = load_prompt("read_questions.v3")
    # Numbered, not by item ID, so the same requirements in another checklist reuse the answers.
    names = {f"r{number}": item for number, item in enumerate(items, start=1)}
    questions = {name: _question(item) for name, item in names.items()}
    answer = gateway.decide(
        prompt,
        entries_for_model(resume.entries),
        {**questions, ORDER: YesNo(_parts()[ORDER])},
        names=[resume.student_name],
        links=Links(resume_id=resume.id, run_id=run_id),
        purpose=purpose,
    )
    return Reading(
        chances={item.id: _chances(answer.choices[name]) for name, item in names.items()},
        order=answer.yes[ORDER],
        model=answer.model,
        cached=answer.cached,
    )


def entries_for_model(entries: Sequence[ProofItem]) -> list[dict[str, Any]]:
    """The structure is ours, so text in a resume can't add an entry (D71)."""
    return [
        {
            "id": f"e{number}",
            "type": entry.type,
            **({"months": entry.months} if entry.months is not None else {}),
            "text": entry.text,
        }
        for number, entry in enumerate(entries, start=1)
    ]


def _question(item: ChecklistItem) -> Choice:
    parts = _parts()
    accepted = (*item.skills, *item.accept_equivalents)
    any_of = ""
    if len(accepted) > 1 and (item.any_of or item.accept_equivalents):
        labels = ", ".join(default_skills().label(skill) for skill in accepted)
        any_of = parts["any_of"].replace("{options}", labels)
    text = parts["question"].replace("{any_of}", any_of)
    text = text.replace("{requirement}", item.text.rstrip(" .?"))
    return Choice(text, {option: parts[option] for option in OPTIONS})


def _chances(answer: dict[str, float]) -> Chances:
    # Each option starts with the letter that Chances uses.
    return Chances(**{option[0]: answer[option] for option in OPTIONS})


@lru_cache(maxsize=1)
def _parts() -> dict[str, str]:
    prompt = load_prompt("read_questions.v3")
    parts = re.split(r"^# (\w+)\n", prompt.text, flags=re.M)
    return dict(zip(parts[1::2], (part.strip("\n") for part in parts[2::2]), strict=True))
