"""Merge several ordered lists into one. Spec: buildPlan.md section 12.1, D89.

Reciprocal rank fusion: only places count, because a keyword score and a similarity can't be
added. `$rankFusion` is not used, because plain MongoDB 8.0 refuses it.
"""

from collections import defaultdict
from collections.abc import Sequence

RANK_CONSTANT = 60  # the usual value: the first few places differ little from each other


def fuse(rankings: Sequence[Sequence[str]], weights: Sequence[float] | None = None) -> list[str]:
    """Best first. An ID that is high in several lists beats one that is first in a single list."""
    scores: dict[str, float] = defaultdict(float)
    for ranking, weight in zip(rankings, weights or [1.0] * len(rankings), strict=True):
        for place, id_ in enumerate(ranking, start=1):
            scores[id_] += weight / (RANK_CONSTANT + place)
    return sorted(scores, key=lambda id_: (-scores[id_], id_))
