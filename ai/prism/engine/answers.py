"""Turns the AI's chances into marks, and checks them against the text.

Spec: buildPlan.md section 11.4. A mistake is corrected upwards when the code has evidence. It is
never corrected downwards, and a missing answer never becomes a zero.
"""

from collections.abc import Mapping, Sequence

from prism.engine.code_marks import code_mark
from prism.engine.confidence import is_clear
from prism.engine.score import mark_from_chances
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

TOOL_LIST_SKILLS = 5
TOOL_LIST_WORDS = 40


def second_looks(
    items: Sequence[ChecklistItem],
    entries: Sequence[ProofItem],
    chances: Mapping[str, Chances],
    settings: Settings,
) -> dict[str, list[ChecklistItem]]:
    """Items the AI says are not shown, although a work entry names the skill. By that entry's ID.

    Ask again with only that entry. In a long resume one line is easy to miss.
    """
    again: dict[str, list[ChecklistItem]] = {}
    for item in items:
        if item.id not in chances or not _says_not_shown(chances[item.id]):
            continue
        by_code = code_mark(item, entries, settings)
        if by_code.used > 0 and by_code.proof_item_id:
            again = {**again, by_code.proof_item_id: [*again.get(by_code.proof_item_id, []), item]}
    return again


def marks_from_answers(
    items: Sequence[ChecklistItem],
    entries: Sequence[ProofItem],
    chances: Mapping[str, Chances],
    second: Mapping[str, Chances],
    settings: Settings,
    *,
    has_order: bool = False,
) -> dict[str, ItemMark]:
    """`second` holds the answers to `second_looks`. An item without any answer gets its mark from
    code, which says "not checked" when only reading could tell.

    With `has_order` the resume tells its reader what to answer. Code then raises no mark, because
    the order itself names the skill. A person looks at such a resume anyway."""
    return {
        item.id: _mark(
            item,
            entries,
            chances.get(item.id),
            second.get(item.id),
            settings,
            can_raise=not has_order,
        )
        for item in items
    }


def _mark(
    item: ChecklistItem,
    entries: Sequence[ProofItem],
    first: Chances | None,
    second: Chances | None,
    settings: Settings,
    *,
    can_raise: bool,
) -> ItemMark:
    by_code = code_mark(item, entries, settings)
    if first is None:
        return by_code
    best = max(
        (c for c in (first, second) if c), key=lambda c: mark_from_chances(c, settings.marks)
    )
    mark = mark_from_chances(best, settings.marks)
    floor = _floor(by_code, settings) if can_raise and _says_not_shown(best) else 0
    is_raised = floor > mark
    return ItemMark(
        item_id=item.id,
        mark=max(mark, floor),
        chances=best,
        basis="CODE_RAISED" if is_raised else "AI",
        # The AI and the text disagree, so a person should not read this as settled.
        clear=not is_raised and is_clear(best, settings.confidence),
        proof_item_id=by_code.proof_item_id if mark > 0 or is_raised else None,
    )


def _floor(by_code: ItemMark, settings: Settings) -> float:
    """The skill is written somewhere, so it is at least listed. Code can't prove more than that:
    a list of tools under a project name would count as used."""
    if by_code.chances is None:
        return 0
    return settings.marks.d_listed * (1 - by_code.chances.e)


def _says_not_shown(chances: Chances) -> bool:
    return chances.e >= max(chances.a, chances.b, chances.c, chances.d)


def names_many_tools(entry: ProofItem, items: Sequence[ChecklistItem]) -> bool:
    """Many of the job's skills in few words. Honest students write this way too, so it is only a
    note for the officer (buildPlan.md section 17.1)."""
    asked = {skill for item in items for skill in (*item.skills, *item.accept_equivalents)}
    named = asked & {use.name for use in entry.skills}
    is_short = len(entry.text.split()) < TOOL_LIST_WORDS
    return entry.is_work and is_short and len(named) >= TOOL_LIST_SKILLS
