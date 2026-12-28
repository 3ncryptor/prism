"""Who the rules of a checklist let in, and what a change would do. No AI call is made.

Spec: buildPlan.md sections 8.5 (O3), 11.1 and 22.
"""

import math
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends
from pydantic import Field

from prism.api.errors import ApiError
from prism.api.security import Actor, SignedRoute, current_actor
from prism.documents.branches import BRANCHES
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.models.base import Record
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, Rule
from prism.store.database import get_database
from prism.store.students import read_applicants

CGPA_STEP = 0.5
CGPA_CHOICES = 2

type RuleName = Literal["BATCH", "MIN_CGPA", "BRANCH", "MIN_EXPERIENCE_MONTHS"]

router = APIRouter(route_class=SignedRoute)


class PreviewRequest(Record):
    rules: tuple[Rule, ...] = Field(max_length=len(RuleName.__value__.__args__))


class RuleEffect(Record):
    rule: RuleName
    only: int  # students this rule alone shuts out
    unknown: int  # students who can apply, but this fact about them is missing


class CgpaChoice(Record):
    value: float
    adds: int


class BranchChoice(Record):
    value: str
    adds: int


class BatchChoice(Record):
    value: int
    adds: int


class ChecklistPreview(Record):
    """`eligible`, `unknown` and `excluded` add up to `students`. Unknown shuts nobody out."""

    students: int
    eligible: int
    unknown: int
    excluded: int
    rules: tuple[RuleEffect, ...]
    several: int  # shut out by more than one rule
    # What letting this value in would add. 0 when it is already allowed.
    cgpa: tuple[CgpaChoice, ...]
    branches: tuple[BranchChoice, ...]
    batches: tuple[BatchChoice, ...]


@router.post("/internal/checklists/preview")
def preview_checklist(
    request: PreviewRequest, actor: Annotated[Actor, Depends(current_actor)]
) -> ChecklistPreview:
    if actor.role != "ADMIN":
        raise ApiError(403, "FORBIDDEN", "Only an officer can see these counts")
    if len({rule.type for rule in request.rules}) != len(request.rules):
        raise ApiError(400, "INVALID", "Each kind of rule can be used once")
    return count_applicants(request.rules, read_applicants(get_database()))


@dataclass(frozen=True)
class _Outcome:
    facts: StudentFacts
    group: Literal["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"]
    failed: tuple[str, ...]
    missing: tuple[str, ...]


def count_applicants(rules: Sequence[Rule], students: Iterable[StudentFacts]) -> ChecklistPreview:
    outcomes = [_check(rules, facts) for facts in students]
    groups = Counter(outcome.group for outcome in outcomes)
    only = Counter(outcome.failed[0] for outcome in outcomes if len(outcome.failed) == 1)
    missing = Counter(
        rule for outcome in outcomes if outcome.group == "UNKNOWN" for rule in outcome.missing
    )

    def adds(change: Callable[[Any], Rule], kind: type[Any]) -> int:
        """Only a student whom this one rule shuts out can be let in by changing it."""
        rule = next((rule for rule in rules if isinstance(rule, kind)), None)
        if rule is None:
            return 0
        changed = change(rule)
        shut_out = [outcome.facts for outcome in outcomes if outcome.failed == (rule.type,)]
        return sum(eligibility(check_rules([changed], f)) != "NOT_ELIGIBLE" for f in shut_out)

    return ChecklistPreview(
        students=len(outcomes),
        eligible=groups["ELIGIBLE"],
        unknown=groups["UNKNOWN"],
        excluded=groups["NOT_ELIGIBLE"],
        rules=tuple(
            RuleEffect(rule=rule.type, only=only[rule.type], unknown=missing[rule.type])
            for rule in rules
        ),
        several=groups["NOT_ELIGIBLE"] - only.total(),
        cgpa=tuple(
            CgpaChoice(
                value=value,
                adds=adds(lambda rule, v=value: rule.model_copy(update={"value": v}), CgpaRule),
            )
            for value in _lower_cutoffs(rules)
        ),
        branches=tuple(
            BranchChoice(value=name, adds=adds(lambda rule, n=name: _also(rule, n), BranchRule))
            for name in BRANCHES
        ),
        batches=tuple(
            BatchChoice(value=year, adds=adds(lambda rule, y=year: _also(rule, y), BatchRule))
            for year in sorted({o.facts.batch for o in outcomes if o.facts.batch is not None})
        ),
    )


def _check(rules: Sequence[Rule], facts: StudentFacts) -> _Outcome:
    checks = check_rules(rules, facts)
    blocking = [check for check in checks if check.blocking]
    return _Outcome(
        facts=facts,
        group=eligibility(checks),
        failed=tuple(check.rule for check in blocking if check.result == "FAIL"),
        missing=tuple(check.rule for check in blocking if check.result == "UNKNOWN"),
    )


def _also[R: (BranchRule, BatchRule)](rule: R, value: str | int) -> R:
    return rule.model_copy(update={"any_of": (*rule.any_of, value)})


def _lower_cutoffs(rules: Sequence[Rule]) -> list[float]:
    """The next round cutoffs below the current one: 8.0 gives 7.5 and 7.0."""
    current = next((rule.value for rule in rules if isinstance(rule, CgpaRule)), 0)
    first = math.ceil(current / CGPA_STEP) - 1
    return [step * CGPA_STEP for step in range(first, first - CGPA_CHOICES, -1) if step > 0]
