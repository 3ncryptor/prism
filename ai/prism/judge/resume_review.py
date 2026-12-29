"""Tells a student what to fix in their resume. Spec: buildPlan.md section 13.4, D115.

The AI points at lines and says what is weak in them. Code keeps a point only if its quote is in
the resume and its example adds no number, so a student is never told to claim something that
nobody knows to be true. Skills that are listed but not shown need no AI: the web app counts them.
"""

import asyncio
import re
from collections.abc import Mapping
from typing import Annotated, Literal

from pydantic import Field

from prism.gateway.calls import Links
from prism.gateway.prompt_files import Prompt
from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead, check_can_send
from prism.models.base import Record
from prism.models.proof import ProofItem

MAX_POINTS, MAX_PER_ENTRY, MAX_STRENGTHS = 6, 2, 2
MIN_QUOTE_WORDS = 2
MIN_EXAMPLE_WORDS = 4
MAX_WORDS = 60  # in one field. Longer means the model lost the plot

NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
BLANK = re.compile(r"\[[^\]]*\]")
# What we never say to a student, whatever the model thinks.
FORBIDDEN = re.compile(
    r"\b(chances?|probability|likelihood) of|\b(rank(ed|ing)?|score[ds]?|rating)\b"
    r"|\bother (students|candidates)\b|\b(caste|religion|gender)\b",
    re.IGNORECASE,
)

type Kind = Literal["UNCLEAR_WORK", "OWN_PART", "NO_RESULT", "EMPTY_WORDS", "LANGUAGE"]


class Point(Record):
    kind: Kind
    entry: str
    quote: str
    problem: str
    fix: str
    example: str  # "" when there is nothing to rewrite


class Strength(Record):
    entry: str
    quote: str
    why: str


class Review(Record):
    message_to_reader: bool = False  # first, so that the model decides it before the advice
    points: Annotated[tuple[Point, ...], Field(max_length=20)] = ()
    strengths: Annotated[tuple[Strength, ...], Field(max_length=10)] = ()


def review_resume(gateway: Gateway, resume: ResumeToRead, role: str, prompt: Prompt) -> Review:
    """One request. Raises one of gateway/errors.py. An empty resume costs nothing."""
    check_can_send(resume)
    if not resume.entries:
        return Review()
    review = asyncio.run(ask_for_review(gateway, resume, role, prompt))
    if review.message_to_reader:
        return Review(message_to_reader=True)
    return checked(review, _with_ids(resume))


async def ask_for_review(
    gateway: Gateway, resume: ResumeToRead, role: str, prompt: Prompt
) -> Review:
    """The model's own words, before the checks. Not for a student to see."""
    entries = _with_ids(resume).items()
    done = await gateway.aextract(
        prompt,
        {
            "role": role,
            "entries": [{"id": k, "type": e.type, "text": e.text} for k, e in entries],
        },
        Review,
        names=[resume.student_name],
        links=Links(resume_id=resume.id),
    )
    return done.value


def _with_ids(resume: ResumeToRead) -> dict[str, ProofItem]:
    return {f"e{n}": entry for n, entry in enumerate(resume.entries, start=1)}


def checked(review: Review, entries: Mapping[str, ProofItem]) -> Review:
    """Only what the resume's own words support, with our entry IDs."""
    points: tuple[Point, ...] = ()
    for point in review.points:
        entry = entries.get(point.entry)
        if entry is None or not _is_usable(point, entry.text):
            continue
        same_line = any(p.entry == entry.id and _overlap(p.quote, point.quote) for p in points)
        in_entry = sum(p.entry == entry.id for p in points)
        if same_line or in_entry >= MAX_PER_ENTRY or len(points) >= MAX_POINTS:
            continue
        example = point.example if invents_nothing(point.example, entry.text) else ""
        points = (*points, point.model_copy(update={"entry": entry.id, "example": example}))
    strengths = tuple(
        strength.model_copy(update={"entry": entries[strength.entry].id})
        for strength in review.strengths
        if strength.entry in entries
        and is_quote(strength.quote, entries[strength.entry].text)
        and _is_allowed(strength.why)
    )
    return Review(points=points, strengths=strengths[:MAX_STRENGTHS])


def invents_nothing(example: str, text: str) -> bool:
    """Numbers are what a made-up result looks like. Blanks in brackets are for the student."""
    known = set(NUMBER.findall(text))
    if len(example.split()) < MIN_EXAMPLE_WORDS:
        return False  # not a sentence, such as a stray quote mark
    return _is_allowed(example) and set(NUMBER.findall(BLANK.sub("", example))) <= known


def _is_usable(point: Point, text: str) -> bool:
    said = (point.problem, point.fix)
    return is_quote(point.quote, text) and all(part.strip() and _is_allowed(part) for part in said)


def _is_allowed(text: str) -> bool:
    return len(text.split()) <= MAX_WORDS and not FORBIDDEN.search(text)


def is_quote(quote: str, text: str) -> bool:
    plain = _plain(quote)
    return len(plain.split()) >= MIN_QUOTE_WORDS and plain in _plain(text)


def _overlap(one: str, other: str) -> bool:
    return _plain(one) in _plain(other) or _plain(other) in _plain(one)


def _plain(text: str) -> str:
    return " ".join(text.lower().split())
