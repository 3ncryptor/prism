"""Bullets that are drawn as small shapes, not written as characters. Spec: section 9, step 2.

Chrome prints the bullets of a list this way. Without them, nothing shows where a point starts.
"""

from collections import defaultdict
from collections.abc import Sequence
from typing import Any

from prism.models.document import Word

BULLET = "•"
MAX_SHAPES = 3_000  # a resume has a few hundred; more is a drawing
SMALLEST, LARGEST = 0.12, 0.6  # of the letter size
MAX_STRETCH = 1.6  # a bullet is about as wide as it is high
MAX_DISTANCE = 2.5  # letter sizes between the bullet and its text
SEPARATOR_DISTANCE = 1.5  # a dot this close after a word separates two words


def with_drawn_bullets(page: Any, words: Sequence[Word]) -> tuple[Word, ...]:  # noqa: ANN401 - pdfplumber has no types
    """The words, with a "•" before each one that has a bullet drawn to its left."""
    shapes = [*page.curves, *page.rects]
    if not shapes or len(shapes) > MAX_SHAPES:
        return tuple(words)
    by_height: dict[int, list[Word]] = defaultdict(list)
    for word in words:
        for height in range(int(word.top), int(word.bottom) + 1):
            by_height[height].append(word)
    bullets: dict[int, Word] = {}
    for shape in shapes:
        beside = by_height.get(int((shape["top"] + shape["bottom"]) / 2), [])
        word = _text_after(shape, beside)
        if word:
            place = {"text": BULLET, "x0": shape["x0"], "x1": shape["x1"]}
            bullets[id(word)] = word.model_copy(update=place)
    result: list[Word] = []
    for word in words:
        if id(word) in bullets:
            result.append(bullets[id(word)])
        result.append(word)
    return tuple(result)


def _text_after(shape: dict[str, Any], beside: list[Word]) -> Word | None:
    after = [word for word in beside if word.x0 >= shape["x1"]]
    if not after or not (shape.get("fill") or shape.get("stroke")):
        return None
    word = min(after, key=lambda w: w.x0)
    size = word.size
    width, height = shape["x1"] - shape["x0"], shape["bottom"] - shape["top"]
    is_small = SMALLEST * size <= min(width, height) and max(width, height) <= LARGEST * size
    if not is_small or max(width, height) > MAX_STRETCH * min(width, height):
        return None
    if word.x0 - shape["x1"] > MAX_DISTANCE * size:
        return None
    # A dot between two words is a separator, not a bullet.
    before = [other.x1 for other in beside if other.x0 < shape["x0"]]
    return None if before and shape["x0"] - max(before) < SEPARATOR_DISTANCE * size else word
