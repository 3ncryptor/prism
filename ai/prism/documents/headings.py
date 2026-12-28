"""Find the headings of a resume, by their words and by how they look. Spec: section 9, step 5.

Words alone are not enough: "Course project" is a heading on one resume and a detail on another. So
a line needs the look of a heading too. The look of the headings with usual words then shows which
other lines are headings, such as "Things I love making".
"""

import re
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass, replace
from itertools import pairwise
from statistics import median
from typing import Literal

from prism.documents.dates import has_end_date
from prism.models.document import Line

type EntryType = Literal[
    "PROJECT", "JOB", "CLUB", "CERTIFICATE", "ACHIEVEMENT", "SKILL_LIST", "OTHER"
]
type Section = EntryType | Literal["HEADER", "EDUCATION"]
type HeadingKind = Section | Literal["UNKNOWN"]

# First match wins, so "work projects" is a project and "project experience" too.
_KEYWORDS: tuple[tuple[Section, str], ...] = (
    ("PROJECT", r"projects?|personal work|portfolio|open source"),
    ("CLUB", r"responsibilit\w*|leadership|extra ?-?curriculars?|co ?-?curriculars?"
             r"|volunteer\w*|clubs?|societ\w+|activities|community|positions? held"),
    ("CERTIFICATE", r"certificat\w+|courses?|coursework|trainings?|moocs?"),
    ("ACHIEVEMENT", r"achievements?|awards?|hono[u]?rs?|competitions?|publications?|hackathons?"),
    ("JOB", r"experiences?|employment|internships?|work history|professional background|career"),
    ("SKILL_LIST", r"skills?|skillset|technologies|tech stack|tools?|languages?|competenc\w+"
                   r"|proficienc\w+|expertise"),
    ("EDUCATION", r"education\w*|academics?|qualifications?|schooling"),
    ("OTHER", r"summary|objectives?|profile|about|interests?|hobbies|references?|declaration"
              r"|personal (?:details|information)|contact"),
)  # fmt: skip
_PATTERNS = tuple((name, re.compile(rf"\b(?:{words})\b", re.I)) for name, words in _KEYWORDS)
_ANY_KEYWORD = re.compile("|".join(rf"\b(?:{words})\b" for _, words in _KEYWORDS), re.I)
# Words that may stand around a keyword in a heading and say nothing about the section.
_FILLERS = frozenset(
    "a and of the in my me i other key core major main work working professional technical personal"
    " academic relevant industry industrial research selected notable side college course"
    " programming software soft positions position details background set additional"
    " career history known service".split()
)
_CAREER_OBJECTIVE = re.compile(r"\bcareer (?=objective|summary|profile)", re.I)

MAX_HEADING_WORDS = 6
_CUT_OFF = re.compile(r"(?:\b(?:and|or|of|the)|&)$", re.I)  # "Clubs and", with more on the next row
_NOT_IN_HEADING = re.compile(r"[\d@•●○▪■◦*➢➤►✓✔]|^[-–—]|\.$")
LARGER = 1.05  # times the size of the body text
EXTRA_SPACE = 0.4  # line heights above a heading, over the usual space
WRAPPED_SPACE = 0.45  # line heights between two lines of one heading
SAME_PLACE = 3.0  # points
MIN_INDENT = 10.0  # points; how far a bullet may stand from the text above it


@dataclass(frozen=True)
class Heading:
    kind: HeadingKind
    text: str

    @property
    def is_usual(self) -> bool:
        return usual_name(self.text) is not None


type Part = Heading | Line


@dataclass(frozen=True)
class _Look:
    size: float
    bold: bool
    capitals: bool
    is_apart: bool = False  # only for a line that looks like the text in every other way

    def is_prominent(self, body: "_Look") -> bool:
        is_larger = self.size > body.size * LARGER
        return is_larger or (self.capitals and not body.capitals) or self.is_apart


def find_headings(lines: Sequence[Line]) -> list[Part]:
    """The same lines in the same order, with the headings marked."""
    parts = _split_side_headings(lines)
    own = [part for part in parts if isinstance(part, Line)]
    if not own:
        return parts
    body, look_of = _looks(own)
    usual = _usual_headings(own, body, look_of)
    looks = Counter(look_of[id(line)] for line in own if id(line) in usual)
    trusted = {look for look, count in looks.items() if count > 1} or set(looks)
    shared = {
        look_of[id(line)] for line, after in pairwise(own) if _is_title_below(line, after, look_of)
    }
    learned = {look for look in trusted - shared if look.is_prominent(body)}

    result: list[Part] = []
    above: Line | None = None  # the line before, if it was a heading
    for part in parts:
        is_heading = (
            isinstance(part, Line)
            and look_of[id(part)] in trusted
            and (id(part) in usual or (look_of[id(part)] in learned and part is not own[0]))
            and _has_heading_shape(part.text)
        )
        if isinstance(part, Heading) or not is_heading:
            result.append(part)
            above = None
            continue
        last = result[-1] if result else None
        if above and isinstance(last, Heading) and _is_wrapped(above, part):
            text = f"{last.text} {part.text}"
            result[-1] = Heading(likely_name(text) or last.kind, text)
        else:
            kind = usual.get(id(part)) or likely_name(part.text) or "UNKNOWN"
            result.append(Heading(kind, part.text))
        above = part
    return result


