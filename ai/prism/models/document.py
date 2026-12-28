"""A PDF as words with positions, then as lines. Spec: buildPlan.md section 9."""

from prism.models.base import Record


class Word(Record):
    text: str
    x0: float
    x1: float
    top: float
    bottom: float
    size: float
    bold: bool = False
    hidden: bool = False


class Edge(Record):
    """A straight line drawn on the page, such as one side of a table cell."""

    x0: float
    x1: float
    top: float
    bottom: float


class Page(Record):
    width: float
    height: float
    words: tuple[Word, ...]
    links: tuple[str, ...] = ()
    edges: tuple[Edge, ...] = ()  # only when asked for: JD forms need them, resumes don't


class Line(Record):
    text: str
    page: int
    x0: float
    x1: float
    top: float
    size: float
    bold: bool = False
    space_before: float = 0  # empty space above, in line heights
    column_right: float  # where this column's longest line ends
    first_word_width: float
    label: str | None = None  # a few words, then a wide gap: "Projects      Canteen Orders"
    after_label_x0: float | None = None
    after_label_bold: bool = False
