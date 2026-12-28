"""Which requirements put one student above another. Spec: buildPlan.md section 14.2.

The reason comes from the engine: how much smaller the gap in score would be if the lower student
had the higher one's mark on a requirement.
"""

from collections.abc import Sequence

from prism.assistant.describe import GROUPS
from prism.engine.groups import GROUP_ORDER
from prism.engine.score import score_resume
from prism.models.checklist import ChecklistItem
from prism.models.run_record import StudentRecord
from prism.models.settings import Settings

_SMALLEST = 0.05  # points. Less than this is shown as 0.0


def decided_by(
    items: Sequence[ChecklistItem], higher: StudentRecord, lower: StudentRecord, settings: Settings
) -> list[tuple[ChecklistItem, float]]:
    """Requirements in favour of `higher` with their points, the largest first."""
    ours = {mark.item_id: mark for mark in higher.marks}
    theirs = {mark.item_id: mark for mark in lower.marks}
    if not ours or not theirs:
        return []
    before = score_resume(items, theirs, settings.score) or 0.0

    def gain(item: ChecklistItem) -> float:
        with_our_mark = {**theirs, item.id: ours[item.id]}
        return (score_resume(items, with_our_mark, settings.score) or 0.0) - before

    both = (i for i in items if ours[i.id].is_checked and theirs[i.id].is_checked)
    gains = [(item, gain(item)) for item in both]
    return sorted((g for g in gains if g[1] >= _SMALLEST), key=lambda g: -g[1])


def main_reason(higher: StudentRecord, lower: StudentRecord, *, uses_ai: bool) -> str:
    """Follows the order in engine/groups.py."""
    if higher.position is None or lower.position is None:
        return "a rule of the job excludes the lower student"
    if higher.position == lower.position:
        return "they share the same place"
    if not uses_ai:
        return (
            "this run worked without AI, so the order follows how close the whole resume is to "
            "the job description, and not the score"
        )
    if GROUP_ORDER.index(higher.group) < GROUP_ORDER.index(lower.group):
        return f"{GROUPS[higher.group]} comes before {GROUPS[lower.group]}"
    if round(higher.score or 0, 6) != round(lower.score or 0, 6):
        return "a higher score in the same group"
    return "the same score, so core requirements and closeness to the job description decided"


def in_order(records: Sequence[StudentRecord]) -> list[StudentRecord]:
    return sorted(records, key=lambda r: (r.position is None, r.position or 0))


def pairs(records: Sequence[StudentRecord]) -> list[tuple[StudentRecord, StudentRecord]]:
    ordered = in_order(records)
    return list(zip(ordered, ordered[1:], strict=False))
