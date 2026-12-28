"""One run of the matching, from resumes to an ordered list. Spec: buildPlan.md section 11.

    place_by_fit      rules, then fit: who is eligible, and which resume looks closest
    code_marks        one mark per requirement, from skill names alone
    rank_students     marks to score, group and confidence; one resume per student; the order

This module does no database, network or model work: the caller brings the text and the vectors.
The command line, the evaluation and the background job all call it, so they can't disagree.

Phase 5 puts AI between the first and the last step. It reads the resumes in the order of
`place_by_fit`, and its marks go to `rank_students` in place of `code_marks`, with order="SCORE".
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Literal

import numpy as np

from prism.engine.code_marks import code_mark
from prism.engine.confidence import confidence_index
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.engine.fit import Numbers, fit_scores, item_credit, nearness, requirement_match
from prism.engine.groups import Candidate, Order, best_resume, core_used, group_student, positions
from prism.engine.score import experience_share, score_resume
from prism.models.checklist import Checklist, ExperienceRule
from prism.models.proof import ProofItem
from prism.models.run import Group, ItemMark, RuleCheck
from prism.models.settings import Settings
from prism.retrieval.bm25 import bm25_scores
from prism.retrieval.embed import Vectors
from prism.retrieval.similarity import closest, text_similarity

type Marks = Mapping[str, ItemMark]  # checklist item ID to its mark


@dataclass(frozen=True)
class Job:
    checklist: Checklist
    text_vectors: Vectors  # the JD text, one row per piece
    item_vectors: Vectors  # one row per checklist item, in the same order


@dataclass(frozen=True)
class Resume:
    id: str
    text: str  # redacted
    entries: tuple[ProofItem, ...]
    pieces: Vectors  # the whole text, one row per piece of at most 450 tokens
    lines: Vectors  # one row per line
    role: str | None = None
    needs_look: bool = False  # hidden text, or AI could not read it


@dataclass(frozen=True)
class Student:
    id: str
    facts: StudentFacts  # from the student's own record, not from a resume
    resumes: tuple[Resume, ...]  # at least one


@dataclass(frozen=True)
class Signals:
    """What fit is made of, before the resumes are compared with each other."""

    near: Numbers  # similarity, a row per resume and a column per checklist item
    cos: Numbers  # one value per resume
    kw: Numbers


@dataclass(frozen=True)
class Placed:
    """A student after the rules and fit. `fits` is empty when a rule excluded them."""

    student: Student
    rules: tuple[RuleCheck, ...]
    eligible: Literal["ELIGIBLE", "UNKNOWN", "NOT_ELIGIBLE"]
    fits: Mapping[str, float]  # resume ID to fit


@dataclass(frozen=True)
class StudentResult:
    student_id: str
    group: Group
    rules: tuple[RuleCheck, ...]
    # The rest is None or empty for a student who is not eligible
    position: int | None = None
    otherwise: Group | None = None  # for Needs a look: the group by marks alone
    resume_id: str | None = None
    fit: float | None = None
    score: float | None = None  # None also when no requirement could be checked
    confidence: float | None = None
    marks: Marks | None = None


def match_without_ai(
    job: Job, students: Sequence[Student], settings: Settings
) -> tuple[StudentResult, ...]:
    placed = place_by_fit(job, students, settings)
    marks = {
        resume.id: code_marks(job.checklist, resume, settings)
        for place in placed
        if place.fits
        for resume in place.student.resumes
    }
    return rank_students(job.checklist, placed, marks, settings, order="FIT")


def place_by_fit(job: Job, students: Sequence[Student], settings: Settings) -> tuple[Placed, ...]:
    """Fit compares resumes with each other, so excluded students are taken out first."""
    checks = [check_rules(job.checklist.rules, student.facts) for student in students]
    results = [eligibility(rules) for rules in checks]
    resumes = [
        resume
        for student, result in zip(students, results, strict=True)
        if result != "NOT_ELIGIBLE"
        for resume in student.resumes
    ]
    fits = resume_fits(job.checklist, resumes, measure(job, resumes), settings)
    fit_of = dict(zip((resume.id for resume in resumes), fits.tolist(), strict=True))
    return tuple(
        Placed(
            student, rules, result, {r.id: fit_of[r.id] for r in student.resumes if r.id in fit_of}
        )
        for student, rules, result in zip(students, checks, results, strict=True)
    )


def measure(job: Job, resumes: Sequence[Resume]) -> Signals:
    near = [closest(job.item_vectors, resume.lines) for resume in resumes]
    return Signals(
        near=np.array(near, dtype=np.float64).reshape(len(resumes), len(job.checklist.items)),
        cos=np.array([text_similarity(job.text_vectors, r.pieces) for r in resumes]),
        kw=bm25_scores(job.checklist.jd_text, [resume.text for resume in resumes]),
    )


def resume_fits(
    checklist: Checklist, resumes: Sequence[Resume], signals: Signals, settings: Settings
) -> Numbers:
    req = requirement_values(checklist, resumes, signals.near, settings)
    return fit_scores(req, signals.cos, signals.kw, settings.fit)


def requirement_values(
    checklist: Checklist, resumes: Sequence[Resume], similarity: Numbers, settings: Settings
) -> Numbers:
    items = checklist.items
    if not items or not resumes:
        return np.zeros(len(resumes))
    near = np.column_stack([nearness(column) for column in similarity.T])
    credits = np.array(
        [
            [
                item_credit(item, resume.entries, value, settings.fit)
                for item, value in zip(items, row, strict=True)
            ]
            for resume, row in zip(resumes, near, strict=True)
        ]
    )
    return requirement_match(items, credits, settings.fit)


def code_marks(checklist: Checklist, resume: Resume, settings: Settings) -> dict[str, ItemMark]:
    return {item.id: code_mark(item, resume.entries, settings) for item in checklist.items}


def rank_students(
    checklist: Checklist,
    placed: Sequence[Placed],
    marks: Mapping[str, Marks],
    settings: Settings,
    order: Order,
) -> tuple[StudentResult, ...]:
    """Everyone who came in is in the result: first the ordered list, then the not eligible.

    `marks` has the marks of every resume of every student who is not excluded, by resume ID.
    """
    chosen = [_best(checklist, place, marks, settings, order) for place in placed if place.fits]
    place_of = positions([candidate for candidate, _ in chosen], order)
    ranked = [replace(result, position=place_of[result.student_id]) for _, result in chosen]
    excluded = [
        StudentResult(place.student.id, "NOT_ELIGIBLE", place.rules)
        for place in placed
        if not place.fits
    ]
    return (*sorted(ranked, key=lambda r: (r.position, r.student_id)), *excluded)


def _best(
    checklist: Checklist,
    place: Placed,
    marks: Mapping[str, Marks],
    settings: Settings,
    order: Order,
) -> tuple[Candidate, StudentResult]:
    """The student's best resume for this job, once for sorting and once for showing."""
    results = {
        resume.id: _score(checklist, place, resume, marks[resume.id], settings)
        for resume in place.student.resumes
    }
    candidates = [
        Candidate(
            id=resume.id,
            group=results[resume.id].group,
            score=results[resume.id].score,
            core_used=core_used(checklist.items, marks[resume.id], settings.groups),
            fit=place.fits[resume.id],
            role=resume.role,
        )
        for resume in place.student.resumes
    ]
    best = best_resume(candidates, checklist.role_tags, settings.score.near_tie, order)
    return replace(best, id=place.student.id), results[best.id]


