"""Turn scores into a saved report. Shape: buildPlan.md section 16.5."""

import json
import math
import subprocess
from collections.abc import Callable, Mapping
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from evals.datasets import Dataset
from evals.metrics import (
    Range,
    average_precision,
    bootstrap_range,
    ndcg_at,
    rank_ids,
    recall_at,
    to_hits,
)
from evals.systems import Scores

REPORTS = Path(__file__).parent / "reports"


@dataclass(frozen=True)
class Metric:
    range: Range
    worst_job: str
    per_job: dict[str, float]


@dataclass(frozen=True)
class Report:
    system: str
    set: str
    commit: str
    data_version: str
    metrics: dict[str, Metric]


# "Found at 2x" is the share of right resumes in a list twice as long as their number.
METRICS: dict[str, Callable[[np.ndarray], float]] = {
    "MAP": average_precision,
    "nDCG@10": lambda hits: ndcg_at(hits, 10),
    "Recall@20": lambda hits: recall_at(hits, 20),
    "Recall@24": lambda hits: recall_at(hits, 24),  # on E2, the same share as 60 of 500
    "Recall@60": lambda hits: recall_at(hits, 60),
    "Recall@120": lambda hits: recall_at(hits, 120),
    "Found at 1x": lambda hits: recall_at(hits, int(hits.sum())),
    "Found at 2x": lambda hits: recall_at(hits, 2 * int(hits.sum())),
    "Found at 3x": lambda hits: recall_at(hits, 3 * int(hits.sum())),
}


def make_report(system: str, data: Dataset, scores: Scores) -> Report:
    if set(scores) != set(data.jobs):
        raise ValueError("a system must score every job")
    hits = {job: to_hits(rank_students(data, job, scores[job]), data.right[job]) for job in scores}
    metrics = {name: _measure(score, hits) for name, score in METRICS.items()}
    return Report(system, data.name, current_commit(), data.version, metrics)


def rank_students(data: Dataset, job_id: str, scores: Mapping[str, float]) -> list[str]:
    """Best first. A student counts with their best resume. One that the system never looked at
    comes last, because the officer would not find them either."""
    excluded = data.excluded(job_id)
    best = {data.student_of(i): -math.inf for i in data.resumes}
    for resume_id, score in scores.items():
        student_id = data.student_of(resume_id)
        best[student_id] = max(best[student_id], score)
    return rank_ids({i: score for i, score in best.items() if i not in excluded})


def compare(first: Report, second: Report, metric: str) -> Range:
    """Second minus first, job by job. A real difference has a range without zero."""
    before, after = first.metrics[metric].per_job, second.metrics[metric].per_job
    if first.data_version != second.data_version or before.keys() != after.keys():
        raise ValueError("reports use different data")
    return bootstrap_range([after[job] - before[job] for job in before])


def save(report: Report) -> Path:
    path = REPORTS / f"{report.set}-{report.system}.json"
    path.write_text(json.dumps(asdict(report), indent=2) + "\n")
    return path


def _measure(score: Callable[[np.ndarray], float], hits: dict[str, np.ndarray]) -> Metric:
    per_job = {job: score(found) for job, found in hits.items()}
    if any(math.isnan(value) for value in per_job.values()):
        raise ValueError("a metric could not be calculated")
    worst = min(per_job, key=lambda job: (per_job[job], job))
    return Metric(bootstrap_range(list(per_job.values())), worst, per_job)


def current_commit() -> str:
    """The commit that made this result, marked when the code had unsaved changes. Other reports
    don't count, or saving the first one would mark all the later ones."""
    commit = _git("rev-parse", "--short", "HEAD")
    changed = _git(
        "status", "--porcelain", "--untracked-files=no", "--", ":/", f":(exclude){REPORTS}"
    )
    return f"{commit or 'unknown'}{'-dirty' if changed else ''}"


def _git(*arguments: str) -> str:
    command = ["git", *arguments]
    return subprocess.run(command, capture_output=True, text=True, check=False).stdout.strip()  # noqa: S603
