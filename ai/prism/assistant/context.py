"""What the model gets to see besides tool results. Spec: buildPlan.md section 14.3.

The checklist, group counts, the last 6 turns, and older questions in one line each. It is JSON in
the user message, because all of it comes from people (section 15.1, rule 1).
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from prism.assistant.describe import GROUPS, describe_item, describe_rule, plain
from prism.assistant.labels import CITED, NOT_A_STUDENT, STUDENT, Proof
from prism.assistant.session import Session
from prism.models.assistant import AssistantTurn

LAST_TURNS = 6
OLDER_TURNS = 10
OLDER_QUESTION = 80  # characters
GONE = "(a student who is not in this run)"

type Fields = dict[str, Any]


@dataclass(frozen=True)
class Context:
    message: Fields
    earlier: tuple[Fields, ...]  # the turns shown to the model, which also count as shown proof


def build_context(session: Session, question: str, turns: Sequence[AssistantTurn]) -> Context:
    run = session.run
    usable = [turn for turn in turns if _still_true(session, turn)]
    recent = tuple(_retell(session, turn) for turn in usable[-LAST_TURNS:])
    older = [_retell(session, turn)["question"] for turn in usable[:-LAST_TURNS]]
    message = {
        "job": plain(session, run.title),
        "rules": [
            {"rule": plain(session, describe_rule(rule)), "excludes": rule.blocking}
            for rule in run.checklist.rules
        ],
        "checklist": [
            {"id": f"r{number}", **describe_item(session, item)}
            for number, item in enumerate(run.checklist.items, start=1)
        ],
        "students_in_each_group": {
            name: run.groups[group] for group, name in GROUPS.items() if group in run.groups
        },
        **({"older_questions": [_short(q) for q in older[-OLDER_TURNS:]]} if older else {}),
        **({"last_turns": list(recent)} if recent else {}),
        "question": question,
    }
    return Context(message, recent)


def _short(question: str) -> str:
    return question if len(question) <= OLDER_QUESTION else f"{question[: OLDER_QUESTION - 3]}..."


def _still_true(session: Session, turn: AssistantTurn) -> bool:
    """A new run changes the results, and a deleted or withdrawn resume takes its quotes along."""
    return turn.run_id == session.run.run_id and all(
        _is_shown(session, ref.student_id, ref.resume_id, ref.proof_item_id) for ref in turn.proof
    )


def _is_shown(session: Session, student_id: str, resume_id: str, entry_id: str) -> bool:
    record = session.run.students().get(student_id)
    versions = [
        r.resume.version_id
        for r in (record.resumes if record else ())
        if r.resume.resume_id == resume_id
    ]
    entries = session.run.entries(versions) if versions else {}
    return any(e.id == entry_id and e.is_published for own in entries.values() for e in own)


def _retell(session: Session, turn: AssistantTurn) -> Fields:
    """With the short names of this question. The same student may have been S2 before."""
    in_run = session.run.students()
    named = {
        ref.label: session.labels.for_student(ref.student_id)
        for ref in turn.students
        if ref.student_id in in_run
    }
    students = {NOT_A_STUDENT: NOT_A_STUDENT, **named}
    proof = {
        ref.label: session.labels.for_proof(Proof(ref.proof_item_id, ref.student_id, ref.resume_id))
        for ref in turn.proof
    }

    def rename(text: str) -> str:
        text = CITED.sub(lambda m: f"[{proof[m[1]]}]" if m[1] in proof else "", text)
        return STUDENT.sub(lambda m: students.get(m[0], GONE), text)

    return {"question": rename(turn.question), "answer": rename(turn.answer)}
