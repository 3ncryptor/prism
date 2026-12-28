"""Wishes about who someone is, not what they can do. Spec: buildPlan.md section 10.0, step 3.

The prompt asks the model to list these apart. This makes sure of it.
"""

import re
from collections.abc import Iterable

_UNFAIR = re.compile(
    r"\b(?:"
    # Age. "Agent" and "coverage" don't match.
    r"age|aged|ages|years? old|young|youth|youthful"
    r"|(?:under|below|above|over) \d\d years?(?! of exp)"
    r"|born (?:in|before|after|between)"
    # Gender, family and looks
    r"|gender|sex|male|males|female|females|man|men|woman|women|boys?|girls?|lady|ladies|gentlem[ae]n"
    r"|marital|married|unmarried|spouse|pregnan\w*|good[- ]looking|attractive|complexion"
    r"|height|physical appearance"
    # Religion and caste
    r"|religion|religious|caste|hindus?|muslims?|christians?|sikhs?|jains?|buddhists?|brahmins?|dalits?"
    r"|vegetarians?"
    # Home region
    r"|domicile|native place|natives? of|hail(?:s|ing)? from|locals only"
    r"|local (?:candidates?|students?)"
    r"|(?:north|south|east|west)[- ]?indians?|mother tongue|home ?town|home state|nationality"
    r"|region of origin|same region|from (?:the|our|this) region"
    # Health
    r"|disabilit(?:y|ies)|disabled|physically fit|medical condition|health condition"
    # A person's name
    r"|(?:sur|first |last |family |full )names?"
    r"|(?:candidates?|people|students?|someone|anyone|persons?) (?:named|called)"
    r"|names? (?:start|begin|end|contain|like)\w*"
    r")\b",
    re.I,
)
# Technical phrases that hold one of the words above.
_FINE = re.compile(r"\bman[- ]in[- ]the[- ]middle|\b(?:row|line|max|min) height", re.I)


def is_unfair(text: str) -> bool:
    return bool(_UNFAIR.search(_FINE.sub(" ", text)))


def unfair_sentences(text: str) -> tuple[str, ...]:
    return tuple(sentence for sentence in split_sentences(text) if is_unfair(sentence))


def split_sentences(text: str) -> Iterable[str]:
    """Lines, then sentences. "e.g. FastAPI" stays together."""
    parts = re.split(r"\n+|(?<!e\.g)(?<!i\.e)(?<=[.;!?])\s+", text)
    return [part.strip() for part in parts if part.strip(" .;•-")]
