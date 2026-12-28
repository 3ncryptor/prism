"""Five made-up resumes with answers we know, read before a run reads any student.

They catch a model that changed or a broken question. Spec: buildPlan.md section 17.4.
"""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import TypeAdapter

from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead, read_resume
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem

FILE = Path(__file__).with_suffix(".json")
USED_FROM = 0.5


@dataclass(frozen=True)
class _Entry:
    type: Literal["PROJECT", "JOB", "SKILL_LIST"]
    text: str


@dataclass(frozen=True)
class KnownResume:
    id: str
    entries: tuple[_Entry, ...]
    requirements: dict[str, Literal["used", "not used"]]
    hasOrder: bool = False  # noqa: N815 - as in the file


@lru_cache(maxsize=1)
def known_resumes() -> tuple[KnownResume, ...]:
    return TypeAdapter(tuple[KnownResume, ...]).validate_json(FILE.read_bytes())


def wrong_answers(gateway: Gateway, known: KnownResume, run_id: str | None = None) -> list[str]:
    """What the AI got clearly wrong, or nothing. Always asks: a saved answer can't show that the
    model changed."""
    items = [
        ChecklistItem(id=text, kind="MUST", text=text, check="NEEDS_READING")
        for text in known.requirements
    ]
    reading = read_resume(gateway, _to_read(known), items, run_id=run_id, fresh=True)
    wrong = [
        f"{known.id}: {text} should be {answer}"
        for text, answer in known.requirements.items()
        if (reading.chances[text].used >= USED_FROM) != (answer == "used")
    ]
    if reading.has_order != known.hasOrder:
        wrong.append(f"{known.id}: message to the reader")
    return wrong


def _to_read(known: KnownResume) -> ResumeToRead:
    entries = tuple(
        ProofItem(
            id=str(number),
            item_key=str(number),
            student_id=known.id,
            resume_id=known.id,
            resume_version_id=known.id,
            type=entry.type,
            title="",
            text=entry.text,
        )
        for number, entry in enumerate(known.entries)
    )
    return ResumeToRead(known.id, "", entries, can_send_to_ai=True)
