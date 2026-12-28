"""Put students in groups and in order. Spec: buildPlan.md sections 11.3 and 11.5."""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from typing import Literal

from prism.models.checklist import ChecklistItem
from prism.models.run import Group, ItemMark
from prism.models.settings import GroupSettings

GROUP_ORDER: tuple[Group, ...] = (
    "STRONG",
    "GOOD",
    "PARTIAL",
    "FEW",
    "NEEDS_LOOK",
    "NOT_ELIGIBLE",
)

# FIT when marks come from code alone, because they miss every skill that isn't named.
# SCORE once AI has read the resumes.
type Order = Literal["FIT", "SCORE"]


@dataclass(frozen=True)
class Grouping:
    group: Group
    otherwise: Group | None = None  # for Needs a look: the group the marks alone would give


@dataclass(frozen=True)
class Candidate:
    """One scored resume, or one student once the best resume is chosen."""

    id: str
    group: Group
    score: float | None
    core_used: int
    fit: float
    role: str | None = None


def core_items(items: Sequence[ChecklistItem]) -> list[ChecklistItem]:
    """If no item is marked core, every must-have is treated as core."""
    must = [item for item in items if item.kind == "MUST"]
    return [item for item in must if item.core] or must


def core_used(
    items: Sequence[ChecklistItem], marks: dict[str, ItemMark], settings: GroupSettings
) -> int:
    return sum(marks[item.id].used >= settings.strong_core_used for item in core_items(items))


def group_student(
    eligible: Literal["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"],
    needs_look: bool,
    items: Sequence[ChecklistItem],
    marks: dict[str, ItemMark],
    score: float | None,
    settings: GroupSettings,
) -> Grouping:
    """`needs_look` is true for hidden text, an unreadable file or a resume not read yet."""
    if eligible == "NOT_ELIGIBLE":
        return Grouping("NOT_ELIGIBLE")
    if score is None:
        return Grouping("NEEDS_LOOK")
    by_marks = _by_marks(items, marks, score, settings)
    if needs_look or eligible == "UNKNOWN":
        return Grouping("NEEDS_LOOK", otherwise=by_marks)
    return Grouping(by_marks)


def best_resume(
    resumes: Sequence[Candidate],
    role_tags: Collection[str],
    near_tie: float,
    order: Order = "SCORE",
) -> Candidate:
    """Highest score. When scores are close, the resume written for this role wins."""
    if order == "FIT":
        return min(resumes, key=lambda r: (-r.fit, r.role not in role_tags, r.id))
    top = max(_score(resume) for resume in resumes)
    close = [resume for resume in resumes if _score(resume) >= top - near_tie]
    return min(close, key=lambda r: (r.role not in role_tags, -_score(r), -r.fit, r.id))


def positions(candidates: Sequence[Candidate], order: Order = "SCORE") -> dict[str, int]:
    """1 is best. Candidates equal on everything share a position."""
    place = _by_fit if order == "FIT" else _by_score
    ordered = sorted(candidates, key=lambda candidate: (place(candidate), candidate.id))
    result: dict[str, int] = {}
    for index, candidate in enumerate(ordered):
        tied = index > 0 and place(candidate) == place(ordered[index - 1])
        result[candidate.id] = result[ordered[index - 1].id] if tied else index + 1
    return result


def _by_marks(
    items: Sequence[ChecklistItem],
    marks: dict[str, ItemMark],
    score: float,
    settings: GroupSettings,
) -> Group:
    core = core_items(items)
    # An item nobody checked can't make a student Strong, but it isn't held against them either.
    misses = sum(marks[i.id].is_checked and marks[i.id].mark < settings.good_core_min for i in core)
    if score >= settings.strong and core_used(items, marks, settings) == len(core):
        return "STRONG"
    if score >= settings.good and misses <= settings.good_core_misses:
        return "GOOD"
    return "PARTIAL" if score >= settings.partial else "FEW"


def _score(candidate: Candidate) -> float:
    return -1 if candidate.score is None else candidate.score


def _by_fit(candidate: Candidate) -> float:
    # Rounded so that a difference smaller than anyone could see doesn't decide a place.
    return -round(candidate.fit, 6)


def _by_score(candidate: Candidate) -> tuple[int, float, int, float]:
    return (
        GROUP_ORDER.index(candidate.group),
        -round(_score(candidate), 6),
        -candidate.core_used,
        -round(candidate.fit, 6),
    )
