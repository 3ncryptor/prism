"""Read the college's two-column JD form: label on the left, value on the right.

Position decides what is a label, never the words, so text inside a value can't start a new field.
Spec: buildPlan.md section 10.0, step 1.
"""

import re
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from itertools import pairwise

from prism.documents.lines import to_lines, to_rows
from prism.models.document import Edge, Line, Page, Word
from prism.models.jd import JdForm

# How each label starts, in small letters without punctuation. Forms add words after it.
LABELS: dict[str, tuple[str, ...]] = {
    "company_name": ("company name", "name of the company"),
    "website": ("website", "company website"),
    "designation": ("designation", "job title"),
    "opportunity_type": ("opportunity type",),
    "openings": ("no of openings", "number of openings"),
    "graduation_year": ("graduation year", "graduating year"),
    "joining_location": ("joining location", "job location"),
    "mode_of_work": ("mode of work",),
    "joining_month": ("joining month",),
    "duration": ("duration",),
    "stipend": ("stipend",),
    "ppo": ("ppo",),
    "eligibility": ("eligibility criteria", "eligibility"),
    "role_overview": ("role overview",),
    "looking_for": ("what we look for", "what we are looking for"),
    "good_to_have": ("good to have",),
    "interviews": ("interviews", "no of interviews"),
    "selection_process": ("selection process",),
    "additional_information": ("additional information",),
}
FILLER = {
    *("", "na", "n a", "none", "nil", "unknown", "not applicable", "tbd", "to be decided"),
    *("must have skills", "good to have skills"),
}
MIN_FIELDS = 6  # a free-text JD may have one or two of these headings
SAME_LINE = 3.0  # points. A border is often drawn as a thin box, or in pieces
MIN_GAP = 8.0  # points between a label and its value when no lines are drawn
MIN_LABEL_ROWS = 3
MAX_LABEL_WORDS = 6
LABEL_COLUMN_PART = 0.8  # how much of the label column a line must cross to end a row
_BULLET = re.compile(r"^\s*(?:[•●▪◦‣*\-–]|\(?\d{1,2}[.)])\s")

type Span = tuple[float, float]


@dataclass(frozen=True)
class _Row:
    label: str
    lines: tuple[Line, ...]
    right: float  # where a full line of the value column ends


def read_form(pages: Sequence[Page]) -> JdForm | None:
    """The fields, or None when the JD isn't on the form. Remove hidden text first."""
    by_page: list[list[_Row]] = []
    split: float | None = None
    for page in pages:
        rows, split = _read_page(page, split)
        if rows:
            by_page.append(rows)
    found: dict[str, list[_Row]] = {}
    current: str | None = None
    for row in _label_page_ends(by_page):
        if row.label:
            current = field_for(row.label)
        if current:
            found.setdefault(current, []).append(row)
    if len(found) < MIN_FIELDS or not found.keys() & {"role_overview", "looking_for"}:
        return None
    return JdForm(**{name: _without_filler(_join(rows)) for name, rows in found.items()})


def _label_page_ends(by_page: Sequence[Sequence[_Row]]) -> list[_Row]:
    """All rows in order. A label in the middle of a tall box can be printed on the next page,
    after the start of its own text. That start then gets the label too."""
    result: list[_Row] = []
    for number, rows in enumerate(by_page):
        after = by_page[number + 1][0] if number + 1 < len(by_page) else None
        if after and after.label and not rows[-1].label and len(rows) > 1:
            rows = [*rows[:-1], replace(rows[-1], label=after.label)]
        result.extend(rows)
    return result


def field_for(label: str) -> str | None:
    plain = _plain(label)
    starts = ((start, name) for name, all_starts in LABELS.items() for start in all_starts)
    matches = [pair for pair in starts if plain == pair[0] or plain.startswith(pair[0] + " ")]
    return max(matches, key=lambda pair: len(pair[0]))[1] if matches else None


def join_lines(lines: Iterable[tuple[Line, float]]) -> str:
    """Wrapped lines become one line again, so "Spring" and "Boot" stay together.

    Each line comes with the place where a full line ends in its column.
    """
    text = ""
    before: tuple[Line, float] | None = None
    for line, right in lines:
        if before:
            text += " " if _is_wrapped(*before, line) else "\n"
        text += line.text
        before = (line, right)
    return text


def _is_wrapped(line: Line, right: float, after: Line) -> bool:
    if _BULLET.match(after.text) or after.space_before > 0.8:
        return False
    # The next line's first word would have fitted here, so the writer ended this line.
    return line.x1 + line.size * 0.3 + after.first_word_width > right


def _read_page(page: Page, last_split: float | None) -> tuple[list[_Row], float | None]:
    vertical = _merge((e.x0, (e.top, e.bottom)) for e in page.edges if _is_vertical(e))
    split = _split_from_lines(vertical, page.words, last_split)
    if split is not None:
        groups = _rows_between_lines(page, vertical[split], split)
    else:
        split = _split_from_words(page.words) or last_split
        if split is None:
            return [], None
        groups = _rows_from_words(page.words, split)
    right = max((word.x1 for _, value in groups for word in value), default=page.width)
    rows = [
        _Row(label, to_lines([page.model_copy(update={"words": tuple(value)})]), right)
        for label, value in groups
    ]
    return rows, split


