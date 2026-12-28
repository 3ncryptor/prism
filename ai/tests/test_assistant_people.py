"""Names stay on the server. Spec: buildPlan.md sections 14.1 and 24.2."""

import pytest

from prism.assistant.labels import Labels
from prism.assistant.people import NameProblemError, People, Person

NAMES = {
    "1": "Asha Verma", "2": "Dev Rao", "3": "Asha Nair", "4": "Ruby Sen",
    "5": "Zoya Imran Khan", "6": "Will Dsouza",
}  # fmt: skip
PEOPLE = People({id_: Person(name) for id_, name in NAMES.items()})
IN_RUN = {"1", "2", "3", "4", "6"}


def ask(question: str) -> str:
    return PEOPLE.label_question(question, IN_RUN, Labels().for_student, ordinary={"rest"})


@pytest.mark.parametrize(
    ("question", "sent"),
    [
        ("Why is Asha Verma above Dev?", "Why is S1 above S2?"),
        ("why is asha verma above DEV RAO?", "why is S1 above S2?"),
        ("Show Verma, Asha's result", "Show S1's result"),
        ("Is ashaverma good?", "Is S1 good?"),
        ("Is Verma better than Nair?", "Is S1 better than S2?"),
        ("is verma good?", "is S1 good?"),
        ("Who has dev experience?", "Who has dev experience?"),
        ("Who knows Ruby?", "Who knows Ruby?"),
        ("Does Ruby Sen know Ruby?", "Does S1 know Ruby?"),
        ("Will S9 fit?", "Will S9 fit?"),
        ("Is Asha\u200b Verma good?", "Is S1 good?"),
    ],
)
def test_names_become_short_names(question: str, sent: str) -> None:
    assert ask(question) == sent


def test_a_name_that_fits_two_students_is_asked_again() -> None:
    with pytest.raises(NameProblemError, match="More than one .* called Asha. Write the full"):
        ask("Why is Asha above Dev?")


@pytest.mark.parametrize("name", ["Zoya Khan", "Zoya Imran Khan", "Zoya"])
def test_a_student_outside_the_run_never_reaches_the_model(name: str) -> None:
    with pytest.raises(NameProblemError, match=f"{name} has no result in this run"):
        ask(f"Compare {name} with Dev")


def test_full_names_are_taken_out_of_text_and_words_stay() -> None:
    text = "Ruby scripts with Zoya Khan, for the Verma library, by ruby sen"

    assert PEOPLE.without_names(text) == (
        "Ruby scripts with (name removed), for the Verma library, by (name removed)"
    )


def test_the_owner_is_checked_strictly() -> None:
    assert PEOPLE.has_details("Verma built it", "1")
    assert not PEOPLE.has_details("Verma built it", "2")
    assert PEOPLE.has_details("Write to a@b.com", "unknown")
