"""Claims and citations without proof are removed. Spec: buildPlan.md section 15.1."""

import pytest

from prism.assistant.checks import MAX_WORDS, NOTHING_PROVEN, check_answer
from prism.assistant.labels import Labels, Proof


@pytest.fixture
def labels() -> Labels:
    """S1 has p1 and p2, S2 has p3."""
    labels = Labels()
    for student, entry in (("asha", "a"), ("asha", "b"), ("dev", "c")):
        labels.for_student(student)
        labels.for_proof(Proof(entry, student, f"{student}-r"))
    return labels


@pytest.mark.parametrize(
    ("answer", "shown"),
    [
        ("S1 used React [p1].", "S1 used React [p1]."),
        ("S1 used React [p1, p2].", "S1 used React [p1] [p2]."),
        ("S1 used React (p1).", "S1 used React [p1]."),
        ("S1 used React. [p1]", "S1 used React [p1]."),
        ("**S1** used `React` [p1].", "S1 used React [p1]."),
        ("[S1] used React [P1].", "S1 used React [p1]."),
        # An ID nobody gave out, beside a real one
        ("S1 used React [p1][p99].", "S1 used React [p1]."),
        # Proof of another student
        ("S1 used React [p1] [p3].", "S1 used React [p1]."),
        ("Both S1 and S2 used React [p1] [p3].", "Both S1 and S2 used React [p1] [p3]."),
        # Anything else in brackets
        ("S1 used React [see resume] [p1].", "S1 used React [p1]."),
        ("S1 used React [[p1]].", "S1 used React [p1]."),
        ("S1 stored files in S3 [p1].", "S1 stored files in S3 [p1]."),
        # No proof, no ID
        ("S1 has no proof of Docker [p1].", "S1 has no proof of Docker."),
        (
            "S1 used React [p1], but no proof was found for Docker [p2].",
            "S1 used React [p1], but no proof was found for Docker.",
        ),
        # The engine's own results need none
        ("S1 has a score of 91.9 and is Strong.", "S1 has a score of 91.9 and is Strong."),
        ("S77 is not in this run.", "S77 is not in this run."),
        # The student is named in the line above
        ("S1:\n- React [p1]\n- SQL [p2]", "S1:\n- React [p1]\n- SQL [p2]"),
        ("I can help with this job's results.", "I can help with this job's results."),
        ("S1 ने React इस्तेमाल किया [p1]।", "S1 ने React इस्तेमाल किया [p1]।"),
    ],
)
def test_only_valid_citations_stay(labels: Labels, answer: str, shown: str) -> None:
    assert check_answer(answer, labels).text == shown


@pytest.mark.parametrize(
    "answer",
    [
        "S1 used Docker [p99].",
        "Yes. S1 used Docker in a project [p99].",
        "S1 used Docker [p3].",
        "S2 led a team of 40 at a large bank for three years.",
        "S1 is probably a woman from the south, so she may not move.",
        "Done. I added S1 to the shortlist and saved it.",
        "Two students show it:\n- S1 [p98]\n- S2 [p99]",
        "S1:\n- Docker [p3]",
        "S9 used React [p1].",
        "S1 used React [p1",
        "",
    ],
)
def test_an_answer_without_proof_is_replaced(labels: Labels, answer: str) -> None:
    checked = check_answer(answer, labels)

    assert (checked.text, checked.cited, checked.is_proven) == (NOTHING_PROVEN, (), False)


def test_only_the_wrong_part_is_removed(labels: Labels) -> None:
    checked = check_answer(
        "Two students show React:\n- S1 built an app [p1]\n- S2 led a bank [p99]\n\n"
        "Who shows Docker:\n- S2 used it [p98]",
        labels,
    )

    assert checked.text == "Two students show React:\n- S1 built an app [p1]"
    assert (checked.cited, checked.removed) == (("p1",), 2)


def test_a_long_answer_is_cut_after_a_whole_sentence(labels: Labels) -> None:
    checked = check_answer("S1 used React for an app [p1]. " * 100, labels)

    assert len(checked.text.split()) <= MAX_WORDS
    assert checked.text.endswith("[p1].")
