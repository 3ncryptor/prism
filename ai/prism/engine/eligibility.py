"""Check the rules of a JD against a student's own record. Spec: buildPlan.md section 11.1."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

from prism.documents.branches import standard_branch
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ExperienceRule, Rule
from prism.models.run import RuleCheck, RuleResult


@dataclass(frozen=True)
class StudentFacts:
    """None means we don't know. It is never treated as zero or as a failure."""

    cgpa: float | None = None
    branch: str | None = None
    batch: int | None = None
    experience_months: int | None = None


def check_rules(rules: Sequence[Rule], facts: StudentFacts) -> tuple[RuleCheck, ...]:
    return tuple(
        RuleCheck(rule=rule.type, result=_check(rule, facts), blocking=rule.blocking)
        for rule in rules
    )


def eligibility(checks: Sequence[RuleCheck]) -> Literal["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"]:
    results = {check.result for check in checks if check.blocking}
    if "FAIL" in results:
        return "NOT_ELIGIBLE"
    return "UNKNOWN" if "UNKNOWN" in results else "ELIGIBLE"


def _check(rule: Rule, facts: StudentFacts) -> RuleResult:
    match rule:
        case BatchRule():
            return _result(facts.batch, lambda batch: batch in rule.any_of)
        case CgpaRule():
            return _result(facts.cgpa, lambda cgpa: cgpa >= rule.value)
        case BranchRule():
            return _check_branch(rule, facts.branch)
        case ExperienceRule():
            return _result(facts.experience_months, lambda months: months >= rule.value)


def _check_branch(rule: BranchRule, written: str | None) -> RuleResult:
    """Both sides are typed by people, so "Computer Science" must match a rule for CSE."""
    if written is None or not written.strip():
        return "UNKNOWN"
    if _plain_branch(written) in {_plain_branch(branch) for branch in rule.any_of}:
        return "PASS"
    # A name we can't place, such as "Comp. Sc.", may well be an allowed branch.
    return "FAIL" if standard_branch(written) else "UNKNOWN"


def _plain_branch(written: str) -> str:
    return standard_branch(written) or " ".join(written.casefold().split())


def _result[T](fact: T | None, passes: Callable[[T], bool]) -> RuleResult:
    if fact is None:
        return "UNKNOWN"
    return "PASS" if passes(fact) else "FAIL"
