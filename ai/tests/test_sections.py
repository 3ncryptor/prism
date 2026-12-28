"""How headings and entries are found, one cause of a wrong reading per test."""

import pytest

from prism.documents.headings import usual_name
from prism.documents.lines import to_lines
from prism.documents.sections import Entry, split_resume
from prism.models.document import Page
from tests.layout import at, dated, page


def entries(*pages: Page) -> list[Entry]:
    return list(split_resume(to_lines(pages)).entries)


def titles(*pages: Page) -> list[tuple[str, str]]:
    return [(entry.type, entry.title) for entry in entries(*pages)]


TOP = [at(40, 40, "Asha Verma", size=20, bold=True), at(40, 64, "asha@example.com")]


def heading(top: float, text: str) -> list:
    return at(40, top, text, size=13, bold=True)


def test_short_points_do_not_merge_two_entries() -> None:
    found = titles(
        page(
            *TOP,
            heading(90, "Projects"),
            dated(40, 110, "Canteen Orders", "Jan 2027 - Mar 2027"),
            at(40, 122, "React, SQL"),
            at(54, 134, "• Built it"),
            dated(40, 146, "Bus Tracker", "2026"),
            at(40, 158, "Flutter"),
            at(54, 170, "• Shows buses"),
        )
    )
    assert found == [("PROJECT", "Canteen Orders"), ("PROJECT", "Bus Tracker")]


def test_dates_at_the_right_edge_start_an_entry_when_nothing_else_does() -> None:
    """No bold, no bullets, no space: only the dates show where the next entry starts."""
    found = titles(
        page(
            *TOP,
            heading(90, "Projects"),
            dated(40, 110, "Canteen Orders", "Jan 2027 - Mar 2027", bold=False),
            at(40, 122, "React"),
            at(40, 134, "Built it"),
            dated(40, 146, "Bus Tracker", "2026", bold=False),
            at(40, 158, "Shows buses"),
        )
    )
    assert found == [("PROJECT", "Canteen Orders"), ("PROJECT", "Bus Tracker")]


def test_bullets_that_hang_left_of_the_title_are_not_the_margin() -> None:
    found = titles(
        page(
            *TOP,
            heading(90, "Projects"),
            dated(40, 110, "Canteen Orders", "2027", bold=False),
            at(34, 122, "- Built it"),
            dated(40, 134, "Bus Tracker", "2026", bold=False),
            at(34, 146, "- Shows buses"),
        )
    )
    assert found == [("PROJECT", "Canteen Orders"), ("PROJECT", "Bus Tracker")]


def test_a_second_title_row_and_a_tools_line_stay_in_the_entry() -> None:
    found = entries(
        page(
            *TOP,
            heading(90, "Experience"),
            at(40, 110, "Copper Meters", bold=True),
            dated(40, 122, "Firmware intern", "May 2027 - Jul 2027", bold=False),
            at(54, 134, "• Ported the driver"),
            at(40, 146, "Tech: C and Python"),
            at(40, 158, "Plum Retail", bold=True),
            dated(40, 170, "Data intern", "May 2026 - Jul 2026", bold=False),
            at(54, 182, "• Wrote reports"),
        )
    )
    assert [entry.title for entry in found] == ["Copper Meters", "Plum Retail"]
    assert "Tech: C and Python" in found[0].lines


def test_a_list_of_activities_has_one_entry_for_each_bullet() -> None:
    found = titles(
        page(
            *TOP,
            heading(90, "Volunteering"),
            at(54, 110, "• Taught spreadsheets to adults"),
            at(54, 122, "• Ran a blood donation camp"),
        )
    )
    assert len(found) == 2


@pytest.mark.parametrize("detail", ["Personal project", "Course project", "College society"])
def test_a_detail_made_of_heading_words_is_kept(detail: str) -> None:
    (entry,) = entries(
        page(
            *TOP,
            heading(90, "Projects"),
            at(40, 110, "Canteen Orders", bold=True),
            at(40, 122, detail),
            at(54, 134, "• Built it"),
        )
    )
    assert entry.lines == ("Canteen Orders", detail, "Built it")


def test_a_heading_with_nothing_but_space_around_it_is_still_a_heading() -> None:
    found = titles(
        page(
            at(40, 40, "Asha Verma"),
            at(40, 52, "asha@example.com"),
            at(40, 80, "Projects"),
            dated(40, 94, "Canteen Orders", "2027", bold=False),
            at(40, 106, "Personal project"),
            at(40, 118, "- Built it"),
            at(40, 146, "Skills"),
            at(40, 160, "Python, SQL"),
        )
    )
    assert found == [("PROJECT", "Canteen Orders"), ("SKILL_LIST", "Python, SQL")]


