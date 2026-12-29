"""Marks from code alone, for named skills. Spec: buildPlan.md section 11.2 and 13.1."""

from collections.abc import Sequence

from prism.engine.confidence import is_clear
from prism.engine.score import mark_from_chances
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

TOOL_LIST_SKILLS = 5
TOOL_LIST_WORDS = 40


def code_mark(item: ChecklistItem, entries: Sequence[ProofItem], settings: Settings) -> ItemMark:
    """Finds a skill by name, so it can't tell that a different tool is closely related."""
    if item.check == "NEEDS_READING":
        return ItemMark(item_id=item.id, mark=0, chances=None, basis="NOT_CHECKED", clear=False)
    found = [_find(skill, entries) for skill in item.skills]
    accepted = [_find(skill, entries) for skill in item.accept_equivalents]
    if item.any_of or accepted:
        found = [max([*found, *accepted], key=lambda pair: _mark(pair[0], settings))]
    # Without any_of every skill is needed, so the answer is their average.
    chances = _average([pair[0] for pair in found])
    best = max(found, key=lambda pair: _mark(pair[0], settings))
    return ItemMark(
        item_id=item.id,
        mark=_mark(chances, settings),
        chances=chances,
        basis="CODE_ONLY",
        clear=is_clear(chances, settings.confidence),
        proof_item_id=best[1],
    )


def marks_after_reading(
    items: Sequence[ChecklistItem], entries: Sequence[ProofItem], settings: Settings
) -> dict[str, ItemMark]:
    """For entries that also hold the skills which AI found described and not named. Nothing is
    missing from them any more, so code can answer every item that has a skill."""
    return {item.id: _mark_after_reading(item, entries, settings) for item in items}


def _mark_after_reading(
    item: ChecklistItem, entries: Sequence[ProofItem], settings: Settings
) -> ItemMark:
    if not item.skills:
        return code_mark(item, entries, settings)
    named = item.model_copy(update={"check": "NAMED_SKILL"})
    return code_mark(named, entries, settings).model_copy(update={"basis": "AI"})


def names_many_tools(entry: ProofItem, items: Sequence[ChecklistItem]) -> bool:
    """Many of the job's skills in few words. Honest students write this way too, so it is only a
    note for the officer (buildPlan.md section 17.1)."""
    asked = {skill for item in items for skill in (*item.skills, *item.accept_equivalents)}
    named = asked & {use.name for use in entry.skills}
    is_short = len(entry.text.split()) < TOOL_LIST_WORDS
    return entry.is_work and is_short and len(named) >= TOOL_LIST_SKILLS


def _find(skill: str, entries: Sequence[ProofItem]) -> tuple[Chances, str | None]:
    """The strongest answer for one skill, and the entry that shows it."""
    listed: str | None = None
    used: str | None = None
    for entry in entries:
        uses = {use.use for use in entry.skills if use.name == skill}
        if entry.is_work and "USED" in uses:
            if entry.has_outcome:
                return Chances(a=1), entry.id
            used = used or entry.id
        elif uses & {"USED", "LISTED"}:
            listed = listed or entry.id
    if used:
        return Chances(b=1), used
    return (Chances(d=1), listed) if listed else (Chances(e=1), None)


def _mark(chances: Chances, settings: Settings) -> float:
    return mark_from_chances(chances, settings.marks)


def _average(chances: Sequence[Chances]) -> Chances:
    size = len(chances)
    return Chances(**{n: sum(getattr(c, n) for c in chances) / size for n in "abcde"})
