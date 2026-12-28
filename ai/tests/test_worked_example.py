"""The example in buildPlan.md section 11.9, number by number."""

import numpy as np
import pytest

from prism.engine.confidence import confidence_index
from prism.engine.fit import fit_scores, requirement_match
from prism.engine.groups import Candidate, core_used, group_student, positions
from prism.engine.score import score_resume
from tests.build import SETTINGS, item, mark

ITEMS = [
    *(item(name, core=True) for name in ("language", "framework", "project")),
    *(item(name) for name in ("git", "apis", "databases")),
    *(item(name, "NICE") for name in ("genai", "agents", "testing")),
]
CREDITS = {
    "P": [1, 1, 1, 1, 1, 1, 0.6, 0.3, 0.4],
    "T": [1, 0.5, 1, 1, 0.6, 0.6, 1, 1, 0.7],
    "Q": [0.6, 0.6, 1, 0.6, 0.6, 0.6, 0.6, 0.6, 0.2],
    "R": [1, 1, 1, 0, 1, 0, 0, 0.1, 0],
    "U": [0, 0, 0.3, 0, 0, 0.6, 0, 0, 0],
}
COS = np.array([0.71, 0.72, 0.74, 0.66, 0.55])
KW = np.array([18.0, 20, 26, 11, 4])
# One letter per item: a result, b used, c related, d listed, e not shown.
ANSWERS = {"P": "aaabbadeb", "T": "acabddaab", "R": "abbebeeee", "Q": "ddbddddde"}
EXPECTED = {
    "P": (84.1, "STRONG", 100),
    "T": (76.4, "GOOD", 56),
    "R": (53.3, "PARTIAL", 100),
    "Q": (40.7, "PARTIAL", 22),
}


def test_fit() -> None:
    req = requirement_match(ITEMS, np.array(list(CREDITS.values())), SETTINGS.fit)
    assert req == pytest.approx([0.92, 0.81, 0.66, 0.67, 0.11], abs=0.005)
    fit = fit_scores(req, COS, KW, SETTINGS.fit)
    assert fit == pytest.approx([0.71, 0.62, 0.61, -0.15, -1.79], abs=0.0051)


@pytest.mark.parametrize("student", EXPECTED)
def test_score_group_and_confidence(student: str) -> None:
    marks = {i.id: mark(i.id, **{a: 1}) for i, a in zip(ITEMS, ANSWERS[student], strict=True)}
    score = score_resume(ITEMS, marks, SETTINGS.score)
    grouping = group_student("ELIGIBLE", False, ITEMS, marks, score, SETTINGS.groups)
    expected_score, expected_group, expected_confidence = EXPECTED[student]
    assert score == pytest.approx(expected_score, abs=0.05)
    assert grouping.group == expected_group
    index = confidence_index(ITEMS, marks, SETTINGS)
    assert index == pytest.approx(expected_confidence, abs=0.5)


def test_real_use_ends_above_a_long_skill_list_with_a_better_fit() -> None:
    fits = {"P": 0.71, "T": 0.62, "Q": 0.61, "R": -0.15}
    candidates = []
    for student, answers in ANSWERS.items():
        marks = {i.id: mark(i.id, **{a: 1}) for i, a in zip(ITEMS, answers, strict=True)}
        score = score_resume(ITEMS, marks, SETTINGS.score)
        group = group_student("ELIGIBLE", False, ITEMS, marks, score, SETTINGS.groups).group
        used = core_used(ITEMS, marks, SETTINGS.groups)
        candidates.append(Candidate(student, group, score, used, fits[student]))
    assert positions(candidates) == {"P": 1, "T": 2, "R": 3, "Q": 4}
