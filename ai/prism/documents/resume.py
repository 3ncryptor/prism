"""From a PDF's pages to proof items, with no database or network. Spec: buildPlan.md section 9."""

import re
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from prism.documents.dates import months_worked
from prism.documents.hidden_text import remove_hidden_text
from prism.documents.lines import to_lines
from prism.documents.redact import Detail, details_left, is_address, redact
from prism.documents.sections import Entry, split_resume
from prism.documents.signals import has_outcome, skill_uses
from prism.documents.skills import SkillList
from prism.models.document import Page
from prism.models.proof import ProofItem

PIPELINE_VERSION = 2
_MARKERS = re.compile(r"\[(?:NAME|EMAIL|PHONE|LINK|ADDRESS|PRIVATE)\]")
MIN_CHARACTERS = 200  # less than this and the PDF is most likely a picture of a page
LOW_CONFIDENCE = 0.6


@dataclass(frozen=True)
class Owner:
    student_id: str
    resume_id: str
    resume_version_id: str
    name: str


@dataclass(frozen=True)
class ResumeReading:
    text: str  # redacted, in reading order, one entry after another
    items: tuple[ProofItem, ...]
    layout_confidence: float
    hidden_text: str
    has_hidden_text: bool
    details_left: frozenset[Detail]  # must be empty before any text leaves the service


class NoTextError(Exception):
    """The PDF is a scan. The student is asked to export a PDF with real text (D47)."""


def read_resume(
    pages: Sequence[Page],
    owner: Owner,
    skills: SkillList,
    today: date,
    colleges: Sequence[str] = (),
) -> ResumeReading:
    document = remove_hidden_text(pages)
    lines = to_lines(document.pages)
    if sum(len(line.text) for line in lines) < MIN_CHARACTERS:
        raise NoTextError
    parts = split_resume(lines)
    about = tuple(line for line in parts.header[1:] if not is_address(line))
    entries = [*([Entry("OTHER", "About", about)] if about else []), *parts.entries]

    items: list[ProofItem] = []
    seen: Counter[str] = Counter()
    for entry in entries:
        text = redact_lines(entry.lines, owner.name, colleges)
        if not text:
            continue
        seen[entry.type] += 1
        key = f"{entry.type.lower()}-{seen[entry.type]}"
        items.append(_proof_item(entry, text, key, owner, skills, today, colleges))
    full_text = "\n\n".join(item.text for item in items)
    return ResumeReading(
        text=full_text,
        items=tuple(items),
        layout_confidence=parts.confidence,
        hidden_text=document.hidden_text,
        has_hidden_text=document.is_suspicious,
        details_left=details_left(full_text, owner.name),
    )


def redact_lines(lines: Sequence[str], name: str, colleges: Sequence[str]) -> str:
    cleaned = (redact(line, name, colleges) for line in lines)
    return "\n".join(line for line in cleaned if _MARKERS.sub("", line).strip(" |,•-"))


def _proof_item(
    entry: Entry,
    text: str,
    key: str,
    owner: Owner,
    skills: SkillList,
    today: date,
    colleges: Sequence[str],
) -> ProofItem:
    kind = "OTHER" if entry.type == "EDUCATION" else entry.type
    return ProofItem(
        id=f"{owner.resume_version_id}:{key}",
        item_key=key,
        student_id=owner.student_id,
        resume_id=owner.resume_id,
        resume_version_id=owner.resume_version_id,
        type=kind,
        title=redact(entry.title, owner.name, colleges),
        text=text,
        skills=skill_uses(text, kind, skills),
        months=months_worked(text, today) if kind == "JOB" else None,
        has_outcome=has_outcome(text) and kind != "SKILL_LIST" and entry.type != "EDUCATION",
    )
