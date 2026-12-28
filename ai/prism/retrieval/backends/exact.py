"""Search that compares the question with every entry. Spec: buildPlan.md section 12.1.

It needs no search index, so it works on the plain MongoDB used for development and tests, and it
can't miss an entry. Atlas search replaces it only where reading all vectors costs too much.
"""

from collections.abc import Callable, Collection, Sequence
from typing import Any

import numpy as np
from pymongo.database import Database

from prism.models.proof import WORK_TYPES
from prism.retrieval.backends import Found
from prism.retrieval.bm25 import WordCounts, count_words, scores_from_counts, words
from prism.retrieval.embed import MODEL_NAME, Vectors, embed_queries
from prism.retrieval.fuse import fuse

BATCH = 500  # entries in memory at once. What is kept of each is a few numbers
RANKED = 200  # places of each list that are merged

type Fields = dict[str, Any]


class ExactSearch:
    def __init__(
        self,
        database: Database[Fields],
        embed: Callable[[Sequence[str]], Vectors] = embed_queries,
    ) -> None:
        self._entries = database["proofItems"]
        self._embed = embed

    def search(
        self, query: str, version_ids: Collection[str], *, only_work: bool, limit: int
    ) -> list[Found]:
        chosen: Fields = {"resumeVersionId": {"$in": list(version_ids)}, "isPublished": True}
        if only_work:
            chosen = {**chosen, "type": {"$in": sorted(WORK_TYPES)}}
        fields = {"resumeVersionId": 1, "text": 1, "vector": 1, "moreVectors": 1, "vectorModel": 1}

        asked, question = frozenset(words(query)), self._embed([query])[0]
        versions: dict[str, str] = {}
        counts: list[WordCounts] = []
        near: list[float] = []
        for record in self._entries.find(chosen, fields, batch_size=BATCH):
            versions[record["_id"]] = record["resumeVersionId"]
            counts.append(count_words(record["text"], asked))
            near.append(_nearness(question, record))

        ids = list(versions)
        by_words = _best(ids, scores_from_counts(query, counts), above=0)
        by_meaning = _best(ids, np.array(near), above=-np.inf)
        with_words = set(by_words)
        merged = fuse([by_words[:RANKED], by_meaning[:RANKED]])[:limit]
        return [Found(id_, versions[id_], id_ in with_words) for id_ in merged]


def _nearness(question: np.ndarray, record: Fields) -> float:
    """Of the closest piece. A vector of another model can't be compared, so it doesn't count."""
    if record.get("vectorModel") != MODEL_NAME or not record.get("vector"):
        return -np.inf
    pieces = (record["vector"], *(record.get("moreVectors") or ()))
    return max(float(question @ piece.as_vector(return_numpy=True).data) for piece in pieces)


def _best(ids: Sequence[str], scores: np.ndarray, *, above: float) -> list[str]:
    ranked = sorted(zip(ids, scores.tolist(), strict=True), key=lambda pair: (-pair[1], pair[0]))
    return [id_ for id_, score in ranked if score > above]
