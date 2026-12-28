"""Split a resume into sections, and sections into entries. Spec: buildPlan.md section 9, step 5.

A wrong guess never loses text: a line that fits nowhere is kept in an OTHER entry.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Literal

from prism.documents.dates import ENDS_WITH_DATE, RANGE, has_end_date
from prism.documents.headings import EntryType, Heading, Section, find_headings
from prism.models.document import Line

BULLET = re.compile(r"^\s*(?:[•●○▪■◦‣⁃∙·*➢➤►✓✔]|[-–—o](?=\s)|\d{1,2}[.)](?=\s))\s*")
_NAMED_LIST = re.compile(r"[A-Z][\w &/]{1,30}:\s")  # "Languages: Python, SQL"
_SKILLS = re.compile(r"[^\s,.]+(?: [^\s,.]+){0,2}(?:, [^\s,]+(?: [^\s,]+){0,2})+")  # "Go, Power BI"
EXTRA_SPACE = 0.4  # line heights above an entry, over the usual space
MOST_USUAL_SPACE = 0.3  # line heights; more is always a gap between two things
INDENT = 3.0  # points
SAME_SIZE = 0.6  # points

# For a heading with unusual words, its entries show what the section holds.
_JOB_WORDS = re.compile(
    r"\b(?:intern|internship|trainee|engineer|developer|analyst|associate|apprentice|consultant"
    r"|freelancer?|manager|executive|full.?time|part.?time)\b",
    re.I,
)
_CLUB_WORDS = re.compile(
    r"\b(?:club|society|secretary|president|treasurer|volunteer|captain|coordinator|organi[sz]er"
    r"|member|committee|council|chapter|fest|nss|ncc)\b",
    re.I,
)


@dataclass(frozen=True)
class Entry:
    type: EntryType | Literal["EDUCATION"]
    title: str
    lines: tuple[str, ...]  # wrapped lines are joined, the title is the first one

    @property
    def text(self) -> str:
        return "\n".join(self.lines)


@dataclass(frozen=True)
class ResumeParts:
    header: tuple[str, ...]
    entries: tuple[Entry, ...]
    confidence: float  # share of the text that sits under a heading we know


@dataclass(frozen=True)
class _Text:
    """One bullet, title or paragraph. Lines that were wrapped are joined."""

    text: str
    first: Line
    last: Line

    @property
    def is_bullet(self) -> bool:
        return bool(BULLET.match(self.first.text))

    @property
    def is_dated(self) -> bool:
        return has_end_date(self.text)


@dataclass
class _Draft:
    section: Section | Literal["UNKNOWN"]
    heading: Heading | None = None
    lines: list[Line] = field(default_factory=list)


def split_resume(lines: Sequence[Line]) -> ResumeParts:
    drafts = [_Draft("HEADER")]
    for part in find_headings(lines):
        if isinstance(part, Heading):
            drafts.append(_Draft(part.kind, part))
        else:
            drafts[-1].lines.append(part)
    header = tuple(line.text for line in drafts[0].lines)
    entries = tuple(entry for draft in drafts[1:] for entry in _entries(draft))
    known = sum(len(entry.text) for entry in entries if entry.type != "OTHER")
    total = sum(len(entry.text) for entry in entries) + sum(map(len, header[4:]))
    return ResumeParts(header, entries, known / total if total else 0.0)


def _entries(draft: _Draft) -> list[Entry]:
    if not draft.lines:
        # Usual words alone say nothing about the student. Others may be a title, so keep them.
        if draft.heading is None or draft.heading.is_usual:
            return []
        return [Entry("OTHER", draft.heading.text, (draft.heading.text,))]
    texts = _join_wrapped(draft.lines)
    section = _guess_section(texts) if draft.section == "UNKNOWN" else draft.section
    if section in {"SKILL_LIST", "OTHER"}:
        groups = [texts]
    elif section in {"CERTIFICATE", "ACHIEVEMENT"}:
        groups = [[text] for text in texts]
    else:
        groups = _group(texts)
    return [
        Entry(section, _title(group[0].text), tuple(text.text for text in group))
        for group in groups
    ]


def _group(texts: list[_Text]) -> list[list[_Text]]:
    groups = [[texts[0]]]
    spaces = [line.space_before for text in texts for line in (text.first, text.last)][2:]
    usual_space = min([MOST_USUAL_SPACE, *(space for space in spaces if space > 0)])
    margin = min(
        (text.first.x0 for text in texts if text.is_bullet == texts[0].is_bullet), default=0.0
    )
    for text in texts[1:]:
        if _starts_entry(text, texts[0], groups[-1], margin, usual_space):
            groups.append([text])
        else:
            groups[-1].append(text)
    return groups


def _starts_entry(
    text: _Text, title: _Text, current: list[_Text], margin: float, usual_space: float
) -> bool:
    """An entry starts where a line looks like the first title of the section."""
    same_look = (
        text.is_bullet == title.is_bullet
        and text.first.bold == title.first.bold
        and abs(text.first.size - title.first.size) < SAME_SIZE
    )
    if not same_look or text.first.x0 > margin + INDENT or text.text[:1].islower():
        return False
    if title.is_bullet:
        return True
    if _NAMED_LIST.match(text.text) and not _NAMED_LIST.match(title.text):
        return False  # "Tech: React" under the points
    previous = current[-1]
    both_dated = text.is_dated and title.is_dated
    if previous.is_bullet or both_dated:
        return True
    if text.first.space_before > usual_space + EXTRA_SPACE:
        return True
    # A title in bold under plain text. Two bold rows together are one title: company and role.
    return text.first.bold and not previous.first.bold


def _guess_section(texts: list[_Text]) -> EntryType:
    if all(_SKILLS.fullmatch(text.text) for text in texts):
        return "SKILL_LIST"
    titled = [group for group in _group(texts) if _has_title(group)]
    if not titled:
        return "OTHER"
    heads = [" ".join(text.text for text in group[:2] if not text.is_bullet) for group in titled]
    for section, words in (("CLUB", _CLUB_WORDS), ("JOB", _JOB_WORDS)):
        if sum(bool(words.search(head)) for head in heads) * 2 >= len(heads):
            return section
    return "PROJECT"


def _has_title(group: list[_Text]) -> bool:
    title = group[0]
    has_points = any(text.is_bullet for text in group[1:])
    return not title.is_bullet and (title.is_dated or title.first.bold or has_points)


def _join_wrapped(lines: Sequence[Line]) -> list[_Text]:
    """A line continues the one above if that one was cut off."""
    texts: list[_Text] = []
    # A bullet may hang left of the titles, so it doesn't show where the text starts.
    starts = [line.x0 for line in lines if not BULLET.match(line.text)]
    margin = min(starts) if starts and not BULLET.match(lines[0].text) else lines[0].x0
    for line in lines:
        text = line.text.strip()
        if texts and not BULLET.match(text) and _continues(texts[-1], line, margin):
            above = texts[-1]
            texts[-1] = _Text(_join(above.text, text), above.first, line)
        else:
            texts.append(_Text(BULLET.sub("", text) or text, line, line))
    return texts


def _join(first: str, rest: str) -> str:
    return first.removesuffix("-") + rest if first.endswith("-") else f"{first} {rest}"


def _continues(above: _Text, line: Line, margin: float) -> bool:
    previous = above.last
    if previous.page == line.page and line.space_before > 0.9:
        return False
    if line.text[:1].islower():
        return True
    has_dates_apart = line.label is not None and has_end_date(line.text)
    if _NAMED_LIST.match(line.text) or has_dates_apart:
        return False
    # The line was cut because the next word had no room left on it.
    was_full = previous.x1 + line.first_word_width > previous.column_right
    is_hanging = line.x0 > above.first.x0 + INDENT
    if above.is_bullet and is_hanging and line.x0 > margin + INDENT:
        return True
    return was_full and line.bold == previous.bold and not has_end_date(previous.text)


def _title(first_line: str) -> str:
    return (
        re.split(r"\s*[|–—•]\s*|\s{2,}|\s-\s", ENDS_WITH_DATE.sub("", RANGE.sub("", first_line)))[
            0
        ].strip(" ,:-|")
        or (first_line[:80])
    )
