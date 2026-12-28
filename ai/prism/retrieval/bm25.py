"""Keyword score: shared words count, rare words count more. Spec: buildPlan.md section 11.0."""

import math
import re
from collections import Counter
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

K1 = 1.2  # how fast repeating a word stops helping
B = 0.75  # how much a long resume is marked down for its length

# Keeps c++, c#, node.js and k8s whole, and drops a full stop at the end of a sentence.
_WORD = re.compile(r"[a-z0-9](?:[a-z0-9+#.]*[a-z0-9+#])?")


def words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


def bm25_scores(query: str, documents: Sequence[str]) -> NDArray[np.float64]:
    """One score per document. Word rarity is counted inside the documents given."""
    if not documents:
        return np.empty(0)
    counts = [Counter(words(document)) for document in documents]
    lengths = np.array([count.total() for count in counts], dtype=np.float64)
    relative_length = lengths / (lengths.mean() or 1)
    scores = np.zeros(len(documents))
    for word, times_asked in Counter(words(query)).items():
        found = np.array([count[word] for count in counts], dtype=np.float64)
        documents_with_word = np.count_nonzero(found)
        if documents_with_word == 0:
            continue
        rarity = math.log(
            1 + (len(documents) - documents_with_word + 0.5) / (documents_with_word + 0.5)
        )
        saturation = found * (K1 + 1) / (found + K1 * (1 - B + B * relative_length))
        scores += times_asked * rarity * saturation
    return scores
