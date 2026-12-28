import math

import pytest

from prism.retrieval.bm25 import bm25_scores, words


def test_keeps_technology_names_whole() -> None:
    assert words("Built it in C++, C#, Node.js and k8s.") == [
        "built", "it", "in", "c++", "c#", "node.js", "and", "k8s",
    ]  # fmt: skip


def test_matches_a_score_worked_out_by_hand() -> None:
    # "docker" is in 1 of 2 documents, once, and both have the average length of 2.
    scores = bm25_scores("docker", ["docker python", "java python"])
    assert scores.tolist() == pytest.approx([math.log(1 + 1.5 / 1.5), 0])


def test_a_rare_word_counts_more_than_a_common_one() -> None:
    documents = ["python docker", "python java", "python rust"]
    assert bm25_scores("docker", documents)[0] > bm25_scores("python", documents)[0] > 0


def test_repeating_a_word_helps_less_each_time() -> None:
    once, twice, many = bm25_scores("sql", ["sql a b c", "sql sql b c", "sql sql sql sql"])
    assert twice - once > (many - twice) / 2 > 0


def test_empty_input_gives_no_score_and_no_error() -> None:
    assert bm25_scores("python", []).tolist() == []
    assert bm25_scores("python", ["", ""]).tolist() == [0, 0]
    assert bm25_scores("", ["python"]).tolist() == [0]
