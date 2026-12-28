import json
from pathlib import Path

import pytest

from evals.metrics import (
    average_precision,
    bootstrap_range,
    ndcg_at,
    rank_ids,
    recall_at,
    to_hits,
)

CASES = json.loads((Path(__file__).parent / "fixtures" / "ranking_scores.json").read_text())


def test_average_precision_worked_out_by_hand() -> None:
    assert average_precision([1, 0, 1]) == pytest.approx((1 / 1 + 2 / 3) / 2)


@pytest.mark.parametrize("case", CASES["cases"])
def test_agrees_with_the_official_scorer(case: dict) -> None:
    hits = to_hits(rank_ids(case["scores"]), set(case["right"]))
    assert average_precision(hits) == pytest.approx(case["map"], abs=1e-9)
    assert ndcg_at(hits, 10) == pytest.approx(case["ndcg@10"], abs=1e-9)
    assert recall_at(hits, 20) == pytest.approx(case["recall@20"], abs=1e-9)


def test_a_right_answer_missing_from_the_ranking_is_an_error() -> None:
    with pytest.raises(ValueError, match="1 right answers"):
        to_hits(["a", "b"], {"a", "c"})


def test_ties_are_ordered_by_id() -> None:
    assert rank_ids({"b": 1.0, "a": 1.0, "c": 2.0}) == ["c", "a", "b"]


def test_no_right_answer_scores_zero() -> None:
    assert average_precision([0, 0]) == ndcg_at([0, 0], 10) == recall_at([0, 0], 1) == 0


def test_range_holds_the_mean_and_repeats_exactly() -> None:
    result = bootstrap_range([0.2, 0.4, 0.9])
    assert result.mean == pytest.approx(0.5)
    assert result.low < 0.5 < result.high
    assert bootstrap_range([0.2, 0.4, 0.9]) == result


def test_a_steady_gain_has_a_range_above_zero() -> None:
    assert bootstrap_range([0.05, 0.04, 0.06, 0.05]).low > 0


def test_range_needs_a_job() -> None:
    with pytest.raises(ValueError, match="at least one"):
        bootstrap_range([])
