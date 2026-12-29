"""The team's usual criteria for a role, as a start for a new job. Spec: buildPlan.md section 10.

The JD wins: what it says about a cutoff, a branch or a skill stays as it is. The usual criteria
only fill what it leaves open, and the notes tell the placement team which is which.
"""

from uuid import uuid4

from pydantic import Field

from prism.documents.jd_draft import ItemsDraft
from prism.documents.jd_rules import DraftRules
from prism.models.base import Record
from prism.models.checklist import MAX_ITEMS, BranchRule, CgpaRule, ChecklistItem, Rule


class UsualSkill(Record):
    name: str = Field(min_length=1)  # the standard name of the skill list
    label: str = Field(min_length=1)


class UsualCriteria(Record):
    """lib/services/roleCriteriaService.ts writes it."""

    role: str = ""
    must_haves: tuple[UsualSkill, ...] = ()
    min_cgpa: float | None = Field(default=None, ge=0, le=10)
    branches: tuple[str, ...] = ()


def with_usual(
    items: ItemsDraft, rules: DraftRules, usual: UsualCriteria
) -> tuple[ItemsDraft, DraftRules]:
    asked = {name for item in items.items for name in (*item.skills, *item.accept_equivalents)}
    room = MAX_ITEMS - len(items.items)
    skills = [skill for skill in usual.must_haves if skill.name not in asked][:room]
    # A sentence of the JD that nobody could read may be about this rule. Then it shuts nobody out.
    new, differing = _compare(rules, usual, blocking=not rules.notes)

    added = [*map(_say, new), *(f"{skill.label} as a must-have" for skill in skills)]
    notes = list(rules.notes)
    if added:
        notes.append(
            f"From your usual criteria for {usual.role}, because the JD does not say: "
            f"{', '.join(added)}"
        )
    if differing:
        notes.append(
            f"The JD counts where it differs from your usual criteria for {usual.role}: "
            f"{', '.join(differing)}"
        )
    return (
        ItemsDraft(
            (*items.items, *map(_to_item, skills)), items.not_checkable, items.unfair, items.notes
        ),
        DraftRules((*rules.rules, *new), tuple(notes)),
    )


def _compare(
    rules: DraftRules, usual: UsualCriteria, *, blocking: bool
) -> tuple[list[Rule], list[str]]:
    from_jd = {rule.type: rule for rule in rules.rules}
    wanted: list[Rule] = []
    if usual.min_cgpa is not None:
        wanted.append(CgpaRule(value=usual.min_cgpa, blocking=blocking))
    if usual.branches:
        wanted.append(BranchRule(any_of=usual.branches, blocking=blocking))
    new = [rule for rule in wanted if rule.type not in from_jd]
    differing = [
        f"{_say(from_jd[rule.type])} (usually {_value(rule)})"
        for rule in wanted
        if rule.type in from_jd and _value(from_jd[rule.type]) != _value(rule)
    ]
    return new, differing


def _say(rule: Rule) -> str:
    return f"CGPA at least {_value(rule)}" if isinstance(rule, CgpaRule) else _value(rule)


def _value(rule: Rule) -> str:
    if isinstance(rule, BranchRule):
        return " or ".join(sorted(rule.any_of))
    return f"{rule.value:g}" if isinstance(rule, CgpaRule) else ""


def _to_item(skill: UsualSkill) -> ChecklistItem:
    """A must-have and not core: without a core item nobody can be a Strong match, and the company
    did not ask for this one."""
    return ChecklistItem(
        id=uuid4().hex, kind="MUST", text=skill.label, skills=(skill.name,), check="NAMED_SKILL"
    )
