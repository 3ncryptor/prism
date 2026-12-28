"""Find a quote in its source. Spec: buildPlan.md sections 9 and 15.1."""

import unicodedata

_SAME = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
                       "\u2013": "-", "\u2014": "-", "\u2212": "-"})  # fmt: skip


def find_quote(quote: str, source: str) -> str | None:
    """The words as the source writes them, or None. Case, spacing and quote marks may differ."""
    wanted = " ".join(_plain(quote).split())
    if not wanted:
        return None
    letters: list[str] = []
    places: list[int] = []
    for place, character in enumerate(source):
        for plain in _plain(character):
            is_space = plain.isspace()
            if is_space and (not letters or letters[-1] == " "):
                continue
            letters.append(" " if is_space else plain)
            places.append(place)
    start = "".join(letters).find(wanted)
    if start < 0:
        return None
    return source[places[start] : places[start + len(wanted) - 1] + 1]


def _plain(text: str) -> str:
    return unicodedata.normalize("NFKC", text).translate(_SAME).casefold()
