"""Experiments that need no AI: X3, X9, X10, and two choices inside our own matching.

Each is a set of trials: the same matching with one thing changed. The others are compared with the
first trial, and `rule` was written before the first run. All trials are saved, not only the best.
Spec: buildPlan.md section 20. The first part of X4 is in fairness_swaps.py.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from random import Random

import numpy as np

from evals.datasets import Dataset
from evals.engine_inputs import make_jobs, make_students
from evals.systems import Scores, v1_without_ai
from evals.vectors import cached_embed
from prism.engine.fit import Numbers, fit_scores, z_scores
from prism.engine.match import (
    Job,
    Resume,
    code_marks,
    measure,
    place_by_fit,
    rank_students,
    requirement_values,
)
from prism.jobs.read_resume import texts_to_embed
from prism.models.settings import FitSettings, Settings
from prism.retrieval.embed import count_tokens
from prism.retrieval.match_vectors import embed_groups
from prism.retrieval.pieces import cut
from prism.retrieval.similarity import closest, text_similarity

SETTINGS = Settings()


@dataclass(frozen=True)
class Experiment:
    id: str
    question: str
    rule: str
    run: Callable[
        [Dataset], dict[str, Scores]
    ]  # trial name to scores. The others are compared with the first
    sets: tuple[str, ...] = ("E1", "E2")
    note: str = ""
    decision: str = ""  # written after the run


@dataclass(frozen=True)
class Pool:
    """The resumes that compete for one job, and their signals as arrays."""

    job: Job
    resumes: list[Resume]
    req: Numbers
    cos: Numbers
    kw: Numbers

    def scores(self, fit: Numbers) -> dict[str, float]:
        return {resume.id: float(value) for resume, value in zip(self.resumes, fit, strict=True)}


def make_pools(data: Dataset) -> dict[str, Pool]:
    students = make_students(data)
    pools = {}
    for job_id, job in make_jobs(data).items():
        excluded = data.excluded(job_id)
        resumes = [r for student in students if student.id not in excluded for r in student.resumes]
        signals = measure(job, resumes)
        req = requirement_values(job.checklist, resumes, signals.near, SETTINGS)
        pools[job_id] = Pool(job, resumes, req, signals.cos, signals.kw)
    return pools


def compare_vectors(data: Dataset) -> dict[str, Scores]:
    """One vector per entry, as stored for search, against the plan: pieces of the text for `cos`
    and lines for `near`."""
    ids = list(data.parts)
    entries = embed_groups(
        [
            [text for entry in part.entries for text in texts_to_embed(entry, count_tokens)]
            for part in data.parts.values()
        ],
        cached_embed,
    )
    pools = make_pools(data)
    trials: dict[str, Scores] = {
        name: {} for name in ("entries", "pieces and lines (plan)", "pieces only", "lines only")
    }
    for job_id, pool in pools.items():
        rows = [ids.index(resume.id) for resume in pool.resumes]
        cos = np.array([text_similarity(pool.job.text_vectors, entries[row]) for row in rows])
        near = np.array([closest(pool.job.item_vectors, entries[row]) for row in rows], dtype=float)
        req = requirement_values(pool.job.checklist, pool.resumes, near, SETTINGS)
        mixes = ((req, cos), (pool.req, pool.cos), (req, pool.cos), (pool.req, cos))
        for name, (some_req, some_cos) in zip(trials, mixes, strict=True):
            fit = fit_scores(some_req, some_cos, pool.kw, SETTINGS.fit)
            trials[name][job_id] = pool.scores(fit)
    return trials


def compare_cutting(data: Dataset) -> dict[str, Scores]:
    """X3. Cosine of the whole text: cut into pieces of 450 tokens, or cut off at 512."""
    pieces = _embed_parts(data, lambda text: cut(text, count_tokens))
    whole = _embed_parts(data, lambda text: [text])
    trials: dict[str, Scores] = {"cut off at 512": {}, "cut into pieces": {}}
    for job_id, job in make_jobs(data).items():
        for name, vectors in zip(trials, (whole, pieces), strict=True):
            similar = [text_similarity(job.text_vectors, rows) for rows in vectors]
            trials[name][job_id] = dict(zip(data.parts, similar, strict=True))
    return trials


def compare_weights(data: Dataset) -> dict[str, Scores]:
    """X10. Exactly the four mixes named in the plan."""
    titles = cached_embed([data.titles[job_id] for job_id in data.jobs])
    mixes = {
        "50/25/25 (D51)": SETTINGS.fit,
        "90% requirements": FitSettings(req=0.9, cos=0.05, kw=0.05),
        "equal, three signals": FitSettings(req=1 / 3, cos=1 / 3, kw=1 / 3),
    }
    trials: dict[str, Scores] = {name: {} for name in (*mixes, "equal, with title")}
    for title, (job_id, pool) in zip(titles, make_pools(data).items(), strict=True):
        for name, mix in mixes.items():
            trials[name][job_id] = pool.scores(fit_scores(pool.req, pool.cos, pool.kw, mix))
        closest_title = np.array([closest(title[None], r.lines)[0] for r in pool.resumes])
        signals = (pool.req, pool.cos, pool.kw, closest_title.astype(float))
        total = np.sum([z_scores(signal) for signal in signals], axis=0)
        trials["equal, with title"][job_id] = pool.scores(total / len(signals))
    return trials


def compare_order(data: Dataset) -> dict[str, Scores]:
    """With AI off: order the list by fit, or by the group and score from code marks?"""
    by_score: Scores = {}
    students = make_students(data)
    for job_id, job in make_jobs(data).items():
        placed = place_by_fit(job, students, SETTINGS)
        marks = {
            resume.id: code_marks(job.checklist, resume, SETTINGS)
            for place in placed
            if place.fits
            for resume in place.student.resumes
        }
        ranked = rank_students(job.checklist, placed, marks, SETTINGS, order="SCORE")
        by_score[job_id] = {
            r.resume_id: -float(r.position) for r in ranked if r.resume_id and r.position
        }
    return {"by fit": v1_without_ai(data), "by group and score": by_score}


# How near two kinds of role are. Not listed: 0. A general resume is near to everything.
_NEAR_ROLES = {
    frozenset({"SDE", "AI"}): 2,
    frozenset({"AI", "DATA"}): 2,
    frozenset({"PRODUCT", "CONSULTING"}): 2,
    frozenset({"SDE", "DATA"}): 1,
    frozenset({"SDE", "PRODUCT"}): 1,
    frozenset({"DATA", "CONSULTING"}): 1,
}


def with_general_resumes(data: Dataset) -> Dataset:
    """X9 needs general resumes, and E2 has none. A quarter of the students get one: the last of
    their resumes loses its role tag."""
    last = {part.student_id: resume_id for resume_id, part in data.parts.items()}
    chosen = Random(9).sample(sorted(last), len(last) // 4)  # noqa: S311 - must be repeatable
    general = {last[student_id] for student_id in chosen}
    parts = {i: replace(p, role=None) if i in general else p for i, p in data.parts.items()}
    return replace(data, parts=parts)


def compare_tag_rules(data: Dataset) -> dict[str, Scores]:
    """X9. A resume that a rule leaves out gets no score. The fit itself stays the same."""
    data = with_general_resumes(data)
    fits = v1_without_ai(data)
    trials: dict[str, Scores] = {}
    for name, rule in TAG_RULES.items():
        trials[name] = {}
        for job_id, scores in fits.items():
            wanted = data.checklists[job_id].role_tags
            kept = resumes_checked(data, wanted, rule)
            trials[name][job_id] = {i: fit for i, fit in scores.items() if i in kept}
    return trials


def closeness(role: str | None, wanted: Sequence[str]) -> float:
    if role is None:
        return 1.5
    if role in wanted:
        return 3
    return max((_NEAR_ROLES.get(frozenset({role, tag}), 0) for tag in wanted), default=0)


type TagRule = Callable[[str | None, Sequence[str], float], bool]

# Each says whether to check a resume, from its tag, the job's tags and the student's closest tag.
TAG_RULES: dict[str, TagRule] = {
    "all resumes (today)": lambda role, wanted, best: True,
    "exact tag": lambda role, wanted, best: role in wanted,
    "exact tag or general (v0.1)": lambda role, wanted, best: role in wanted or role is None,
    "closest tag": lambda role, wanted, best: closeness(role, wanted) == best,
}


def resumes_checked(data: Dataset, wanted: Sequence[str], rule: TagRule) -> set[str]:
    best: dict[str, float] = {}
    for part in data.parts.values():
        best[part.student_id] = max(best.get(part.student_id, 0), closeness(part.role, wanted))
    return {i for i, p in data.parts.items() if rule(p.role, wanted, best[p.student_id])}


def _embed_parts(data: Dataset, split: Callable[[str], list[str]]) -> list[np.ndarray]:
    return embed_groups([split(part.text) for part in data.parts.values()], cached_embed)


EXPERIMENTS = (
    Experiment(
        "vectors",
        "Is one vector per resume entry enough, or do we need pieces for cos and lines for near?",
        "Keep entries, which are stored anyway, unless the plan's version has a better MAP or"
        " Recall@60 with a range above zero.",
        compare_vectors,
        note="The last two trials change one half each, to show where a difference comes from.",
        decision="The plan's version is better on both sets, so the engine uses it. Pieces help on"
        " E2, lines on E1.",
    ),
    Experiment(
        "X3",
        "Cosine alone: is a resume cut into pieces better than one cut off at 512 tokens?",
        "Change only if the gain is beyond noise.",
        compare_cutting,
        note="The other half of X3, local against Gemini embeddings, needs the network and was"
        " not run. 243 of the 472 resumes in E1 reach 512 tokens. In E2 the longest has 461, so"
        " only E1 can answer this.",
        decision="No gain on E1. Pieces stay, because a short resume is one piece anyway, and they"
        " keep the end of a long one, but we can't claim that they rank better.",
    ),
    Experiment(
        "X10",
        "Which fit weights work best with AI off?",
        "Highest Recall@120. A tie, or a gain within noise, keeps D51.",
        compare_weights,
        note="These four mixes are the only ones tried.",
        decision="Keep D51: no mix has a better Recall@120 beyond noise. 90% requirements orders"
        " better on E2 and worse on E1, so it is worth another look with real JDs.",
    ),
    Experiment(
        "order",
        "With AI off, should the list be ordered by fit or by the score from code marks?",
        "Keep fit, as the plan says, unless the score has a better MAP beyond noise.",
        compare_order,
        sets=("E2",),
        note="E1 names few skills that our list knows, so code can hardly mark it.",
        decision="Keep fit. Code marks see only named skills, and the product job has one of those"
        " among eight requirements.",
    ),
    Experiment(
        "X9",
        "Do role tags help or hurt, when they decide which resumes are looked at?",
        "Tags may never raise the number of missed students.",
        compare_tag_rules,
        sets=("E2",),
        note="E2 has no general resumes, so a quarter of the students were given one. Its extra"
        " resumes also have random tags, so real tags may work better than this.",
        decision="Keep checking all resumes. Exact tags miss more good students. The closest tag"
        " missed none in 60 here with half the work, so it stays the plan for a high load.",
    ),
)