def test_a_name_in_capitals_does_not_end_the_header() -> None:
    parts = split_resume(
        to_lines(
            [
                page(
                    at(40, 40, "ASHA VERMA", size=20, bold=True),
                    at(40, 64, "asha@example.com"),
                    at(40, 76, "14 Lake View Road, Pune 411001"),
                    heading(100, "Skills"),
                    at(40, 118, "Python, SQL"),
                )
            ]
        )
    )
    assert parts.header == ("ASHA VERMA", "asha@example.com", "14 Lake View Road, Pune 411001")


def unusual(name: str, *body: list) -> Page:
    """A heading nobody listed, between two usual ones, in the same style."""
    return page(
        *TOP,
        heading(90, "Skills"),
        at(40, 108, "Python, SQL"),
        heading(130, name),
        *body,
        heading(230, "Education"),
        at(40, 248, "B.Tech, 2024 - 2028"),
    )


@pytest.mark.parametrize(
    ("title", "detail", "section"),
    [
        ("Rain Atlas", "R, Shiny", "PROJECT"),
        ("Data Intern, Plum Retail", "Remote", "JOB"),
        ("Quiz Society", "Treasurer", "CLUB"),
    ],
)
def test_an_unknown_heading_is_known_by_its_look_and_its_entries(
    title: str, detail: str, section: str
) -> None:
    found = entries(
        unusual(
            "Stuff Worth Showing",
            dated(40, 150, title, "Jan 2027 - Mar 2027"),
            at(40, 162, detail),
            at(54, 174, "• Did the thing"),
        )
    )
    assert [entry.type for entry in found] == ["SKILL_LIST", section, "EDUCATION"]
    assert found[1].lines[0].startswith(title)


def test_entry_titles_in_the_look_of_a_heading_are_not_lost() -> None:
    """Bold headings of the same size as bold titles: the look alone says nothing."""
    found = entries(
        page(
            *TOP,
            at(40, 90, "Projects", bold=True),
            at(40, 104, "Canteen Orders", bold=True),
            at(54, 116, "• Built it"),
            at(40, 128, "Bus Tracker", bold=True),
            at(54, 140, "• Shows buses"),
            at(40, 160, "Skills", bold=True),
            at(40, 174, "Python, SQL"),
        )
    )
    assert [entry.title for entry in found] == ["Canteen Orders", "Bus Tracker", "Python, SQL"]


def test_a_heading_with_nothing_under_it_is_kept_as_text() -> None:
    found = entries(
        page(
            *TOP,
            heading(90, "Skills"),
            at(40, 108, "Python, SQL"),
            heading(130, "Flutter Widgets"),
            heading(150, "Education"),
            at(40, 168, "B.Tech, 2024 - 2028"),
        )
    )
    assert "Flutter Widgets" in " ".join(entry.text for entry in found)


def test_a_wrapped_heading_beside_its_text_is_one_heading() -> None:
    """A table with the headings in the left column."""
    found = entries(
        page(
            *TOP,
            at(40, 90, "Projects", bold=True) + dated(150, 90, "Canteen Orders", "2027"),
            at(155, 102, "• Built it"),
            at(40, 124, "Awards and", bold=True) + at(155, 124, "• Won a quiz"),
            at(40, 136, "Honours", bold=True) + at(155, 136, "• Ran a marathon"),
            at(40, 158, "Skills", bold=True) + at(150, 158, "Python, SQL"),
        )
    )
    assert [(entry.type, entry.text) for entry in found] == [
        ("PROJECT", "Canteen Orders 2027\nBuilt it"),
        ("ACHIEVEMENT", "Won a quiz"),
        ("ACHIEVEMENT", "Ran a marathon"),
        ("SKILL_LIST", "Python, SQL"),
    ]


def test_dates_in_a_column_of_their_own_belong_to_the_title_beside_them() -> None:
    found = entries(
        page(
            *TOP,
            heading(90, "Work Experience"),
            at(40, 110, "Jan 2027 - Mar 2027") + at(170, 110, "Test Intern, Salt Games", bold=True),
            at(184, 122, "• Wrote tests"),
            at(40, 134, "May 2026 - Jul 2026") + at(170, 134, "Web Intern, Fern Trust", bold=True),
            at(184, 146, "• Moved the site"),
        )
    )
    assert [entry.title for entry in found] == ["Test Intern, Salt Games", "Web Intern, Fern Trust"]
    assert "Jan 2027 - Mar 2027" in found[0].text


