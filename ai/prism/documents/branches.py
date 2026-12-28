"""One short name for each branch of study, however it is written."""

import re

BRANCHES: dict[str, tuple[str, ...]] = {
    "CSE": ("computer science and engineering", "computer science engineering", "computer science",
            "computer engineering", "cse", "cs"),
    "IT": ("information technology", "it"),
    "ECE": ("electronics and communication engineering", "electronics and communication", "ece"),
    "EEE": ("electrical and electronics engineering", "electrical and electronics", "eee"),
    "EE": ("electrical engineering", "electrical", "ee"),
    "ME": ("mechanical engineering", "mechanical", "mech", "me"),
    "CE": ("civil engineering", "civil", "ce"),
    "CHE": ("chemical engineering", "chemical", "che"),
}  # fmt: skip
_NAMES = {name: short for short, names in BRANCHES.items() for name in names}
_PATTERN = re.compile(
    rf"(?<![\w-])(?:{'|'.join(sorted(_NAMES, key=len, reverse=True))})(?![\w-])", re.I
)


def standard_branch(written: str) -> str | None:
    """ "Computer Science & Engineering" becomes "CSE". None when the branch isn't known."""
    return _NAMES.get(" ".join(written.casefold().replace("&", " and ").split()))


def take_branches(text: str) -> tuple[tuple[str, ...], str]:
    """The branches named in the text, and the text without them."""
    text = " ".join(text.replace("&", " and ").split())
    found = [_NAMES[match.group().casefold()] for match in _PATTERN.finditer(text)
             if not _is_ordinary_word(match.group())]  # fmt: skip
    rest = _PATTERN.sub(lambda m: m.group() if _is_ordinary_word(m.group()) else " ", text)
    return tuple(dict.fromkeys(found)), rest


def is_between_branches(text: str, start: int, end: int) -> bool:
    """Whether text[start:end], such as "or", joins two branches."""
    before = [match.end() for match in _PATTERN.finditer(text[:start])]
    after = _PATTERN.match(text[end:].lstrip())
    return bool(before and after) and not text[before[-1] : start].strip(" ,/")


def _is_ordinary_word(written: str) -> bool:
    """ "it" and "me" in small letters are pronouns, not branches."""
    return written in {"it", "me", "It", "Me"}
