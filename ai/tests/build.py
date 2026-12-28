"""Short ways to make records for tests."""

from collections.abc import Mapping
from typing import Any

from prism.engine.confidence import is_clear
from prism.engine.score import mark_from_chances
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem, SkillUse
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()


def item(id: str, kind: str = "MUST", *skills: str, **more: Any) -> ChecklistItem:  # noqa: ANN401
    more.setdefault("check", "NAMED_SKILL" if skills else "NEEDS_READING")
    return ChecklistItem(id=id, kind=kind, text=id, skills=skills, **more)


def mark(item_id: str, **chances: float) -> ItemMark:
    answer = Chances(**chances)
    return ItemMark(
        item_id=item_id,
        mark=mark_from_chances(answer, SETTINGS.marks),
        chances=answer,
        basis="AI",
        clear=is_clear(answer, SETTINGS.confidence),
    )


def unchecked(item_id: str) -> ItemMark:
    return ItemMark(item_id=item_id, mark=0, chances=None, basis="NOT_CHECKED", clear=False)


def entry(id: str, type: str, uses: Mapping[str, str], **more: Any) -> ProofItem:  # noqa: ANN401
    skills = tuple(SkillUse(name=name, use=use, quote=name) for name, use in uses.items())
    owner = {"student_id": "s", "resume_id": "r", "resume_version_id": "v"}
    return ProofItem(
        id=id, item_key=id, type=type, title=id, text=id, skills=skills, **owner, **more
    )
