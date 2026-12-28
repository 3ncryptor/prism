"""Words with their place, size and whether anyone can see them. Runs only in the child process."""

import io
import re
from typing import Any

import numpy as np
import pdfplumber
import pypdfium2
from numpy.typing import NDArray
from pdfminer.pdfdocument import PDFPasswordIncorrect
from pdfplumber.utils.exceptions import PdfminerException

from prism.documents.drawn_bullets import with_drawn_bullets
from prism.models.document import Edge, Page, Word

SMALLEST_READABLE_SIZE = 4.0  # points; the smallest text in real resumes is about 7
VISIBLE_CONTRAST = 24  # of 255; pale grey (#ddd) on white passes, near-white (#f5f5f5) doesn't
RENDER_SCALE = 1.5  # 108 dots per inch, enough to see a 4-point letter

TOUCHING = 0.08  # of the letter size, between two pieces of one word; a real space is over 0.2
LINE_TOLERANCE = 3.0

MAX_EDGES = 5_000  # a form has a few hundred; a drawing with more is not a form

# Font names: "Arial-BoldMT", "Inter-SemiBold", and LaTeX's "CMBX10".
_BOLD_FONT = re.compile(r"bold|black|heavy|demi|cmbx|sfbx", re.I)

type Pixels = NDArray[np.uint8]


class PdfProblemError(Exception):
    pass


def read_pages(
    pdf: bytes, max_pages: int, max_characters: int, *, with_edges: bool = False
) -> tuple[Page, ...]:
    try:
        document = pdfplumber.open(io.BytesIO(pdf))
    except PdfminerException as error:
        locked = any(isinstance(cause, PDFPasswordIncorrect) for cause in error.args)
        raise PdfProblemError("LOCKED" if locked else "BROKEN") from error
    with document, pypdfium2.PdfDocument(pdf) as pictures:
        if len(document.pages) > max_pages:
            raise PdfProblemError("TOO_MANY_PAGES")
        pages = []
        characters = 0
        for page, picture in zip(document.pages, pictures, strict=True):
            characters += len(page.chars)
            if characters > max_characters:
                raise PdfProblemError("TOO_LONG")
            result = _read_page(page, _render(picture))
            # A form is read by its boxes, a resume by its lists.
            more = (
                {"edges": _read_edges(page)}
                if with_edges
                else {"words": with_drawn_bullets(page, result.words)}
            )
            pages.append(result.model_copy(update=more))
        return tuple(pages)


def _read_page(page: Any, pixels: Pixels) -> Page:  # noqa: ANN401 - pdfplumber has no types
    words = page.extract_words(
        keep_blank_chars=False,
        use_text_flow=False,
        extra_attrs=["size", "fontname", "non_stroking_color"],
    )
    return Page(
        width=page.width,
        height=page.height,
        words=tuple(_word(word, pixels) for word in _join_pieces(words)),
        links=tuple(link["uri"] for link in page.hyperlinks if link.get("uri")),
    )


def _read_edges(page: Any) -> tuple[Edge, ...]:  # noqa: ANN401 - pdfplumber has no types
    straight = [edge for edge in page.edges if edge["orientation"] in ("h", "v")]
    if len(straight) > MAX_EDGES:
        return ()
    return tuple(
        Edge(x0=edge["x0"], x1=edge["x1"], top=edge["top"], bottom=edge["bottom"])
        for edge in straight
    )


def _join_pieces(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Small capitals change size inside a word, which splits "SUMMARY" into "S" and "UMMARY"."""
    joined: list[dict[str, Any]] = []
    for word in words:
        last = joined[-1] if joined else None
        if (
            last
            and abs(word["bottom"] - last["bottom"]) < LINE_TOLERANCE
            and abs(word["x0"] - last["x1"]) < TOUCHING * last["size"]
        ):
            top = min(last["top"], word["top"])
            joined[-1] = last | {"text": last["text"] + word["text"], "x1": word["x1"], "top": top}
        else:
            joined.append(word)
    return joined


def _word(raw: dict[str, Any], pixels: Pixels) -> Word:
    return Word(
        text=raw["text"],
        x0=raw["x0"],
        x1=raw["x1"],
        top=raw["top"],
        bottom=raw["bottom"],
        size=raw["size"],
        bold=bool(_BOLD_FONT.search(raw["fontname"])),
        hidden=raw["size"] < SMALLEST_READABLE_SIZE or not _is_visible(raw, pixels),
    )


def _render(page: pypdfium2.PdfPage) -> Pixels:
    return page.render(scale=RENDER_SCALE).to_numpy()[..., :3]


def _is_visible(word: dict[str, Any], pixels: Pixels) -> bool:
    """Look at the drawn page. White, covered, see-through and off-page words all leave no ink."""
    top, bottom, left, right = (
        max(0, round(word[side] * RENDER_SCALE)) for side in ("top", "bottom", "x0", "x1")
    )
    area = pixels[top : max(bottom, top + 1), left : max(right, left + 1)]
    if area.size == 0:
        return False
    shades = area.reshape(-1, 3).astype(int)
    if int(np.ptp(shades, axis=0).max()) < VISIBLE_CONTRAST:
        return False
    # The ink could belong to other text printed over this word, so check the word's own colour.
    # Pixels are blue, green, red.
    own = _colour(word["non_stroking_color"])
    background = np.median(shades, axis=0)[::-1]
    return own is None or bool(np.abs(own - background).max() >= VISIBLE_CONTRAST)


def _colour(value: object) -> NDArray[np.float64] | None:
    """Red, green and blue from 0 to 255, or None for a colour we can't work out."""
    if not isinstance(value, tuple) or not all(isinstance(part, int | float) for part in value):
        return None
    parts = np.array(value, dtype=np.float64)
    if len(parts) == 1:
        return np.repeat(parts, 3) * 255
    if len(parts) == 3:
        return parts * 255
    if len(parts) == 4:
        return 255 * (1 - parts[:3]) * (1 - parts[3])
    return None
