"""Pages written as rows of text, to test how a layout is read without making a PDF."""

from collections.abc import Sequence

from prism.models.document import Page, Word

LETTER = 0.5  # of the size, about as wide as a letter in Arial
WIDTH, HEIGHT = 595.0, 842.0


def at(x: float, top: float, text: str, *, size: float = 10, bold: bool = False) -> list[Word]:
    """One piece of text, starting at `x`, with its words side by side."""
    words = []
    for part in text.split():
        end = x + len(part) * size * LETTER
        words.append(
            Word(text=part, x0=x, x1=end, top=top, bottom=top + size, size=size, bold=bold)
        )
        x = end + size * 0.3
    return words


def dated(x: float, top: float, title: str, dates: str, *, bold: bool = True) -> list[Word]:
    """A title on the left and its dates against the right edge."""
    right = at(0, top, dates)
    shift = 550 - right[-1].x1
    moved = [w.model_copy(update={"x0": w.x0 + shift, "x1": w.x1 + shift}) for w in right]
    return at(x, top, title, bold=bold) + moved


def page(*pieces: Sequence[Word]) -> Page:
    return Page(width=WIDTH, height=HEIGHT, words=tuple(w for piece in pieces for w in piece))
