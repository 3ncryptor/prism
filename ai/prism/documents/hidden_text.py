"""Take out what a person looking at the page can't see. Spec: buildPlan.md section 9, step 3."""

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass

from prism.models.document import Page

# A few stray words can come from a badly made template, so they are removed without a flag.
WORDS_TO_FLAG = 5
LETTERS_TO_FLAG = 30  # hidden text without spaces reads as one word
CHARACTERS_TO_FLAG = 10

# A bullet from a symbol font has no real letter, only a code or a character for private use.
_BULLET_CODE = re.compile(r"\(cid:\d+\)|^[\ue000-\uf8ff]")
_HARMLESS = {"\u00ad", "\ufeff", "\u200b", "\u200c", "\u200d", "\u2060"}


@dataclass(frozen=True)
class CleanDocument:
    pages: tuple[Page, ...]
    hidden_text: str
    is_suspicious: bool


def remove_hidden_text(pages: Sequence[Page]) -> CleanDocument:
    hidden: list[str] = []
    strange = 0
    cleaned: list[Page] = []
    for page in pages:
        words = []
        for word in page.words:
            if word.hidden:
                hidden.append(word.text)
                continue
            text, removed = _without_invisible(word.text)
            strange += removed
            if text:
                words.append(word.model_copy(update={"text": text}))
        cleaned.append(page.model_copy(update={"words": tuple(words)}))
    hidden_text = " ".join(hidden)
    suspicious = (
        len(hidden) >= WORDS_TO_FLAG
        or len(hidden_text) >= LETTERS_TO_FLAG
        or strange >= CHARACTERS_TO_FLAG
    )
    return CleanDocument(tuple(cleaned), hidden_text, suspicious)


def _without_invisible(text: str) -> tuple[str, int]:
    """The text without format and control characters, and how many can't be explained."""
    text = _BULLET_CODE.sub("•", text)
    kept = "".join(c for c in text if unicodedata.category(c) not in {"Cf", "Cc", "Co", "Cn"})
    strange = sum(
        unicodedata.category(c) == "Cf" and c not in _HARMLESS for c in text if c not in kept
    )
    return unicodedata.normalize("NFKC", kept), strange