def _score(
    checklist: Checklist, place: Placed, resume: Resume, marks: Marks, settings: Settings
) -> StudentResult:
    items = checklist.items
    score = score_resume(
        items, marks, settings.score, _experience(checklist, resume, marks, settings)
    )
    grouping = group_student(
        place.eligible, resume.needs_look, items, marks, score, settings.groups
    )
    return StudentResult(
        student_id=place.student.id,
        group=grouping.group,
        rules=place.rules,
        otherwise=grouping.otherwise,
        resume_id=resume.id,
        fit=place.fits[resume.id],
        score=score,
        confidence=confidence_index(items, marks, settings),
        marks=marks,
    )


def _experience(
    checklist: Checklist, resume: Resume, marks: Marks, settings: Settings
) -> float | None:
    """The share of the asked months, or None if the JD asks for none."""
    asked = next((rule.value for rule in checklist.rules if isinstance(rule, ExperienceRule)), None)
    if asked is None:
        return None
    must = {item.id for item in checklist.items if item.kind == "MUST"}
    proof = {mark.item_id: mark.proof_item_id for mark in marks.values() if mark.proof_item_id}
    must_proof = {entry_id for item_id, entry_id in proof.items() if item_id in must}
    return experience_share(resume.entries, set(proof.values()), must_proof, asked, settings.score)
