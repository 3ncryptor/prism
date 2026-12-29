"""How results are worded for the model: named fields, short quotes, no names.

Spec: buildPlan.md section 14.1. Unclear results caused wrong citations when the prompt was tested.
"""

import re
from collections.abc import Collection, Mapping
from typing import Any

from prism.assistant.labels import Proof
from prism.assistant.session import Session
from prism.documents.details import hide_details
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ChecklistItem, Rule
from prism.models.proof import ProofItem
from prism.models.run import Group, ItemMark
from prism.models.run_record import Note, ResumeResult, StudentRecord
from prism.retrieval.bm25 import words

MAX_QUOTE = 240
ORDER_HIDDEN = "[text hidden: this entry contains a message aimed at the reader]"
DETAILS_HIDDEN = "[text hidden: it may hold personal details]"
WITHDRAWN = "[text hidden: the student no longer uses this resume]"
DELETED = "[text gone: the student deleted this resume]"
_LEAD = 60  # characters shown before the word that was looked for

GROUPS: Mapping[Group, str] = {
    "STRONG": "Strong",
    "GOOD": "Good",
    "PARTIAL": "Partial",
    "FEW": "Few matches",
    "NEEDS_LOOK": "Needs a look",
    "NOT_ELIGIBLE": "Not eligible",
}
_LEVELS = {
    "a": "used with a result",
    "b": "used",
    "c": "used something related",
    "d": "only listed",
    "e": "not shown",
}
# Only what explains a result. "Many tools, little detail" is left out: honest students write that
# way too, and the model could turn it into an accusation.
_NOTES: Mapping[Note, str] = {
    "MESSAGE_TO_READER": "this resume contains a message aimed at the reader",
    "HIDDEN_TEXT": "the file has text that a person can't see, so an officer should look at it",
    "DETAILS_LEFT": "personal details could not be removed, so AI has not read this resume",
    "READING_FAILED": "AI could not read this resume",
    "DELETED": "this resume was deleted, or its saved copy is damaged",
}

type Fields = dict[str, Any]


def level(mark: ItemMark) -> str:
    if mark.chances is None:
        return "not checked"
    chances = mark.chances.model_dump()
    return _LEVELS[max(chances, key=chances.__getitem__)]


def plain(session: Session, text: str) -> str:
    """Text of a job. A link or a name in it would make the gateway refuse the whole question."""
    return session.people.without_names(hide_details(" ".join(text.split())))


def describe_item(session: Session, item: ChecklistItem) -> Fields:
    return {
        "requirement": plain(session, item.text),
        "kind": "must" if item.kind == "MUST" else "nice",
        "core": item.core,
    }


def describe_mark(
    session: Session,
    record: StudentRecord,
    item: ChecklistItem,
    entries: Mapping[str, ProofItem],
) -> Fields:
    mark = next((m for m in record.marks if m.item_id == item.id), None)
    if mark is None:
        return {"mark": None, "level": "not checked", "proof": None}
    return {
        "mark": round(mark.mark, 2) if mark.is_checked else None,
        "level": level(mark),
        "proof": _proof_of(session, record, item, mark, entries),
    }


def _proof_of(
    session: Session,
    record: StudentRecord,
    item: ChecklistItem,
    mark: ItemMark,
    entries: Mapping[str, ProofItem],
) -> Fields | None:
    chosen = chosen_resume(record)
    if mark.proof_item_id is None or chosen is None:
        return None
    entry = entries.get(mark.proof_item_id)
    if entry is None:
        return {"id": None, "text": DELETED}
    return describe_entry(
        session, record, chosen, entry, words(" ".join((*item.skills, item.text)))
    )


def describe_entry(
    session: Session,
    record: StudentRecord,
    resume: ResumeResult,
    entry: ProofItem,
    asked: Collection[str],
) -> Fields:
    proof = Proof(entry.id, record.student_id, resume.resume.resume_id)
    return {
        "id": session.labels.for_proof(proof),
        "kind": entry.type.replace("_", " ").lower(),
        "text": _safe_text(session, record, resume, entry, asked),
    }


def _safe_text(
    session: Session,
    record: StudentRecord,
    resume: ResumeResult,
    entry: ProofItem,
    asked: Collection[str],
) -> str:
    # The AI says that a resume holds an order, not in which entry, so all of them are hidden.
    if "MESSAGE_TO_READER" in resume.notes:
        return ORDER_HIDDEN
    if not entry.is_published:
        return WITHDRAWN
    is_private = session.people.has_details(entry.text, record.student_id)
    if not resume.resume.can_send_to_ai or is_private:
        return DETAILS_HIDDEN
    # Names first, or the cut could split one so that it isn't recognised.
    return quote(session.people.without_names(entry.text), asked)


def quote(text: str, asked: Collection[str]) -> str:
    """At most 240 characters, from just before the first word that was asked for."""
    text = " ".join(text.split())
    if len(text) <= MAX_QUOTE:
        return text
    places = [m.start() for m in re.finditer(r"\S+", text) if set(words(m.group())) & set(asked)]
    start = max(0, min([*places[:1], len(text)]) - _LEAD) if places else 0
    start = text.rfind(" ", 0, start) + 1 if start else 0
    before = "..." if start else ""
    room = MAX_QUOTE - len(before)
    if len(text) - start <= room:
        return before + text[start:]
    cut = text[start : start + room - 3]
    return f"{before}{cut.rsplit(' ', 1)[0]}..."


def chosen_resume(record: StudentRecord) -> ResumeResult | None:
    return next((r for r in record.resumes if r.resume.resume_id == record.resume_id), None)


def chosen_entries(session: Session, *records: StudentRecord) -> dict[str, ProofItem]:
    """The entries of the resume each result is based on, by ID."""
    versions = [record.version_id for record in records if record.version_id]
    found = session.run.entries(versions) if versions else {}
    return {entry.id: entry for entries in found.values() for entry in entries}


def describe_student(session: Session, record: StudentRecord) -> Fields:
    """The place without AI follows fit, so both numbers are given."""
    return {
        "student": session.labels.for_student(record.student_id),
        "group": GROUPS[record.group],
        **({"group_by_marks_alone": GROUPS[record.otherwise]} if record.otherwise else {}),
        "position": record.position,
        "score": None if record.score is None else round(record.score, 1),
    }


def describe_notes(record: StudentRecord) -> list[str]:
    return [_NOTES[note] for note in record.notes if note in _NOTES]


def describe_rule(rule: Rule) -> str:
    match rule:
        case BatchRule():
            return f"graduation year {' or '.join(map(str, rule.any_of))}"
        case CgpaRule():
            return f"CGPA of at least {rule.value:g}"
        case BranchRule():
            return f"branch {' or '.join(rule.any_of)}"
        case _:
            return f"at least {rule.value} months of experience"
