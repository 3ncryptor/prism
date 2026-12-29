"""Small changes to the rules of a checklist that an officer may consider."""

import math
from collections.abc import Collection, Iterator, Sequence
from dataclasses import dataclass

from prism.documents.branches import BRANCHES
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, Rule

CGPA_STEP = 0.5
CGPA_CHOICES = 2


@dataclass(frozen=True)
class RuleOption:
    """The rules with one of them changed. `value` is the new cutoff, or what is also let in."""

    rule: str
    value: float | str
    rules: tuple[Rule, ...]


def also[R: (BranchRule, BatchRule)](rule: R, value: str | int) -> R:
    return rule.model_copy(update={"any_of": (*rule.any_of, value)})


def lower_cutoffs(rules: Sequence[Rule]) -> list[float]:
    """The next round cutoffs below the current one: 8.0 gives 7.5 and 7.0."""
    current = next((rule.value for rule in rules if isinstance(rule, CgpaRule)), 0)
    first = math.ceil(current / CGPA_STEP) - 1
    return [step * CGPA_STEP for step in range(first, first - CGPA_CHOICES, -1) if step > 0]


def rule_options(rules: Sequence[Rule], batches: Collection[int]) -> list[RuleOption]:
    """Every softer version of one blocking rule. A rule that blocks nobody has none."""
    return [
        RuleOption(rule.type, value, tuple(changed if r is rule else r for r in rules))
        for rule in rules
        if rule.blocking
        for value, changed in _softer(rule, rules, batches)
    ]


def _softer(
    rule: Rule, rules: Sequence[Rule], batches: Collection[int]
) -> Iterator[tuple[float | str, Rule]]:
    match rule:
        case CgpaRule():
            for value in lower_cutoffs(rules):
                yield value, rule.model_copy(update={"value": value})
        case BranchRule():
            for name in BRANCHES:
                yield name, also(rule, name)
        case BatchRule():
            for year in sorted(set(batches) - set(rule.any_of)):
                yield year, also(rule, year)
        case _:
            return
