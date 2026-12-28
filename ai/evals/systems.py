"""The systems being compared. Spec: buildPlan.md section 16.2.

A system takes one JD and all resumes, and returns one score per resume. It may leave out a resume
it never looks at. S5 and S6 are added in feature 5.3.
"""

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from evals.datasets import Dataset
from evals.engine_inputs import make_jobs, make_students
from evals.v01 import v01_scores
from evals.vectors import cached_embed
from prism.engine.match import place_by_fit
from prism.models.settings import Settings
from prism.retrieval.bm25 import bm25_scores

type Scores = dict[str, dict[str, float]]  # job ID to resume ID to score
type Embed = Callable[[Sequence[str]], NDArray[np.float32]]


def keywords(data: Dataset) -> Scores:
    texts = list(data.resumes.values())
    return {job: _by_id(data, bm25_scores(text, texts)) for job, text in data.jobs.items()}


def whole_resume_cosine(data: Dataset, embed: Embed = cached_embed) -> Scores:
    """The common first idea: one vector per resume. Text past 512 tokens is ignored."""
    resumes = embed(list(data.resumes.values()))
    jobs = embed(list(data.jobs.values()))
    return {job: _by_id(data, row) for job, row in zip(data.jobs, jobs @ resumes.T, strict=True)}


def v1_without_ai(data: Dataset, settings: Settings | None = None) -> Scores:
    """The order of the list when AI is off: fit. Marks from code alone don't change it."""
    students = make_students(data)
    return {
        job_id: {
            resume_id: fit
            for placed in place_by_fit(job, students, settings or Settings())
            for resume_id, fit in placed.fits.items()
        }
        for job_id, job in make_jobs(data).items()
    }


def _by_id(data: Dataset, scores: NDArray[np.floating]) -> dict[str, float]:
    return dict(zip(data.resumes, scores.tolist(), strict=True))


SYSTEMS: dict[str, tuple[str, Callable[[Dataset], Scores]]] = {
    "S1": ("Keywords only", keywords),
    "S2": ("One vector per resume, cosine", whole_resume_cosine),
    "S3": ("v0.1 scoring rules, with our reader and embedder", v01_scores),
    "S4": ("v1 without AI, ordered by fit", v1_without_ai),
}
