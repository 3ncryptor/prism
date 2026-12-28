"""Cut text into pieces the embedding model can read whole. Spec: buildPlan.md section 11.0.

The model ignores everything after 512 tokens, so a longer text would be compared by its start only.
"""

from collections.abc import Callable, Iterator
from typing import Protocol

MAX_TOKENS = 450

MAX_HEADING = 200  # characters

type CountTokens = Callable[[str], int]


class Entry(Protocol):
    """A resume entry, from the database or straight from a file."""

    @property
    def type(self) -> str: ...
    @property
    def title(self) -> str: ...
    @property
    def text(self) -> str: ...


def cut(text: str, count: CountTokens, limit: int = MAX_TOKENS) -> list[str]:
    """Pieces of whole lines, in order. A line that is too long alone is cut between words."""
    pieces: list[str] = []
    lines: list[str] = []
    size = 0
    for line, tokens in _short_lines(text, count, limit):
        if lines and size + tokens > limit:
            pieces.append("\n".join(lines))
            lines, size = [], 0
        lines.append(line)
        size += tokens
    return [*pieces, "\n".join(lines)] if lines else pieces


def texts_to_embed(item: Entry, count: CountTokens) -> list[str]:
    """The entry in pieces. Each starts with its type and title, so it makes sense alone."""
    kind = item.type.replace("_", " ").capitalize()
    title = item.title[:MAX_HEADING]
    room = MAX_TOKENS - count(f"{kind}: {title}")
    pieces = cut(item.text, count, room)
    return [
        f"{kind}: {piece}" if piece.startswith(title) else f"{kind}: {title}\n{piece}"
        for piece in pieces
    ]


def _short_lines(text: str, count: CountTokens, limit: int) -> Iterator[tuple[str, int]]:
    for line in filter(str.strip, text.split("\n")):
        tokens = count(line)
        words = line.split()
        if tokens <= limit or len(words) == 1:
            yield line, tokens
            continue
        middle = len(words) // 2
        for half in (words[:middle], words[middle:]):
            yield from _short_lines(" ".join(half), count, limit)
