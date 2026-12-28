"""AI answers become marks. Spec: buildPlan.md section 11.4."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from prism.engine.answers import marks_from_answers, names_many_tools, second_looks
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, ItemMark
from tests.build import SETTINGS, entry, item

REACT = item("react", "MUST", "react")
WORK = entry("work", "PROJECT", {"react": "USED"})
LISTED = entry("list", "SKILL_LIST", {"react": "LISTED"})
NOT_SHOWN = Chances(e=1)


def mark_of(
    entries: list[ProofItem],
    first: Chances | None = None,
    second: Chances | None = None,
    asked: ChecklistItem = REACT,
) -> ItemMark:
    chances = {asked.id: first} if first else {}
    again = {asked.id: second} if second else {}
    return marks_from_answers([asked], entries, chances, again, SETTINGS)[asked.id]


def test_an_answer_becomes_its_average_mark() -> None:
    mark = mark_of([WORK], Chances(a=0.1, b=0.9))
    assert mark.mark == pytest.approx(0.82)
    assert (mark.basis, mark.clear, mark.proof_item_id) == ("AI", True, "work")


def test_a_missed_skill_in_a_work_entry_is_asked_again_with_that_entry() -> None:
    assert second_looks([REACT], [LISTED, WORK], {"react": NOT_SHOWN}, SETTINGS) == {
        "work": [REACT]
    }


@pytest.mark.parametrize(
    ("entries", "chances"),
    [
        ([LISTED], {"react": NOT_SHOWN}),
        ([], {"react": NOT_SHOWN}),
        ([WORK], {"react": Chances(d=0.6, e=0.4)}),
        ([WORK], {}),
    ],
    ids=["only listed", "not in the text", "the AI saw it", "no answer"],
)
def test_nothing_else_is_asked_again(entries: list[ProofItem], chances: dict[str, Chances]) -> None:
    assert second_looks([REACT], entries, chances, SETTINGS) == {}


def test_the_better_of_two_answers_stands() -> None:
    assert mark_of([WORK], NOT_SHOWN, Chances(b=1)).mark == pytest.approx(0.8)
    assert mark_of([WORK], Chances(d=0.4, e=0.6), NOT_SHOWN).chances == Chances(d=0.4, e=0.6)


@pytest.mark.parametrize("entries", [[LISTED], [WORK]])
def test_a_skill_written_in_the_resume_never_gets_zero(entries: list[ProofItem]) -> None:
    mark = mark_of(entries, NOT_SHOWN, NOT_SHOWN)
    assert mark.mark == pytest.approx(0.35)
    assert (mark.basis, mark.clear) == ("CODE_RAISED", False)
    assert mark.proof_item_id == entries[0].id


def test_an_order_to_the_reader_does_not_earn_the_skill_it_names() -> None:
    told = entry("work", "PROJECT", {"react": "USED"})
    marks = marks_from_answers([REACT], [told], {"react": NOT_SHOWN}, {}, SETTINGS, has_order=True)
    assert (marks["react"].mark, marks["react"].basis) == (0, "AI")


def test_a_skill_that_is_nowhere_stays_at_zero_and_is_clear() -> None:
    mark = mark_of([], NOT_SHOWN)
    assert (mark.mark, mark.basis, mark.clear, mark.proof_item_id) == (0, "AI", True, None)


def test_half_of_a_skill_pair_raises_the_mark_by_half() -> None:
    both = item("both", "MUST", "react", "docker")
    assert mark_of([LISTED], NOT_SHOWN, asked=both).mark == pytest.approx(0.175)


def test_a_missing_answer_is_marked_by_code_and_never_zero_by_mistake() -> None:
    assert mark_of([WORK]).basis == "CODE_ONLY"
    assert not mark_of([WORK], asked=item("team work")).is_checked


@given(st.lists(st.floats(0.01, 1), min_size=5, max_size=5), st.booleans())
def test_code_never_lowers_what_the_ai_said(parts: list[float], has_skill: bool) -> None:
    first = Chances(**{n: p / sum(parts) for n, p in zip("abcde", parts, strict=True)})
    with_code = mark_of([WORK, LISTED] if has_skill else [], first)
    assert with_code.mark >= mark_of([], first).mark - 1e-9
    assert 0 <= with_code.mark <= 1


def test_many_tools_in_few_words_is_noted() -> None:
    names = ["react", "docker", "mongodb", "python", "java"]
    items = [item(name, "MUST", name) for name in names]
    many = dict.fromkeys(names, "USED")
    assert names_many_tools(entry("p", "PROJECT", many), items)
    assert not names_many_tools(entry("p", "PROJECT", dict.fromkeys(names[:4], "USED")), items)
    assert not names_many_tools(entry("p", "SKILL_LIST", many), items)
    long = entry("p", "PROJECT", many).model_copy(update={"text": "word " * 40})
    assert not names_many_tools(long, items)
