"""Ranking scores with ranges. Spec: buildPlan.md sections 16.3 and 16.4.

A ranking is a list of 1 (right resume) and 0 (wrong resume), best place first.
Checked against ranx, the scorer TalentCLEF uses (tests/fixtures/ranking_scores.json).
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

RESAMPLES = 10_000


@dataclass(frozen=True)
class Range:
    """An average with the 95% range it could have had with other jobs like these."""

    mean: float
    low: float
    high: float


def rank_ids(scores: Mapping[str, float]) -> list[str]:
    """Best first. Equal scores are ordered by ID, so the same scores always give the same list."""
    return sorted(scores, key=lambda item: (-scores[item], item))


def to_hits(ranked: Sequence[str], right: set[str]) -> NDArray[np.int_]:
    """Every right resume must be in the ranking, or the scores would hide the missing ones."""
    missing = right.difference(ranked)
    if missing:
        raise ValueError(f"{len(missing)} right answers are not in the ranking")
    return np.array([item in right for item in ranked], dtype=np.int_)


def average_precision(hits: ArrayLike) -> float:
    found = np.asarray(hits)
    if found.sum() == 0:
        return 0.0
    precision = np.cumsum(found) / np.arange(1, len(found) + 1)
    return float((precision * found).sum() / found.sum())


def recall_at(hits: ArrayLike, size: int) -> float:
    found = np.asarray(hits)
    return float(found[:size].sum() / found.sum()) if found.sum() else 0.0


def ndcg_at(hits: ArrayLike, size: int) -> float:
    found = np.asarray(hits)
    if found.sum() == 0:
        return 0.0
    discount = 1 / np.log2(np.arange(2, len(found) + 2))
    best = discount[: min(size, int(found.sum()))].sum()
    return float((found * discount)[:size].sum() / best)


def bootstrap_range(per_job: ArrayLike, seed: int = 0) -> Range:
    """Resample the jobs. For two systems, pass the per-job differences to get a paired range."""
    values = np.asarray(per_job, dtype=np.float64)
    if values.size == 0:
        raise ValueError("needs at least one job")
    picks = np.random.default_rng(seed).integers(0, values.size, (RESAMPLES, values.size))
    low, high = np.percentile(values[picks].mean(axis=1), [2.5, 97.5])
    return Range(float(values.mean()), float(low), float(high))
