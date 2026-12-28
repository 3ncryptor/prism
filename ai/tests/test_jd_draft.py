"""What code does with a model's draft, good or bad. No model is called."""

from typing import Any

import pytest

from prism.documents.jd_draft import draft_from_skills, problem_with, tidy
from prism.documents.skills import default_skills
from prism.documents.unfair import is_unfair
from prism.models.checklist import MAX_CORE, MAX_ITEMS
from prism.models.jd import DraftItem, JdDraft, JdForm

SKILLS = default_skills()
FORM = JdForm(
    role_overview="You will design REST APIs and build LLM agents for our riders.",
    looking_for="Strong in Python or Java. Hands-on with FastAPI.\nSQL and Git are needed.\n"
    "Has shipped a real project. Docker is a plus. Only male candidates below 25 years.",
    good_to_have="SQL and any cloud. Kubernetes. Uses the Zorblax planner.",
)


def item(text: str, quote: str, **more: Any) -> DraftItem:
    plain = {"kind": "must", "core": False, "any_of": False, "skills": [], "check": "NEEDS_READING"}
    return DraftItem(text=text, quote=quote, **{**plain, **more})


def named(skill: str, quote: str, **more: Any) -> DraftItem:
    return item(skill, quote, **{"skills": [skill], "check": "NAMED_SKILL", **more})


def answer(*items: DraftItem, not_checkable: Any = (), unfair: Any = ()) -> JdDraft:
    return JdDraft(items=list(items), not_checkable=list(not_checkable), unfair=list(unfair))


def test_a_good_draft_keeps_its_meaning() -> None:
    languages = item(
        "Python or Java",
        "strong in  python or java",
        core=True,
        any_of=True,
        skills=["Python", "java"],
        check="NAMED_SKILL",
    )
    draft = tidy(
        answer(languages, item("Shipped a project", "Has shipped a real project")), FORM, SKILLS
    )

    first, second = draft.items
    assert (first.id, first.kind, first.core, first.any_of) == ("i1", "MUST", True, True)
    assert first.skills == ("python", "java")
    assert first.jd_quote == "Strong in Python or Java", "the JD's own spelling is kept"
    assert (second.check, second.skills) == ("NEEDS_READING", ())
    assert draft.notes == ()


@pytest.mark.parametrize(
    "quote",
    ["Five years of Rust in production", "", "a", "Py", "Strong in Python or Jav", "Strong"],
)
def test_an_item_without_a_real_quote_is_dropped(quote: str) -> None:
    draft = tidy(
        answer(named("python", quote), named("fastapi", "Hands-on with FastAPI")), FORM, SKILLS
    )

    assert [kept.text for kept in draft.items] == ["fastapi"]
    assert "1 drafted requirements" in draft.notes[0]


def test_a_skill_the_jd_never_names_is_removed() -> None:
    planted = named("fastapi", "Hands-on with FastAPI", skills=["fastapi", "rust"])
    (kept,) = tidy(answer(planted), FORM, SKILLS).items
    assert kept.skills == ("fastapi",)


def test_an_unlisted_skill_is_read_by_ai_not_matched_by_name() -> None:
    (kept,) = tidy(answer(named("Zorblax", "Uses the Zorblax planner")), FORM, SKILLS).items
    assert (kept.check, kept.skills) == ("NEEDS_READING", ())


def test_duties_and_wishes_never_become_must_have() -> None:
    draft = tidy(
        answer(
            named("REST APIs", "You will design REST APIs", core=True),
            named("docker", "Docker is a plus", core=True),
        ),
        FORM,
        SKILLS,
    )
    assert [(kept.kind, kept.core) for kept in draft.items] == [("NICE", False)] * 2


def test_the_same_requirement_twice_becomes_one_and_must_wins() -> None:
    draft = tidy(
        answer(
            named("SQL", "SQL and any cloud", kind="nice"),
            named("sql", "SQL and Git are needed", core=True),
            item("Shipped a project", "Has shipped a real project"),
            item("shipped a project.", "Has shipped a real project"),
        ),
        FORM,
        SKILLS,
    )
    assert [(kept.kind, kept.core) for kept in draft.items] == [("MUST", True), ("MUST", False)]


def test_at_most_12_items_and_3_core() -> None:
    quote = "Has shipped a real project"
    many = [item(f"Nice {n}", quote, kind="nice") for n in range(9)]
    many += [item(f"Must {n}", quote, core=True) for n in range(8)]
    draft = tidy(answer(*many), FORM, SKILLS)

    assert len(draft.items) == MAX_ITEMS
    assert sum(kept.core for kept in draft.items) == MAX_CORE
    assert [kept.kind for kept in draft.items] == ["MUST"] * 8 + ["NICE"] * 4
    assert len({kept.id for kept in draft.items}) == MAX_ITEMS
    assert "Nice 8" in draft.notes[0], "the officer reads what was left out"


def test_unfair_wishes_move_out_wherever_the_model_put_them() -> None:
    form = FORM.model_copy(update={"eligibility": "CGPA 7. Unmarried candidates only."})
    draft = tidy(
        answer(
            item("Male candidate", "Only male candidates below 25 years"),
            named("fastapi", "Hands-on with FastAPI"),
            not_checkable=["Age below 25", "Good communication"],
            unfair=["Local candidates"],
        ),
        form,
        SKILLS,
    )
    assert [kept.text for kept in draft.items] == ["fastapi"]
    assert draft.not_checkable == ("Good communication",)
    assert draft.unfair == (
        "Local candidates", "Age below 25", "Male candidate", "Unmarried candidates only.",
    )  # fmt: skip


@pytest.mark.parametrize(
    "text",
    [
        *("Age limit 25", "Female candidates preferred", "Must be married", "Hindu candidates"),
        *("Upper caste only", "From our region", "Native of Pune", "Candidates named Rahul"),
        *("Physically fit", "Good-looking and presentable", "Names starting with A"),
    ],
)
def test_unfair_words(text: str) -> None:
    assert is_unfair(text)


@pytest.mark.parametrize(
    "text",
    [
        *("Building AI agents", "Test coverage", "React Native", "Manage AWS regions", "Mentoring"),
        *("Named entity recognition", "Race conditions", "Bachelor's degree", "Healthcare data"),
        *("Man-in-the-middle attacks", "Language models", "Storage and pages"),
    ],
)
def test_ordinary_words_are_not_unfair(text: str) -> None:
    assert not is_unfair(text)


def test_when_the_model_is_asked_again() -> None:
    good, bad = named("fastapi", "Hands-on with FastAPI"), named("rust", "Rust in production")

    assert problem_with(answer(good, bad), FORM) is None, "one bad quote is only dropped"
    assert "quote" in (problem_with(answer(good, bad, bad), FORM) or "")
    assert "empty" in (problem_with(answer(), FORM) or "")


def test_draft_without_ai() -> None:
    draft = draft_from_skills(FORM, SKILLS)

    found = {kept.text: (kept.kind, kept.any_of) for kept in draft.items}
    assert found["Python or Java"] == ("MUST", True)
    assert found["SQL"] == found["Git"] == found["FastAPI"] == ("MUST", False)
    assert found["Docker"] == found["Kubernetes"] == found["REST APIs"] == ("NICE", False)
    assert not any(kept.core for kept in draft.items), "code can't tell what is essential"
    assert all(kept.jd_quote and kept.jd_quote in FORM.matching_text for kept in draft.items)
    assert draft.unfair == ("Only male candidates below 25 years.",)


def test_draft_without_ai_from_an_empty_jd() -> None:
    assert draft_from_skills(JdForm(), SKILLS).items == ()
