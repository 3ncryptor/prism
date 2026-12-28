"""Words to lines in reading order, also when the page has two columns. Spec: section 9, step 2."""

from collections import Counter
from collections.abc import Sequence
from itertools import pairwise
from statistics import median

from prism.documents.dates import ENDS_WITH_DATE, RANGE
from prism.documents.headings import usual_name
from prism.models.document import Line, Page, Word

MIN_COLUMN_ROWS = 6
MIN_GUTTER = 8.0  # points of empty space between two columns
MAX_LABEL_WORDS = 5  # "Jan 2027 - Mar 2027"
MAX_BULLET_INDENT = 12
MIN_FILLED = 0.5  # of a column's rows; headings or dates beside the text fill far fewer
BULLETS = "•●○▪■◦‣⁃∙·*➢➤►✓✔-–—"
SAME_START = 4.0  # points; lines of one column start this close to each other

type Row = list[Word]


def to_lines(pages: Sequence[Page]) -> tuple[Line, ...]:
    return tuple(
        line
        for number, page in enumerate(pages, start=1)
        for block in _blocks(to_rows(page.words), page.width)
        for line in _lines(block, number)
    )


def to_rows(words: Sequence[Word]) -> list[Row]:
    """Words on the same height, left to right."""
    rows: list[Row] = []
    for word in sorted(words, key=lambda w: ((w.top + w.bottom) / 2, w.x0)):
        middle = (word.top + word.bottom) / 2
        if rows and middle < max(w.bottom for w in rows[-1][:1]) and middle > rows[-1][0].top:
            rows[-1].append(word)
        else:
            rows.append([word])
    return [sorted(row, key=lambda w: w.x0) for row in rows]


def _blocks(rows: list[Row], width: float) -> list[list[Row]]:
    """The whole page, or: above the columns, left column, right column, below them."""
    found = _find_columns(rows, width)
    if not found:
        return [rows]
    start, end, gutter = found
    middle = rows[start:end]
    left = [side for row in middle if (side := [w for w in row if w.x1 <= gutter])]
    right = [side for row in middle if (side := [w for w in row if w.x0 >= gutter])]
    return [rows[:start], left, right, *_blocks(rows[end:], width)]


def _find_columns(rows: list[Row], width: float) -> tuple[int, int, float] | None:
    """The longest run of rows with an empty strip at the same place and real text on both sides."""
    best = _columns_by_headings(rows)
    if best:
        return best
    starts = Counter(
        round(after.x0) for row in rows for before, after in pairwise(row) if _is_gap(before, after)
    )
    starts.update(round(row[0].x0) for row in rows if row[0].x0 > width * 0.25)
    # Titles, and the bullets under them, start a few points apart but are one column.
    near = Counter({x: sum(starts[x + step] for step in range(MAX_BULLET_INDENT)) for x in starts})
    for x, count in near.most_common(8):
        if count < MIN_COLUMN_ROWS or not width * 0.2 < x < width * 0.8:
            continue
        gutter = x - SAME_START / 2
        run_start = 0
        for index in range(len(rows) + 1):
            if index < len(rows) and not _crosses(rows[index], gutter):
                continue
            longer = best is None or index - run_start > best[1] - best[0]
            if longer and _is_two_columns(rows[run_start:index], gutter):
                best = (run_start, index, gutter)
            run_start = index + 1
    return best


def _columns_by_headings(rows: list[Row]) -> tuple[int, int, float] | None:
    """Two headings side by side, such as "Summary" and "Projects", show even short columns."""
    for start, row in enumerate(rows):
        for size, (before, after) in enumerate(pairwise(row), start=1):
            sides = (row[:size], row[size:])
            same_look = before.bold == after.bold and abs(before.size - after.size) < 1
            is_pair = same_look and all(usual_name(_text(side)) for side in sides)
            if not is_pair or not _is_gap(before, after):
                continue
            gutter = after.x0 - SAME_START / 2
            crossing = (n for n in range(start, len(rows)) if _crosses(rows[n], gutter))
            end = next(crossing, len(rows))
            left = [n for n in range(start, end) if rows[n][0].x1 <= gutter]
            right = [n for n in range(start, end) if rows[n][-1].x0 >= gutter]
            is_filled = min(_filled(rows[start:end], gutter)) >= MIN_FILLED
            if min(len(left), len(right)) > 1 and is_filled:
                return start, end, gutter
    return None