def usual_name(written: str) -> Section | None:
    """The section, if the whole text is a heading in the usual words: "Relevant Coursework"."""
    text = _CAREER_OBJECTIVE.sub("", written.strip())
    if not _has_heading_shape(text) or _CUT_OFF.search(text):
        return None
    rest = _ANY_KEYWORD.sub(" ", text)
    if any(word.lower() not in _FILLERS for word in re.findall(r"[^\W_]+", rest)):
        return None
    return likely_name(text)


def likely_name(text: str) -> Section | None:
    """The section for any usual word in the text. Only for a line known to be a heading."""
    text = _CAREER_OBJECTIVE.sub("", text)
    return next((name for name, pattern in _PATTERNS if pattern.search(text)), None)


def _has_heading_shape(text: str) -> bool:
    words = text.split()
    is_short = 0 < len(words) <= MAX_HEADING_WORDS
    return is_short and not text[0].islower() and not _NOT_IN_HEADING.search(text)


def _looks(lines: Sequence[Line]) -> tuple[_Look, dict[int, _Look]]:
    """The look of the text, and of each line by its ID."""
    plain = {id(line): _look(line) for line in lines}
    letters: Counter[_Look] = Counter()
    for line in lines:
        letters[plain[id(line)]] += len(line.text)
    body = letters.most_common(1)[0][0]
    enough = median(line.space_before for line in lines) + EXTRA_SPACE
    apart = {
        id(line): replace(body, is_apart=True)
        for line in lines
        if plain[id(line)] == body and line.space_before > enough
    }
    return body, plain | apart


def _look(line: Line) -> _Look:
    return _Look(round(line.size * 2) / 2, line.bold, line.text.isupper())


def _usual_headings(
    lines: Sequence[Line], body: _Look, look_of: dict[int, _Look]
) -> dict[int, Section]:
    """By the ID of the line: usual words, and something that sets the line apart from the text."""
    found: dict[int, Section] = {}
    previous: Line | None = None
    for line in lines:
        name = usual_name(line.text)
        look = look_of[id(line)]
        is_top = previous is None or line.page != previous.page or line.top < previous.top
        # At the top of a page there is no space to see, but a title just above has a detail here.
        is_top = is_top and not (previous and has_end_date(previous.text))
        if name and (look.is_prominent(body) or look.bold > body.bold or is_top):
            found[id(line)] = name
            if look == body:
                look_of[id(line)] = replace(body, is_apart=True)
        previous = line
    return found


def _is_title_below(heading: Line, line: Line, look_of: dict[int, _Look]) -> bool:
    """An entry title in the look of the heading above it. Then only usual words make a heading."""
    if look_of[id(heading)] != look_of[id(line)] or usual_name(line.text):
        return False
    return usual_name(heading.text) is not None or not _is_wrapped(heading, line)


def _is_wrapped(above: Line, line: Line) -> bool:
    is_close = line.page == above.page and line.space_before < WRAPPED_SPACE
    both_whole = usual_name(above.text) and usual_name(line.text)
    return is_close and abs(line.x0 - above.x0) < SAME_PLACE and not both_whole


@dataclass(frozen=True)
class _Block:
    """A few words left of the text, on one row or wrapped over more."""

    text: str
    rows: tuple[Line, ...]
    text_x0: float  # where the text beside it starts

    @property
    def stands_out(self) -> bool:
        return self.rows[0].bold or self.text.isupper()


def _split_side_headings(lines: Sequence[Line]) -> list[Part]:
    """In a table, a heading and the first line of its section share a row."""
    blocks = {n: block for n in range(len(lines)) if (block := _block_at(lines, n))}
    usual = {n: b for n, b in blocks.items() if usual_name(b.text) and b.stands_out}
    # Two usual headings show where the headings stand. Then others there are headings as well.
    column = next(iter(usual.values())) if len(usual) > 1 else None
    if column is None:  # one alone could be the first cell of a table's header row
        usual = {n: b for n, b in usual.items() if not b.rows[0].after_label_bold}
    result: list[Part] = []
    done = 0
    for n, line in enumerate(lines):
        if n < done:
            continue
        block = blocks.get(n)
        if block and (n in usual or (column and n > min(usual) and _is_below(column, block))):
            result.append(Heading(likely_name(block.text) or "UNKNOWN", block.text))
            result.extend(rest for row in block.rows if (rest := _without_label(row, block)))
            done = n + len(block.rows)
        else:
            result.append(line)
    return result


def _block_at(lines: Sequence[Line], start: int) -> _Block | None:
    first = lines[start]
    if not first.label or first.after_label_x0 is None:
        return None
    text, rows = first.label, [first]
    for line in lines[start + 1 :]:
        words = line.label or (line.text if line.x1 < first.after_label_x0 else None)
        if not words or line.bold != first.bold or not _is_wrapped(rows[-1], line):
            break
        if usual_name(text) and usual_name(words):
            break
        text = f"{text} {words}"
        rows.append(line)
    return _Block(text, tuple(rows), first.after_label_x0)


def _is_below(column: _Block, block: _Block) -> bool:
    same_left = abs(column.rows[0].x0 - block.rows[0].x0) < SAME_PLACE
    same_look = column.rows[0].bold == block.rows[0].bold
    return same_left and same_look and abs(column.text_x0 - block.text_x0) < 2 * MIN_INDENT


def _without_label(row: Line, block: _Block) -> Line | None:
    if not row.label:
        return None
    text = row.text.removeprefix(row.label).strip()
    x0 = row.after_label_x0 or block.text_x0
    return row.model_copy(
        update={"text": text, "x0": x0, "bold": row.after_label_bold, "label": None}
    )
