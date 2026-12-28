"""Fit: who the AI reads first, and the order when AI is off. Spec: buildPlan.md section 11.0.

    fit = 0.50 x z(requirements) + 0.25 x z(cosine) + 0.25 x z(keywords)

z compares a resume with the others in the same run, so the three signals share one scale.
"""

from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.settings import FitSettings

type Numbers = NDArray[np.float64]


def z_scores(values: Numbers) -> Numbers:
    """How many standard deviations each value is above the average. All 0 if they are equal."""
    # Equal values can leave a tiny rounding error, which must not be blown up into a signal.
    if values.size == 0 or values.std() < 1e-12:
        return np.zeros_like(values)
    return (values - values.mean()) / values.std()


def nearness(similarity: Numbers) -> Numbers:
    """0 for a typical resume in this run, 1 for one in the top 5%."""
    if similarity.size == 0:
        return similarity
    middle, high = np.percentile(similarity, [50, 95])
    if high - middle < 1e-12:
        return np.zeros_like(similarity)
    return np.clip((similarity - middle) / (high - middle), 0, 1)


def item_credit(
    item: ChecklistItem, entries: Sequence[ProofItem], near: float, settings: FitSettings
) -> float:
    if not item.skills:
        return near
    credits = [_skill_credit(skill, entries, near, settings) for skill in item.skills]
    accepted = [_skill_credit(skill, entries, near, settings) for skill in item.accept_equivalents]
    if item.any_of or accepted:
        return max([*credits, *accepted])
    return sum(credits) / len(credits)


def requirement_match(
    items: Sequence[ChecklistItem], credits: Numbers, settings: FitSettings
) -> Numbers:
    """One value per resume. `credits` has a row per resume and a column per item."""
    if not items:
        return np.zeros(len(credits))
    weights = np.array([_weight(item, settings) for item in items])
    return credits @ weights / weights.sum()


def fit_scores(req: Numbers, cos: Numbers, kw: Numbers, settings: FitSettings) -> Numbers:
    return settings.req * z_scores(req) + settings.cos * z_scores(cos) + settings.kw * z_scores(kw)


def _skill_credit(
    skill: str, entries: Sequence[ProofItem], near: float, settings: FitSettings
) -> float:
    named = [entry for entry in entries if any(use.name == skill for use in entry.skills)]
    if any(entry.is_work for entry in named):
        return 1.0
    return settings.listed if named else settings.similar * near


def _weight(item: ChecklistItem, settings: FitSettings) -> float:
    if item.core:
        return settings.core
    return settings.must if item.kind == "MUST" else settings.nice
