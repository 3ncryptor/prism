"""Split a resume into sections, and sections into entries. Spec: buildPlan.md section 9, step 5.

A wrong guess never loses text: a line that fits nowhere is kept in an OTHER entry.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from statistics import median
from typing import Literal

from prism.documents.dates import ENDS_WITH_DATE, RANGE
from prism.models.document import Line

type EntryType = Literal[
    "PROJECT", "JOB", "CLUB", "CERTIFICATE", "ACHIEVEMENT", "SKILL_LIST", "OTHER"
]
type Section = EntryType | Literal["HEADER", "EDUCATION"]

# First match wins, so "work projects" is a project and "project experience" too.
_HEADINGS: tuple[tuple[Section, str], ...] = (
    ("PROJECT", r"projects?|personal work|portfolio"),
    ("CLUB", r"responsibilit|leadership|extra ?-?curricular|co ?-?curricular|volunteer|clubs?"
             r"|societ|activities|community|positions? (?:held|of(?: responsibilit)?)"),
    ("CERTIFICATE", r"certificat|courses?|coursework|training|moocs?"),
    ("ACHIEVEMENT", r"achievements?|awards?|hono[u]?rs?|competitions?|publications?|hackathons?"),
    ("JOB", r"experience|employment|internships?|work history|professional background"),
    ("SKILL_LIST", r"skills?|technologies|tech stack|tools|languages|competenc|proficienc"
                   r"|expertise"),
    ("EDUCATION", r"education|academics?|qualifications?|schooling"),
    ("OTHER", r"summary|objective|profile|about( me)?|interests?|hobbies|references?|declaration"
              r"|personal (details|information)|contact"),
)  # fmt: skip
_HEADING_PATTERNS = tuple((name, re.compile(rf"\b(?:{p})", re.I)) for name, p in _HEADINGS)
MAX_HEADING_WORDS = 5
# The usual wordings count without a special look: "Projects", "Work Experience".
_PLAIN_HEADING = re.compile(
    r"(?:(?:work|technical|personal|academic|key|relevant|professional|other|my|core|major"
    r"|industry|research|selected|notable|side|college|course|programming|software|soft)\s+)?"
    rf"(?:{'|'.join(p for _, p in _HEADINGS)})\w*(?:\s+(?:and|&|of)\s+\w+)?",
    re.I,
)

BULLET = re.compile(r"^\s*(?:[•●○▪■◦‣⁃∙·*➢➤►✓✔]|[-–—](?=\s)|\d{1,2}[.)](?=\s))\s*")
_NAMED_LIST = re.compile(r"[A-Z][\w &/]{1,30}:\s")  # "Languages: Python, SQL"
_SENTENCE_LENGTH = 60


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


@dataclass
class _Draft:
    section: Section
    lines: list[Line] = field(default_factory=list)


def split_resume(lines: Sequence[Line]) -> ResumeParts:
    drafts = _sections(lines)
    header = tuple(
        line.text for draft in drafts if draft.section == "HEADER" for line in draft.lines
    )
    entries = tuple(entry for draft in drafts for entry in _entries(draft))
    known = sum(len(entry.text) for entry in entries if entry.type != "OTHER")
    total = sum(len(entry.text) for entry in entries) + sum(map(len, header[4:]))
    return ResumeParts(header, entries, known / total if total else 0.0)


def _sections(lines: Sequence[Line]) -> list[_Draft]:
    body_size = median(line.size for line in lines) if lines else 0
    drafts = [_Draft("HEADER")]
    for line in lines:
        section = _heading(line, body_size)
        rest: Line | None = None
        if section is None:
            section = _heading_name(line.label) if line.label else None
            rest = _without_label(line) if section else line
        if section and section != drafts[-1].section:
            drafts.append(_Draft(section))
        if rest:
            drafts[-1].lines.append(rest)
    return drafts


def _without_label(line: Line) -> Line:
    """In a table, the heading and the first entry share a row."""
    text = line.text.removeprefix(line.label or "").strip()
    return line.model_copy(update={"text": text, "x0": line.after_label_x0, "bold": False})


def _heading(line: Line, body_size: float) -> Section | None:
    text = line.text.strip().rstrip(":").strip()
    words = text.split()
    if not 0 < len(words) <= MAX_HEADING_WORDS or BULLET.match(text) or re.search(r"\d", text):
        return None
    if text[0].islower():
        return None
    if _PLAIN_HEADING.fullmatch(text):
        return _heading_name(text)
    is_large = line.size > body_size * 1.08
    if not (text.isupper() or line.bold or is_large):
        return None
    for name, pattern in _HEADING_PATTERNS:
        found = pattern.search(text)
        # "Coding Club" in bold is the title of an entry, so most of the text must be the word.
        if found and len(found.group()) >= len(text) * 0.5:
            return name
    return "OTHER" if text.isupper() and is_large and len(words) <= 3 else None


def _heading_name(written: str) -> Section | None:
    """The section for a heading in one of the usual wordings."""
    text = written.strip().rstrip(":").strip()
    if not text or text[0].islower() or not _PLAIN_HEADING.fullmatch(text):
        return None
    return next((name for name, pattern in _HEADING_PATTERNS if pattern.search(text)), None)


def _entries(draft: _Draft) -> list[Entry]:
    if draft.section == "HEADER" or not draft.lines:
        return []
    if draft.section in {"SKILL_LIST", "OTHER"}:
        text = tuple(_join_wrapped(draft.lines))
        return [Entry(draft.section, text[0][:80], text)]
    margin = min(line.x0 for line in draft.lines)
    groups: list[list[Line]] = []
    for line in draft.lines:
        if not groups or _starts_entry(line, groups[-1], margin, draft.section):
            groups.append([line])
        else:
            groups[-1].append(line)
    entries = []
    for group in groups:
        text = tuple(_join_wrapped(group))
        entries.append(Entry(draft.section, _title(text[0]), text))
    return entries


def _starts_entry(line: Line, current: list[Line], margin: float, section: Section) -> bool:
    if section in {"CERTIFICATE", "ACHIEVEMENT"}:
        return bool(BULLET.match(line.text)) or _looks_new(line, margin)
    if BULLET.match(line.text) or not _looks_new(line, margin):
        return False
    previous = current[-1]
    has_bullets = any(BULLET.match(other.text) for other in current)
    if has_bullets:
        # Back at the margin after bullets. A wrapped bullet stays indented.
        return True
    has_body = len(current) > 1 and any(len(o.text) > _SENTENCE_LENGTH for o in current[1:])
    marked = line.bold and not previous.bold
    spaced = line.space_before > 0.6 and line.space_before > previous.space_before * 1.5
    return (has_body and (marked or spaced or _has_date(line.text))) or (
        marked and spaced and len(current) > 1
    )


def _has_date(text: str) -> bool:
    return bool(RANGE.search(text) or ENDS_WITH_DATE.search(text))


def _looks_new(line: Line, margin: float) -> bool:
    return line.x0 <= margin + 3 and not line.text[:1].islower()


def _join_wrapped(lines: Sequence[Line]) -> list[str]:
    """One string per bullet or line. A line continues the one above if that one was cut off."""
    joined: list[str] = []
    previous: Line | None = None
    for line in lines:
        text = line.text.strip()
        is_bullet = bool(BULLET.match(text))
        if previous and not is_bullet and _continues(previous, line):
            joined[-1] = _join(joined[-1], text)
        else:
            joined.append(BULLET.sub("", text) if is_bullet else text)
        previous = line
    return [text for text in joined if text]


def _join(first: str, rest: str) -> str:
    return first.removesuffix("-") + rest if first.endswith("-") else f"{first} {rest}"


def _continues(previous: Line, line: Line) -> bool:
    if previous.page == line.page and line.space_before > 0.9:
        return False
    if _NAMED_LIST.match(line.text):
        return False
    # The line was cut because the next word had no room left on it.
    was_full = previous.x1 + line.first_word_width > previous.column_right
    inside_bullet = bool(BULLET.match(previous.text)) and line.x0 > previous.x0 + 3
    return (
        inside_bullet
        or line.text[:1].islower()
        or (was_full and line.bold == previous.bold and not _has_date(previous.text))
    )


def _title(first_line: str) -> str:
    return (
        re.split(r"\s*[|–—•]\s*|\s{2,}|\s-\s", ENDS_WITH_DATE.sub("", RANGE.sub("", first_line)))[
            0
        ].strip(" ,:-|")
        or (first_line[:80])
    )
