"""Design B of the comparison: marks looked up from one reading per resume."""

from evals.datasets import Part
from evals.upload_reading import marks_from_upload, skill_items
from tests.build import entry, item, mark

ENTRIES = (
    entry("shop", "PROJECT", {"react": "USED", "sql": "USED", "vue": "LEARNING"}),
    entry("skills", "SKILL_LIST", {"docker": "LISTED"}),
)
PART = Part("s", "SDE", "text", ENTRIES)
KNOWN = {"react": mark("react", b=1), "sql": mark("sql", d=1)}


def test_only_skills_in_real_work_are_asked_about() -> None:
    assert [question.id for question in skill_items(ENTRIES)] == ["react", "sql"]


def test_a_requirement_gets_the_answer_for_its_skill() -> None:
    found = marks_from_upload([item("ui", "MUST", "react")], PART, KNOWN)["ui"]
    assert (found.item_id, found.mark) == ("ui", KNOWN["react"].mark)


def test_any_one_of_several_skills_takes_the_best_answer() -> None:
    wanted = item("data", "MUST", "sql", "react", any_of=True)
    assert marks_from_upload([wanted], PART, KNOWN)["data"].mark == KNOWN["react"].mark


def test_a_skill_the_ai_was_not_asked_about_gets_its_mark_from_code() -> None:
    found = marks_from_upload([item("ship", "MUST", "docker")], PART, KNOWN)["ship"]
    assert (found.basis, found.chances and found.chances.d) == ("CODE_ONLY", 1)


def test_a_requirement_without_a_skill_stays_unchecked() -> None:
    found = marks_from_upload([item("writes well")], PART, KNOWN)["writes well"]
    assert found.basis == "NOT_CHECKED"
