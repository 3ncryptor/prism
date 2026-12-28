import re
from datetime import date
from pathlib import Path

import pytest

from evals.data.sample_resume import SAMPLE
from prism.documents.dates import months_worked
from prism.documents.pdf_words import read_pages
from prism.documents.quotes import find_quote
from prism.documents.resume import NoTextError, Owner, read_resume
from prism.documents.signals import has_outcome, skill_uses
from prism.documents.skills import default_skills
from prism.models.document import Page
from tests.pdf import make_pdf

PDFS = sorted((Path(__file__).parent / "fixtures" / "resumes").glob("*.pdf"))
OWNER = Owner("s", "r", "v", SAMPLE.name)
TODAY = date(2027, 12, 1)
SKILLS = default_skills()


def read(pdf: bytes) -> tuple[Page, ...]:
    return read_pages(pdf, max_pages=10, max_characters=200_000)


def plain(text: str) -> str:
    return re.sub(r"\W+", "", text).lower()


@pytest.mark.parametrize("pdf", PDFS, ids=lambda path: path.stem)
def test_every_line_lands_in_the_right_entry(pdf: Path) -> None:
    reading = read_resume(read(pdf.read_bytes()), OWNER, SKILLS, TODAY)
    found = [(item.type, plain(item.text)) for item in reading.items]
    lost = [
        (kind, line)
        for kind, entries in SAMPLE.work
        for entry in entries
        for line in (entry.title, entry.detail, *entry.points)
        if not any(
            kind == type and plain(line) in text and plain(entry.title) in text
            for type, text in found
        )
    ]
    lost += [
        ("ANY", line)
        for line in (*SAMPLE.skills, *SAMPLE.achievements, SAMPLE.summary)
        if not any(plain(line) in text for _, text in found)
    ]
    assert lost == []
    assert reading.details_left == frozenset()
    assert not reading.has_hidden_text
    assert reading.layout_confidence > 0.9


def test_proof_items_carry_skills_months_and_outcomes() -> None:
    reading = read_resume(read(PDFS[0].read_bytes()), OWNER, SKILLS, TODAY)
    items = {item.title: item for item in reading.items}
    uses = {use.name: use for use in items["Canteen Orders"].skills}
    assert uses["node.js"].use == uses["websockets"].use == "USED"
    assert uses["javascript"].quote == "React, Node.js, MongoDB"  # implied by React
    assert items["Canteen Orders"].has_outcome
    assert not items["Notes Search"].has_outcome
    intern = items["Backend Intern, Lumen Labs"]
    assert intern.months == 3
    assert {u.name: u.use for u in intern.skills}["kubernetes"] == "LEARNING"
    assert len({item.item_key for item in reading.items}) == len(reading.items)


def test_the_same_file_gives_the_same_result() -> None:
    pages = read(PDFS[0].read_bytes())
    first, again = (read_resume(pages, OWNER, SKILLS, TODAY) for _ in range(2))
    assert first == again


def test_a_picture_of_a_page_is_refused() -> None:
    with pytest.raises(NoTextError):
        read_resume(read(make_pdf("Page 1")), OWNER, SKILLS, TODAY)


@pytest.mark.parametrize(
    ("text", "months"),
    [
        ("Jan 2025 - Mar 2025", 3),
        ("May - July 2024", 3),
        ("06/2024 – 08/2024", 3),
        ("Nov 2024 to Feb 2025", 4),
        ("October 2027 - Present", 3),
        ("2025 - 2026", 12),
        ("Aug '26 - Sep '26", 2),
        ("Mar 2025 - Jan 2025", None),
        ("Summer 2025", None),
        ("13/2024 - 14/2024", None),
    ],
)
def test_months_worked(text: str, months: int | None) -> None:
    assert months_worked(text, TODAY) == months


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Reduced load time by 40%", True),
        ("Used by 300+ active users", True),
        ("Won second place at a hackathon", True),
        ("Cut time from 14 minutes to 6", True),
        ("Built with Python 3 and HTML5", False),
        ("Wrote 3 REST APIs", False),
    ],
)
def test_outcomes(text: str, expected: bool) -> None:
    assert has_outcome(text) is expected


@pytest.mark.parametrize(
    ("text", "kind", "skill", "use"),
    [
        ("Learning Docker. Built it in React.", "PROJECT", "docker", "LEARNING"),
        ("Learning Docker. Built it in React.", "PROJECT", "react", "USED"),
        ("Learning Docker\nShipped it with Docker", "PROJECT", "docker", "USED"),
        ("Machine learning model in PyTorch", "PROJECT", "machine learning", "USED"),
        ("Python, Docker", "SKILL_LIST", "docker", "LISTED"),
        ("Docker basics", "CERTIFICATE", "docker", "LISTED"),
    ],
)
def test_how_a_skill_was_used(text: str, kind: str, skill: str, use: str) -> None:
    assert {u.name: u.use for u in skill_uses(text, kind, SKILLS)}[skill] == use


def test_a_quote_is_returned_as_the_source_writes_it() -> None:
    source = "We need “strong\n  Python” skills – now"
    assert find_quote('"strong python" skills - now', source) == source[8:]
    assert find_quote("strong java", source) is None
    assert find_quote("  ", source) is None