def _is_vertical(edge: Edge) -> bool:
    return edge.bottom - edge.top > edge.x1 - edge.x0


def _merge(pieces: Iterable[tuple[float, Span]]) -> dict[float, list[Span]]:
    """Pieces at nearly the same place are one line. Returns the parts each line covers."""
    lines: dict[float, list[Span]] = {}
    place = None
    for at, span in sorted(pieces):
        if place is None or at - place > SAME_LINE:
            place = at
        lines.setdefault(place, []).append(span)
    return {at: _join_spans(spans) for at, spans in lines.items()}


def _join_spans(spans: list[Span]) -> list[Span]:
    joined: list[Span] = []
    for start, end in sorted(spans):
        if joined and start - joined[-1][1] <= SAME_LINE:
            joined[-1] = (joined[-1][0], max(joined[-1][1], end))
        else:
            joined.append((start, end))
    return joined


def _length(spans: Iterable[Span]) -> float:
    return sum(end - start for start, end in spans)


def _split_from_lines(
    vertical: dict[float, list[Span]], words: Sequence[Word], last: float | None
) -> float | None:
    """The line between labels and values: the longest one with words on both sides."""
    near = [x for x in vertical if last is not None and abs(x - last) <= SAME_LINE]
    if near:
        return near[0]
    inside = {
        x: _length(spans)
        for x, spans in vertical.items()
        if any(_beside(w, spans) and w.x1 <= x + 1 for w in words)
        and any(_beside(w, spans) and w.x0 >= x - 1 for w in words)
    }
    if not inside:
        return None
    longest = max(inside.values())
    return min(x for x, length in inside.items() if length >= longest * 0.95)


def _beside(word: Word, spans: Iterable[Span]) -> bool:
    middle = (word.top + word.bottom) / 2
    return any(start <= middle <= end for start, end in spans)


def _rows_between_lines(
    page: Page, parts: Sequence[Span], split: float
) -> list[tuple[str, list[Word]]]:
    """One row between each two lines that cross the label column. A smaller table inside a value
    doesn't cross it. Text beside the form, such as a title, is outside every part."""
    left = min(edge.x0 for edge in page.edges)
    across = _merge((e.top, (e.x0, min(e.x1, split))) for e in page.edges if not _is_vertical(e))
    ends_row = [
        y
        for y, spans in across.items()
        if _length(span for span in spans if span[1] > span[0])
        >= (split - left) * LABEL_COLUMN_PART
    ]
    rows = []
    for start, end in parts:
        places = [start, *(y for y in ends_row if start + SAME_LINE < y < end - SAME_LINE), end]
        for top, bottom in pairwise(places):
            inside = [word for word in page.words if _beside(word, [(top, bottom)])]
            rows.append(_at_split(inside, split))
    return [(label, value) for label, value in rows if label or value]


def _at_split(words: Sequence[Word], split: float) -> tuple[str, list[Word]]:
    label = [word for word in words if (word.x0 + word.x1) / 2 < split]
    value = [word for word in words if (word.x0 + word.x1) / 2 >= split]
    return " ".join(word.text for row in to_rows(label) for word in row), value


def _split_from_words(words: Sequence[Word]) -> float | None:
    """Without drawn lines: the place where values start after most of the known labels."""
    starts: Counter[int] = Counter()
    for row in to_rows(words):
        for size, (before, after) in enumerate(pairwise(row[: MAX_LABEL_WORDS + 1]), start=1):
            if after.x0 - before.x1 >= MIN_GAP:
                if field_for(" ".join(word.text for word in row[:size])):
                    starts[round(after.x0)] += 1
                break
    if not starts:
        return None
    place, count = starts.most_common(1)[0]
    return place - MIN_GAP / 2 if count >= MIN_LABEL_ROWS else None


def _rows_from_words(words: Sequence[Word], split: float) -> list[tuple[str, list[Word]]]:
    rows: list[tuple[str, list[Word]]] = []
    for line in to_rows(words):
        label, value = _at_split(line, split)
        if rows and (not label or (rows[-1][0] and _continues(rows[-1][0], label))):
            whole = f"{rows[-1][0]} {label}".strip()
            rows[-1] = (whole, [*rows[-1][1], *value])
        else:
            rows.append((label, value))
    return rows


def _continues(label: str, more: str) -> bool:
    """A long label takes two lines: "What we look" and "for in a candidate"."""
    both = _plain(f"{label} {more}")
    if field_for(label):
        return more[0].islower()
    return any(
        start.startswith(both) or both.startswith(start)
        for starts in LABELS.values()
        for start in starts
    )


def _join(rows: Sequence[_Row]) -> str:
    return join_lines((line, row.right) for row in rows for line in row.lines).strip()


def _without_filler(value: str) -> str:
    return "" if _plain(value) in FILLER else value


def _plain(text: str) -> str:
    return " ".join(re.findall(r"[^\W_]+", text.casefold().replace("&", " and ")))
