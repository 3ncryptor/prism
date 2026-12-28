"""The final score. Spec: buildPlan.md section 11.3.

M = weighted average of the must-have marks (core counts double)
N = average of the nice-to-have marks
    S = 100 x ((1 - w) x M + w x N)
    w = 0.2, or less when there are few nice-to-have items: one of them never counts for more
        than three quarters of a must-have item
"""

from collections.abc import Collection, Sequence

from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, ItemMark
from prism.models.settings import MarkSettings, ScoreSettings


def mark_from_chances(chances: Chances, settings: MarkSettings) -> float:
    """An unsure answer earns part of the mark instead of falling to zero."""
    mark = (
        settings.a_result * chances.a
        + settings.b_used * chances.b
        + settings.c_related * chances.c
        + settings.d_listed * chances.d
        + settings.e_not_shown * chances.e
    )
    return min(1.0, mark)


def must_weights(items: Sequence[ChecklistItem], settings: ScoreSettings) -> dict[str, float]:
    """If the JD marks nothing as core, every must-have counts the same."""
    return {
        item.id: settings.core_weight if item.core else 1.0 for item in items if item.kind == "MUST"
    }


def score_resume(
    items: Sequence[ChecklistItem],
    marks: dict[str, ItemMark],
    settings: ScoreSettings,
    experience: float | None = None,
) -> float | None:
    """0 to 100. Items nobody checked are left out. None if there is nothing to score.

    `experience` is the share of the asked months the student has, or None if the JD asks for none.
    """
    checked = [item for item in items if marks[item.id].is_checked]
    weights = must_weights(checked, settings)
    must = _average({item_id: marks[item_id].mark for item_id in weights}, weights)
    nice_ids = [item.id for item in checked if item.kind == "NICE"]
    nice = _average({i: marks[i].mark for i in nice_ids}, dict.fromkeys(nice_ids, 1.0))
    if must is None:
        # Without a must-have the nice-to-have items are all there is to go on.
        skills = nice
    elif nice is None:
        skills = must
    else:
        share = nice_share(sum(weights.values()), len(nice_ids), settings)
        skills = (1 - share) * must + share * nice
    if skills is None:
        return None
    if experience is not None:
        skills = (1 - settings.experience_max) * skills + settings.experience_max * experience
    return 100 * skills


def nice_share(must_weight: float, nice_count: int, settings: ScoreSettings) -> float:
    """Without the limit, a JD's only nice-to-have would be worth more than a must-have."""
    most = settings.nice_item_max * nice_count
    return min(settings.nice, most / (must_weight + most))


def experience_share(
    entries: Sequence[ProofItem],
    proof_ids: Collection[str],
    must_proof_ids: Collection[str],
    months_asked: int,
    settings: ScoreSettings,
) -> float:
    """Only work that proves a checklist item counts, so unrelated jobs add nothing."""
    months = sum(e.months or 0 for e in entries if e.type == "JOB" and e.id in proof_ids)
    projects = sum(
        e.type == "PROJECT" and e.has_outcome and e.id in must_proof_ids for e in entries
    )
    credit = min(settings.project_months_max, settings.months_per_project * projects)
    return min(1.0, (months + credit) / months_asked)


def _average(values: dict[str, float], weights: dict[str, float]) -> float | None:
    if not values:
        return None
    return sum(values[key] * weights[key] for key in values) / sum(weights.values())
