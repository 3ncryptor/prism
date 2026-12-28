"""The systems being compared. Spec: buildPlan.md section 16.2.

A system takes one JD and all resumes, and returns one score per resume.
S3 and S4 are added in feature 3.3, S5 and S6 in 5.3.
"""

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from evals.datasets import Dataset
from prism.retrieval.bm25 import bm25_scores
from prism.retrieval.embed import embed_texts

type Scores = dict[str, dict[str, float]]  # job ID to resume ID to score
type Embed = Callable[[Sequence[str]], NDArray[np.float32]]


def keywords(data: Dataset) -> Scores:
    texts = list(data.resumes.values())
    return {job: _by_id(data, bm25_scores(text, texts)) for job, text in data.jobs.items()}


def whole_resume_cosine(data: Dataset, embed: Embed = embed_texts) -> Scores:
    """The common first idea: one vector per resume. Text past 512 tokens is ignored."""
    resumes = embed(list(data.resumes.values()))
    jobs = embed(list(data.jobs.values()))
    return {job: _by_id(data, row) for job, row in zip(data.jobs, jobs @ resumes.T, strict=True)}


def _by_id(data: Dataset, scores: NDArray[np.floating]) -> dict[str, float]:
    return dict(zip(data.resumes, scores.tolist(), strict=True))


SYSTEMS: dict[str, tuple[str, Callable[[Dataset], Scores]]] = {
    "S1": ("Keywords only", keywords),
    "S2": ("One vector per resume, cosine", whole_resume_cosine),
}
