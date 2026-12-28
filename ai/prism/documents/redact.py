"""Remove what identifies a person, before search and AI. Spec: buildPlan.md section 9, step 4.

Works line by line, so every line keeps its place on the page.
"""

import re
from collections.abc import Sequence
from typing import Literal

from prism.documents.details import find_details, hide_details

type Detail = Literal["NAME", "EMAIL", "PHONE", "LINK", "COLLEGE"]

_KINDS: dict[str, Detail] = {"email": "EMAIL", "phone": "PHONE", "link": "LINK", "name": "NAME"}
MIN_NAME_PART = 3  # shorter parts, such as initials, would remove ordinary words

_EMAIL = re.compile(r"[\w.+\-]+\s?@\s?[\w\-]+(?:\.[\w\-]+)+")
_LINK = re.compile(
    r"(?:\b[a-z][a-z0-9+.\-]{0,20}://|www\.)\S+"
    r"|\b(?:[\w\-]+\.)*(?:github|gitlab|linkedin|leetcode|hackerrank|codeforces|codechef|kaggle"
    r"|behance|dribbble|medium|twitter|x|instagram|netlify|vercel|herokuapp)\.(?:com|io|app|in)"
    r"(?:/[^\s|,;)]*)?"
    r"|\b[\w\-]+(?:\.[\w\-]+)*\.(?:com|in|org|io|dev|me|app|net|edu|tech|xyz)/[^\s|,;)]+",
    re.I,
)
# 8 to 15 digits with the usual separators, but not a year range or a decimal number.
_PHONE = re.compile(r"(?<![\w.])\+?\(?\d(?:[\s().\-]{0,2}\d){9,14}(?![\w.]\d)")
_COLLEGE = re.compile(
    r"\b(?:(?:[A-Z][\w.&'\-]*|of|and|for)\s+){0,6}"
    r"(?:University|College|Institute|Vidyapeeth|Vidyalaya|Polytechnic)"
    r"(?:\s+(?:of|for|and|&)(?:\s+[A-Z][\w&\-]*)+)*(?:,?\s+[A-Z][a-z]+)?"
    r"|\b(?:IIT|NIT|IIIT|BITS|VIT|IISc|DTU|NSUT)(?:[\s\-]+[A-Z][a-z]+)?\b"
)
# These say nothing about ability, so the whole line goes.
_PRIVATE_LINE = re.compile(
    r"^\W*(?:date of birth|dob|gender|sex|marital status|nationality|religion|caste|category"
    r"|father'?s? name|mother'?s? name|permanent address|address|blood group|age)\s*[:\-]",
    re.I,
)
_PIN_CODE = re.compile(r"\b\d{6}\b|\b\d{3}\s\d{3}\b")


def redact(text: str, name: str, colleges: Sequence[str] = ()) -> str:
    """`name` is the account name. `colleges` are other ways to write the student's college."""
    if _PRIVATE_LINE.search(text):
        return "[PRIVATE]"
    text = _LINK.sub("[LINK]", _EMAIL.sub("[EMAIL]", text))
    text = hide_details(_PHONE.sub("[PHONE]", text))
    for college in sorted(colleges, key=len, reverse=True):
        text = re.sub(rf"\b{re.escape(college)}\b", "[COLLEGE]", text, flags=re.I)
    text = _COLLEGE.sub("[COLLEGE]", text)
    pattern = name_pattern(name)
    return (
        re.sub(r"\[NAME\](?:\s+\[NAME\])+", "[NAME]", pattern.sub("[NAME]", text))
        if pattern
        else text
    )


def is_address(line: str) -> bool:
    """For the lines above the first heading, where a postal address is written."""
    return bool(_PIN_CODE.search(line))


def details_left(text: str, name: str) -> frozenset[Detail]:
    """What a check can still find. Anything here stops the text from being sent out."""
    pattern = name_pattern(name)
    checks: dict[Detail, bool] = {
        "NAME": bool(pattern and pattern.search(text)),
        "EMAIL": "@" in text and bool(_EMAIL.search(text)),
        "PHONE": bool(_PHONE.search(text)),
        "LINK": bool(_LINK.search(text)),
        "COLLEGE": bool(_COLLEGE.search(text)),
    }
    ours = {detail for detail, found in checks.items() if found}
    # The gateway's own check, so a resume that passes here is never refused there.
    return frozenset(ours | {_KINDS[kind] for kind in find_details(text, [name])})


def name_pattern(name: str) -> re.Pattern[str] | None:
    """Each part as a name is written, "Dev" or "DEV", so "dev server" stays."""
    parts = [re.escape(part) for part in name.split() if len(part) >= MIN_NAME_PART]
    if not parts:
        return None
    written = "|".join(f"{part.title()}|{part.upper()}" for part in parts)
    return re.compile(rf"\b(?:{written})\b")
