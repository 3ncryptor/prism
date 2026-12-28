"""Exact cosine similarity. Spec: buildPlan.md section 11.0. Rows must have length 1."""

import numpy as np
from numpy.typing import NDArray

from prism.retrieval.embed import Vectors


def closest(queries: Vectors, passages: Vectors) -> NDArray[np.float32]:
    """For each query, the similarity of the passage nearest to it."""
    if len(passages) == 0:
        return np.zeros(len(queries), dtype=np.float32)
    return (queries @ passages.T).max(axis=1)


def text_similarity(job_pieces: Vectors, resume_pieces: Vectors) -> float:
    """Each piece of the JD is compared with its closest resume piece, then averaged."""
    return float(closest(job_pieces, resume_pieces).mean()) if len(job_pieces) else 0.0
