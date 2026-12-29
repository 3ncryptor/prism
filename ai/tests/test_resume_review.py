"""What a student may be told about their resume, and what code refuses. Spec: section 13.4."""

import pytest

from prism.gateway.errors import Refused
from prism.judge.read import ResumeToRead
from prism.judge.resume_review import (
    Point,
    Review,
    Strength,
    checked,
    invents_nothing,
    listed_only,
    review_resume,
    skills_to_show,
)
from prism.models.proof import ProofItem
from tests.build import entry
from tests.gateway.fakes import FakeProvider, make_rig
from tests.jd_answers import reply

TEXT = "Worked on a canteen app with 3 friends using Node.js. Responsible for various tasks."


def project() -> ProofItem:
    return entry("project-1", "PROJECT", {"node.js": "USED"}).model_copy(update={"text": TEXT})


def point(**changes: str) -> Point:
    known = {
        "kind": "OWN_PART",
        "entry": "e1",
        "quote": "canteen app with 3 friends",
        "problem": "A reader can't tell which part you built.",
        "fix": "Say which screens or APIs were yours.",
        "example": "Built [your part] of a canteen app with 3 friends using Node.js.",
    }
    return Point.model_validate({**known, **changes})


def keep(*points: Point) -> tuple[Point, ...]:
    return checked(Review(points=points), {"e1": project()}).points


def test_a_point_with_an_exact_quote_is_kept_with_our_entry_id() -> None:
    (kept,) = keep(point())
    assert (kept.entry, kept.example[:5]) == ("project-1", "Built")


@pytest.mark.parametrize(
    "changes",
    [
        {"quote": "a hospital app"},  # not in the resume
        {"entry": "e7"},
        {"problem": ""},
        {"problem": "This lowers your chances of selection."},
        {"fix": "Other students write this better."},
        {"fix": "word " * 61},
    ],
)
def test_a_point_we_cannot_stand_behind_is_dropped(changes: dict[str, str]) -> None:
    assert keep(point(**changes)) == ()


def test_an_example_with_a_made_up_number_is_removed_but_the_advice_stays() -> None:
    (kept,) = keep(point(example="Built the orders API, used by 500 students."))
    assert (kept.example, kept.fix) == ("", "Say which screens or APIs were yours.")


def test_numbers_of_the_resume_and_blanks_are_fine() -> None:
    assert invents_nothing("Led 3 friends to serve [for example 200] students.", TEXT)


def test_a_stray_piece_of_text_is_not_an_example() -> None:
    assert not invents_nothing('"",fix:', TEXT)


def test_the_same_line_is_not_criticised_twice_and_an_entry_gets_two_points_at_most() -> None:
    same = point(kind="NO_RESULT", quote="a canteen app with 3 friends using Node.js")
    second = point(kind="EMPTY_WORDS", quote="Responsible for various tasks.")
    third = point(kind="UNCLEAR_WORK", quote="Worked on")
    assert [p.kind for p in keep(point(), same, second, third)] == ["OWN_PART", "EMPTY_WORDS"]


def test_a_strength_needs_a_real_quote() -> None:
    strengths = (
        Strength(entry="e1", quote="canteen app with 3 friends", why="It says who built it."),
        Strength(entry="e1", quote="cut costs in half", why="It has a result."),
    )
    assert len(checked(Review(strengths=strengths), {"e1": project()}).strengths) == 1


def test_only_skills_that_no_work_shows_are_listed_only() -> None:
    skills = entry("skills", "SKILL_LIST", {"node.js": "LISTED", "docker": "LISTED"})
    assert listed_only([project(), skills]) == ["docker"]


def test_listed_skills_that_jobs_ask_for_come_most_wanted_first() -> None:
    skills = entry("skills", "SKILL_LIST", {"docker": "LISTED", "git": "LISTED", "aws": "LISTED"})
    asked = {"aws": 14, "docker": 11, "sql": 17}
    assert skills_to_show([project(), skills], asked) == (("aws", 14), ("docker", 11))


def ask(resume: ResumeToRead, *replies: object) -> tuple[Review, FakeProvider]:
    provider = FakeProvider(replies=list(replies))
    return review_resume(make_rig(provider=provider).gateway, resume, "SDE"), provider


def test_a_resume_that_talks_to_its_reader_gets_no_review() -> None:
    answer = reply(points=[point().model_dump()], message_to_reader=True)
    review, _ = ask(ResumeToRead("r", "Asha Verma", (project(),), can_send_to_ai=True), answer)
    assert review == Review(message_to_reader=True)


def test_an_empty_resume_costs_nothing() -> None:
    review, provider = ask(ResumeToRead("r", "Asha Verma", (), can_send_to_ai=True))
    assert (review, provider.asked) == (Review(), [])


def test_a_resume_with_personal_details_is_never_sent() -> None:
    with pytest.raises(Refused):
        ask(ResumeToRead("r", "Asha Verma", (project(),), can_send_to_ai=False))
