"""Keyword score: shared words count, rare words count more. Spec: buildPlan.md section 11.0."""

import math
import re
from collections import Counter
from collections.abc import Collection, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

K1 = 1.2  # how fast repeating a word stops helping
B = 0.75  # how much a long resume is marked down for its length

# Keeps c++, c#, node.js and k8s whole, and drops a full stop at the end of a sentence.
_WORD = re.compile(r"[a-z0-9](?:[a-z0-9+#.]*[a-z0-9+#])?")


def words(text: str) -> list[str]:
    return _WORD.findall(text.lower())


@dataclass(frozen=True)
class WordCounts:
    """All that a score needs from one text, so that the text itself needn't stay in memory."""

    found: Counter[str]  # only the words asked for
    length: int


def count_words(document: str, asked: Collection[str]) -> WordCounts:
    all_words = words(document)
    return WordCounts(Counter(word for word in all_words if word in asked), len(all_words))


def bm25_scores(query: str, documents: Sequence[str]) -> NDArray[np.float64]:
    """One score per document. Word rarity is counted inside the documents given."""
    asked = frozenset(words(query))
    return scores_from_counts(query, [count_words(document, asked) for document in documents])


def scores_from_counts(query: str, counts: Sequence[WordCounts]) -> NDArray[np.float64]:
    if not counts:
        return np.empty(0)
    lengths = np.array([count.length for count in counts], dtype=np.float64)
    relative_length = lengths / (lengths.mean() or 1)
    scores = np.zeros(len(counts))
    for word, times_asked in Counter(words(query)).items():
        found = np.array([count.found[word] for count in counts], dtype=np.float64)
        documents_with_word = np.count_nonzero(found)
        if documents_with_word == 0:
            continue
        rarity = math.log(
            1 + (len(counts) - documents_with_word + 0.5) / (documents_with_word + 0.5)
        )
        saturation = found * (K1 + 1) / (found + K1 * (1 - B + B * relative_length))
        scores += times_asked * rarity * saturation
    return scores
