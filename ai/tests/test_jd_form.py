"""The form reader on printed PDFs, and on pages made by hand for the rare cases."""

from pathlib import Path

import pytest

from evals.data.jd_forms import BACKEND, PAGES
from prism.documents.details import find_details
from prism.documents.extract_text import extract_pages
from prism.documents.jd import read_jd, without_details
from prism.documents.jd_form import LABELS, field_for, read_form
from prism.models.document import Edge, Page, Word
from prism.models.jd import JdForm, JdReading
from tests.pdf import make_pdf

FOLDER = Path(__file__).parent / "fixtures" / "jds"


def read(name: str) -> JdReading:
    reading = read_jd(extract_pages((FOLDER / f"{name}.pdf").read_bytes(), with_edges=True))
    assert reading is not None
    return reading


def expected(name: str) -> dict[str, str]:
    """What the form was made from. "NA" and the like are empty."""
    values = {}
    for label, value in PAGES[name].rows:
        text = value if isinstance(value, str) else "\n".join(value)
        values[field_for(label)] = "" if text == "NA" else without_details(text)
    return values


@pytest.mark.parametrize("name", ["form", "page-break", "no-lines", "hidden"])
def test_every_field_is_read_exactly(name: str) -> None:
    form = read(name).form.model_dump()
    form["website"] = without_details(form["website"])

    assert form == expected(name)


def test_the_made_up_form_has_all_19_fields() -> None:
    assert {field_for(label) for label, _ in BACKEND} == set(LABELS) == set(JdForm.model_fields)


def test_rows_without_a_label_filler_and_unknown_labels() -> None:
    form = read("gaps").form

    assert (
        form.role_overview == "Build weekly sales reports.\nAnswer questions from the sales team."
    )
    # Words that look like a label don't start a field when they stand in the value column.
    assert "Graduation Year 2020 students" in form.looking_for
    assert (form.graduation_year, form.eligibility, form.good_to_have) == ("", "", "")
    assert "Casual" not in str(form.model_dump())


def test_a_jd_that_is_not_on_the_form() -> None:
    reading = read("free-text")

    assert reading.source == "TEXT"
    assert reading.form == JdForm()
    assert "Has run a survey or user interviews" in reading.text
    assert find_details(reading.text, []) == []


def test_hidden_text_is_removed_and_flagged() -> None:
    reading = read("hidden")

    assert reading.has_hidden_text
    assert "perfect match" not in reading.model_dump_json()
    assert not read("form").has_hidden_text


def test_a_picture_has_no_reading() -> None:
    assert read_jd(extract_pages(make_pdf("Page 1"), with_edges=True)) is None


def word(text: str, x: float, y: float) -> Word:
    return Word(text=text, x0=x, x1=x + 6 * len(text), top=y, bottom=y + 10, size=10)


def words(text: str, x: float, y: float) -> list[Word]:
    result = []
    for part in text.split():
        result.append(word(part, x, y))
        x = result[-1].x1 + 3
    return result


def page(rows: list[tuple[str, str]], *, with_edges: bool = True) -> Page:
    """Rows of 20 points, a label column from 50 to 200 and a value column to 550."""
    ends = [100 + 20 * number for number in range(len(rows) + 1)]
    across = [Edge(x0=50, x1=550, top=y, bottom=y) for y in ends]
    down = [Edge(x0=x, x1=x, top=100, bottom=ends[-1]) for x in (50, 200, 550)]
    found = [
        item
        for y, (label, value) in zip(ends, rows, strict=False)
        for item in (*words(label, 55, y + 5), *words(value, 205, y + 5))
    ]
    edges = (*across, *down) if with_edges else ()
    return Page(width=600, height=800, words=tuple(found), edges=edges)


ROWS = [
    ("Company Name", "Pebble Works"),
    ("Designation", "Tester"),
    ("Stipend", "None"),
    ("Duration", "3 months"),
    ("Graduation Year", "2027"),
    ("Role Overview", "Test our app"),
]


def test_a_label_printed_after_the_page_break_names_the_text_before_it() -> None:
    first = page([*ROWS, ("", "Must know SQL and")])
    second = page([("What we look for", "Python"), ("Good to have", "Docker")])

    form = read_form([first, second])

    assert form is not None
    assert form.role_overview == "Test our app"
    assert form.looking_for == "Must know SQL and Python"


def test_text_beside_the_form_is_not_part_of_it() -> None:
    form_page = page([*ROWS, ("What we look for", "SQL")])
    around = (*words("Confidential", 55, 40), *words("Printed by the office", 205, 600))
    form = read_form([form_page.model_copy(update={"words": (*form_page.words, *around)})])

    assert form is not None
    assert form.looking_for == "SQL"
    assert "Printed" not in str(form.model_dump())


def test_a_label_on_two_lines_without_drawn_lines() -> None:
    rows = [*ROWS, ("What we look for", "SQL"), ("in a candidate", "and Python")]
    form = read_form([page(rows, with_edges=False)])

    assert form is not None
    assert form.looking_for == "SQL\nand Python"


def test_a_few_familiar_headings_do_not_make_a_form() -> None:
    assert read_form([page([ROWS[0], ROWS[1], ROWS[5]])]) is None
    assert read_form([]) is None


@pytest.mark.parametrize(
    "text",
    [
        "Apply at https://jobs.example.com/x?id=1 today",
        "See http://localhost/apply or www.example.org",
        "Mail asha@example.com, asha (at) example (dot) com",
        "Call 98765\n43210 now",
        "Mail mailto:hr@example.in",
    ],
)
def test_nothing_the_gateway_would_refuse_is_left(text: str) -> None:
    assert find_details(without_details(text), []) == []


def test_technology_names_are_not_taken_for_links() -> None:
    text = "Node.js, ASP.NET and Socket.io, stipend 40,000"
    assert without_details(text) == text
