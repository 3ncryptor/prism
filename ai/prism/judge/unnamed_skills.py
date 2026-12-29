"""Finds the skills that a resume's work shows without naming them. Spec: section 13.1, D112.

The AI reads a resume once, after its upload, for every job there will be. Code has found the
skills that are written by name. What the AI adds counts only with an exact quote from the
student's own work, and only from our skill list, so it can't invent a skill or an entry.
"""

from collections.abc import Mapping, Sequence
from typing import Annotated

from pydantic import Field

from prism.documents.skills import SkillList
from prism.gateway.calls import Links
from prism.gateway.prompt_files import Prompt, load_prompt
from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead, check_can_send
from prism.models.base import Record
from prism.models.proof import ProofItem, SkillUse

PROMPT = "resume_skills.v1"
SKILLS_SLOT = "{skills}"
MIN_QUOTE_WORDS = 2
MAX_FOUND = 40


class FoundInWork(Record):
    skill: str
    entry: str
    quote: str


class WorkReading(Record):
    found: Annotated[tuple[FoundInWork, ...], Field(max_length=MAX_FOUND)] = ()
    message_to_reader: bool = False


class UnnamedSkills(Record):
    by_entry: dict[str, tuple[SkillUse, ...]]  # by entry ID
    has_message: bool  # it tells its reader how to judge it. Nothing it says is then believed


def find_unnamed_skills(gateway: Gateway, resume: ResumeToRead, skills: SkillList) -> UnnamedSkills:
    """One request. None for a resume without work. Raises one of gateway/errors.py."""
    check_can_send(resume)
    work = {f"e{n}": entry for n, entry in enumerate(_work(resume.entries), start=1)}
    if not work:
        return UnnamedSkills(by_entry={}, has_message=False)
    known = {use.name for entry in work.values() for use in entry.skills if use.use == "USED"}
    reading = gateway.extract(
        prompt_with(skills),
        {
            "entries": [{"id": key, "text": entry.text} for key, entry in work.items()],
            "already_found": sorted(known),
        },
        WorkReading,
        names=[resume.student_name],
        links=Links(resume_id=resume.id),
    ).value
    if reading.message_to_reader:
        return UnnamedSkills(by_entry={}, has_message=True)
    return UnnamedSkills(by_entry=checked(reading, work, skills), has_message=False)


def prompt_with(skills: SkillList) -> Prompt:
    prompt = load_prompt(PROMPT)
    return prompt.filled(SKILLS_SLOT, ", ".join(sorted(skills.by_name)))


def checked(
    reading: WorkReading, work: Mapping[str, ProofItem], skills: SkillList
) -> dict[str, tuple[SkillUse, ...]]:
    """Keeps what is in our list and proven by the entry's own words."""
    kept: dict[str, dict[str, SkillUse]] = {}
    for item in reading.found:
        entry = work.get(item.entry)
        name = skills.standard_name(item.skill)
        if entry is None or name is None or not _is_quote(item.quote, entry.text):
            continue
        # "LEARNING" in the text is what the student said, so the AI can't turn it into used.
        said = {use.name: use.use for use in entry.skills}
        if said.get(name) == "LEARNING":
            continue
        for each in skills.with_implied([name]):
            if said.get(each) in (None, "LISTED"):
                use = SkillUse(name=each, use="USED", quote=item.quote)
                kept = {**kept, entry.id: {**kept.get(entry.id, {}), each: use}}
    return {entry_id: tuple(uses.values()) for entry_id, uses in kept.items()}


def with_unnamed(
    entries: Sequence[ProofItem], found: Mapping[str, Sequence[SkillUse]]
) -> tuple[ProofItem, ...]:
    """The entries with both kinds of skills."""
    return tuple(with_found(entry, found.get(entry.id, ())) for entry in entries)


def with_found(entry: ProofItem, found: Sequence[SkillUse]) -> ProofItem:
    new = {use.name for use in found}
    kept = [use for use in entry.skills if use.name not in new]
    return entry.model_copy(update={"skills": (*kept, *found)}) if found else entry


def _work(entries: Sequence[ProofItem]) -> list[ProofItem]:
    return [entry for entry in entries if entry.is_work]


def _is_quote(quote: str, text: str) -> bool:
    plain = _plain(quote)
    return len(plain.split()) >= MIN_QUOTE_WORDS and plain in _plain(text)


def _plain(text: str) -> str:
    return " ".join(text.lower().split())
