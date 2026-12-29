"""Between saved results and the matching engine. No database work. Spec: section 11.6."""

from collections.abc import Mapping, Sequence

import numpy as np

from prism.engine.eligibility import StudentFacts
from prism.engine.groups import Candidate, Order, core_used, positions
from prism.engine.match import Marks, Placed, Resume, Student, StudentResult, rank_students
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run_record import ResumeResult, StudentRecord
from prism.models.settings import Settings

type Entries = Mapping[str, tuple[ProofItem, ...]]  # by resume version

_NO_VECTORS = np.zeros((0, 0), dtype=np.float32)  # fit is known by now


def rank_records(
    checklist: Checklist,
    records: Sequence[StudentRecord],
    entries: Entries,
    settings: Settings,
    order: Order,
    *,
    is_final: bool,
) -> list[StudentRecord]:
    """Fills in the chosen resume, score and group from the saved marks of every resume."""
    placed = [_to_placed(record, entries, is_final) for record in records]
    marks: dict[str, Marks] = {
        result.resume.resume_id: {mark.item_id: mark for mark in result.marks}
        for record in records
        for result in record.resumes
    }
    by_id = {record.student_id: record for record in records}
    ranked = rank_students(checklist, placed, marks, settings, order)
    return [_filled(by_id[result.student_id], result, is_final) for result in ranked]


def place_records(
    checklist: Checklist, records: Sequence[StudentRecord], settings: Settings, order: Order
) -> dict[str, int]:
    """The position of everyone who is in the order, from results that are already ranked."""
    candidates = [
        Candidate(
            id=r.student_id,
            group=r.group,
            score=r.score,
            core_used=core_used(
                checklist.items, {mark.item_id: mark for mark in r.marks}, settings.groups
            ),
            fit=r.fit,
        )
        for r in records
        if r.fit is not None
    ]
    return positions(candidates, order)


def _to_placed(record: StudentRecord, entries: Entries, is_final: bool) -> Placed:
    resumes = tuple(
        Resume(
            id=result.resume.resume_id,
            text="",
            entries=entries.get(result.resume.version_id, ()),
            pieces=_NO_VECTORS,
            lines=_NO_VECTORS,
            role=result.resume.role,
            needs_look=_needs_look(result, is_final),
        )
        for result in record.resumes
    )
    return Placed(
        student=Student(record.student_id, StudentFacts(), resumes),
        rules=record.rules,
        eligible=record.eligible,
        fits={result.resume.resume_id: result.fit for result in record.resumes},
    )


def _needs_look(result: ResumeResult, is_final: bool) -> bool:
    """Marks from code miss much, so an unread resume must not be judged by them. One that tells its
    reader how to judge it is for a person (section 11.5)."""
    unread = result.state == "NOT_READ" or (is_final and result.state == "WAITING")
    return result.resume.has_hidden_text or result.resume.has_message or unread


def _filled(record: StudentRecord, result: StudentResult, is_final: bool) -> StudentRecord:
    chosen = next((r for r in record.resumes if r.resume.resume_id == result.resume_id), None)
    return record.model_copy(
        update={
            "group": result.group,
            "otherwise": result.otherwise,
            "position": result.position if is_final else None,
            "resume_id": result.resume_id,
            "version_id": chosen.resume.version_id if chosen else None,
            "fit": result.fit,
            "score": result.score,
            "confidence": result.confidence,
            "marks": chosen.marks if chosen else (),
            "notes": chosen.notes if chosen else (),
        }
    )