def test_a_column_of_bullets_beside_a_column_of_text_is_not_mixed() -> None:
    left = [at(30, 100 + 12 * n, "Left side words here") for n in range(8)]
    right = [
        piece
        for n in range(4)
        for piece in (
            at(225, 101 + 30 * n, f"Title number {n}", bold=True),
            at(228, 112 + 30 * n, "• A point about the work"),
            at(228, 122 + 30 * n, "• Another point about it"),
        )
    ]
    text = [line.text for line in to_lines([page(*left, *right)])]
    assert text[:8] == ["Left side words here"] * 8
    assert text[8] == "Title number 0"


def test_a_short_page_with_two_headings_side_by_side_has_two_columns() -> None:
    found = titles(
        page(
            *TOP,
            at(40, 90, "Summary", size=13, bold=True) + at(225, 90, "Projects", size=13, bold=True),
            at(40, 108, "I like making things") + dated(225, 108, "Parcel Desk", "2027"),
            at(40, 120, "for people nearby.") + at(235, 120, "• Sends a message"),
        )
    )
    assert found == [
        ("OTHER", "I like making things for people nearby."),
        ("PROJECT", "Parcel Desk"),
    ]


def test_a_detail_beside_a_wrapped_heading_does_not_make_two_columns() -> None:
    found = titles(
        page(
            *TOP,
            at(40, 90, "Skills", bold=True) + at(200, 90, "Python, SQL"),
            at(40, 112, "Positions of", bold=True) + dated(200, 112, "Film Society", "2027"),
            at(40, 124, "Responsibility", bold=True) + at(200, 124, "College society"),
            at(205, 136, "• Took over the club"),
            at(40, 158, "Achievements", bold=True) + at(205, 158, "• Won a quiz"),
        )
    )
    assert found == [
        ("SKILL_LIST", "Python, SQL"),
        ("CLUB", "Film Society"),
        ("ACHIEVEMENT", "Won a quiz"),
    ]


def test_one_usual_word_in_an_unusual_heading_is_enough_when_it_looks_like_one() -> None:
    found = entries(unusual("Awards and Recognition", at(54, 150, "• Best poster")))
    assert found[1].type == "ACHIEVEMENT"


def test_bold_words_that_start_paragraphs_are_titles() -> None:
    found = entries(
        unusual(
            "Things to Show",
            at(40, 150, "Recipe Scaler", bold=True) + at(120, 150, "A page in Svelte."),
            at(40, 168, "Tiny Shell", bold=True) + at(120, 168, "A shell in C with pipes."),
        )
    )
    assert [entry.type for entry in found[1:3]] == ["PROJECT", "PROJECT"]


def test_short_words_with_commas_under_an_unknown_heading_are_skills() -> None:
    found = entries(
        unusual("Toolbox", at(40, 150, "Go, C, Svelte"), at(40, 162, "Power BI, Excel"))
    )
    assert found[1].type == "SKILL_LIST"


def test_one_usual_heading_is_enough_to_know_the_others() -> None:
    found = entries(
        page(
            *TOP,
            heading(90, "Who Am I"),
            at(40, 108, "I write small tools."),
            heading(130, "Skills"),
            at(40, 148, "Python, SQL"),
            heading(170, "Stuff From Last Year"),
            dated(40, 188, "Canteen Orders", "2027"),
            heading(210, "Where You Find Me"),
            at(40, 228, "In the library."),
        )
    )
    assert [entry.type for entry in found] == ["OTHER", "SKILL_LIST", "PROJECT", "OTHER"]


def test_titles_with_the_exact_look_of_headings_are_kept() -> None:
    found = entries(
        page(
            *TOP,
            heading(90, "Projects"),
            heading(106, "Canteen Orders"),
            at(54, 122, "• Built it"),
            heading(140, "Bus Tracker"),
            at(54, 156, "• Shows buses"),
            heading(180, "Skills"),
            at(40, 198, "Python, SQL"),
        )
    )
    assert [entry.title for entry in found] == ["Canteen Orders", "Bus Tracker", "Python, SQL"]


def test_the_header_row_of_a_table_is_not_a_heading() -> None:
    header = at(40, 108, "Course", bold=True) + at(200, 108, "Year", bold=True)
    (entry,) = entries(page(*TOP, heading(90, "Education"), header, at(40, 122, "B.Tech")))
    assert entry.type == "EDUCATION"
    assert entry.lines[0] == "Course Year"


def test_internships_with_training_are_jobs() -> None:
    assert usual_name("Internships and Training") == "JOB"
    assert usual_name("Career Objective") == "OTHER"
    assert usual_name("Training and Certifications") == "CERTIFICATE"
    assert usual_name("Clubs and") is None
    assert usual_name("Coding Club") is None