def _text(row: Row) -> str:
    return " ".join(word.text for word in row)


def _is_gap(before: Word, after: Word) -> bool:
    return after.x0 - before.x1 >= MIN_GUTTER


def _crosses(row: Row, gutter: float) -> bool:
    if any(word.x0 < gutter < word.x1 for word in row):
        return True
    left = [word.x1 for word in row if word.x1 <= gutter]
    right = [word.x0 for word in row if word.x0 >= gutter]
    return bool(left and right) and min(right) - max(left) < MIN_GUTTER


def _is_two_columns(rows: list[Row], gutter: float) -> bool:
    """Dates on the right edge aren't a column: they are short and start at different places."""
    left = [side for row in rows if (side := [w for w in row if w.x1 <= gutter])]
    right = [side for row in rows if (side := [w for w in row if w.x0 >= gutter])]
    if min(len(left), len(right)) < MIN_COLUMN_ROWS:
        return False
    if min(_filled(rows, gutter)) < MIN_FILLED:
        return False
    aligned = sum(abs(side[0].x0 - gutter) <= SAME_START * 2 for side in right)
    return aligned >= len(right) * 0.4 and _words_per_row(left) >= 2 <= _words_per_row(right)


def _filled(rows: list[Row], gutter: float) -> tuple[float, float]:
    """For each side, the part of its rows that has text, from its first text to its last."""
    left = [n for n, row in enumerate(rows) if row[0].x1 <= gutter]
    right = [n for n, row in enumerate(rows) if row[-1].x0 >= gutter]
    return (
        len(left) / (left[-1] - left[0] + 1),
        len(right) / (right[-1] - right[0] + 1),
    )


def _words_per_row(rows: list[Row]) -> float:
    return sum(map(len, rows)) / len(rows)


def _label_size(row: Row) -> int:
    """How many words come before the first wide gap, or 0 if that isn't a short label."""
    for size, (before, after) in enumerate(pairwise(row), start=1):
        if size > MAX_LABEL_WORDS:
            break
        if _is_gap(before, after):
            return size
    return 0


def _lines(rows: list[Row], page: int) -> list[Line]:
    result: list[Line] = []
    previous_bottom: float | None = None
    column_right = max((row[-1].x1 for row in rows), default=0)
    for row in rows:
        label_size = _label_size(row)
        height = median(word.bottom - word.top for word in row)
        top = min(word.top for word in row)
        space = (
            0.0 if previous_bottom is None else max(0.0, (top - previous_bottom) / (height or 1))
        )
        previous_bottom = max(word.bottom for word in row)
        label = _text(row[:label_size])
        if RANGE.fullmatch(label) or ENDS_WITH_DATE.fullmatch(label):
            # Dates in a column of their own. Read them as if they stood at the right edge.
            row = [*row[label_size:], *row[:label_size]]
            label, label_size = "", 0
        lead = row[1] if len(row) > 1 and row[0].text in BULLETS else row[0]
        after = row[label_size] if label_size else None
        result.append(
            Line(
                text=_text(row),
                page=page,
                x0=row[0].x0,
                x1=max(word.x1 for word in row),
                top=top,
                size=median(word.size for word in row),
                bold=lead.bold,
                space_before=space,
                column_right=column_right,
                first_word_width=row[0].x1 - row[0].x0,
                label=label or None,
                after_label_x0=after.x0 if after else None,
                after_label_bold=after.bold if after else False,
            )
        )
    return result
