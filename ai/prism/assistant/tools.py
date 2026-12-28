"""The assistant's four tools. All of them only read. Spec: buildPlan.md section 14.1.

    searchProof       who shows a skill or experience
    getResult         one student's result
    compareStudents   why one student is above another
    previewChange     what other weights would do, without saving anything

A tool knows students only by their short name (labels.py) and reads only the run of the session
(run_data.py). The text of a docstring here is read by the model.
"""

import logging
from collections.abc import Callable
from typing import Annotated, Any, Literal

from pydantic import Field
from pydantic_ai import RunContext, Tool

from prism.assistant.compare import decided_by, in_order, main_reason, pairs
from prism.assistant.describe import (
    GROUPS,
    chosen_entries,
    describe_entry,
    describe_item,
    describe_mark,
    describe_notes,
    describe_rule,
    describe_student,
)
from prism.assistant.preview import change_checklist, rank_with
from prism.assistant.session import Session, ToolAnswer, ToolCall, ToolProblemError
from prism.documents.branches import standard_branch
from prism.models.assistant import ChecklistChange, Table, ToolName
from prism.models.proof import ProofItem
from prism.models.run import Group
from prism.models.run_record import ResumeResult, StudentRecord
from prism.retrieval.bm25 import words

MAX_STUDENTS = 10
PROOF_EACH = 2
MAX_FOUND = 60  # entries, enough for ten students with several each
MAX_MOVED = 15
MAX_ECHO = 40  # characters of a wrong input that are repeated

type Fields = dict[str, Any]
type Hit = tuple[ResumeResult, ProofItem]
type GroupName = Literal["Strong", "Good", "Partial", "Few matches", "Needs a look"]
type Label = Annotated[str, Field(max_length=20, description="A short name such as S1")]

logger = logging.getLogger(__name__)


def search_proof(
    ctx: RunContext[Session],
    query: Annotated[str, Field(min_length=2, max_length=200)],
    only_work: bool = False,
    groups: list[GroupName] | None = None,
    branch: Annotated[str, Field(max_length=60)] | None = None,
    batch: int | None = None,
) -> Fields:
    """Find students whose resume shows a skill or experience. Returns at most 10 students, the
    closest first, each with proof. The last ones may not fit, so read the text of each proof.

    Args:
        query: What to look for, in a few words, such as "built a search over documents".
        only_work: True leaves out skill lists, so only projects, jobs and clubs count.
        groups: Only students in these groups.
        branch: Only students of this branch, such as CSE.
        batch: Only students who graduate in this year.
    """
    given = {
        "query": query,
        "only_work": only_work,
        "groups": groups,
        "branch": branch,
        "batch": batch,
    }
    return _use(ctx.deps, "searchProof", given, lambda: _search(ctx.deps, **given))


def get_result(ctx: RunContext[Session], student: Label) -> Fields:
    """One student's result: group, position, score, rules, and mark and proof for each
    requirement."""
    return _use(ctx.deps, "getResult", {"student": student}, lambda: _result(ctx.deps, student))


def compare_students(
    ctx: RunContext[Session], students: Annotated[list[Label], Field(min_length=1, max_length=3)]
) -> Fields:
    """Compare 2 or 3 students requirement by requirement, and see what decided their order."""
    given = {"students": students}
    return _use(ctx.deps, "compareStudents", given, lambda: _compare(ctx.deps, students))


class Change(ChecklistChange):
    """One edit. `item_id` is the requirement's id in the checklist, such as r3."""


def preview_change(
    ctx: RunContext[Session], changes: Annotated[list[Change], Field(min_length=1, max_length=12)]
) -> Fields:
    """What would happen if requirements became CORE, MUST or NICE, or were removed. Nothing is
    saved. It can't add a requirement: that needs a new run."""
    given = {"changes": [change.model_dump() for change in changes]}
    return _use(ctx.deps, "previewChange", given, lambda: _preview(ctx.deps, changes))


# One at a time, because they share the short names of the session.
TOOLS: tuple[Tool[Session], ...] = (
    Tool(search_proof, name="searchProof", sequential=True),
    Tool(get_result, name="getResult", sequential=True),
    Tool(compare_students, name="compareStudents", sequential=True),
    Tool(preview_change, name="previewChange", sequential=True),
)


def _use(session: Session, tool: ToolName, given: Fields, work: Callable[[], ToolAnswer]) -> Fields:
    session.on_step(tool)
    try:
        answer, is_ok = work(), True
    except ToolProblemError as problem:
        answer, is_ok = ToolAnswer(problem.result), False
    except Exception as error:  # noqa: BLE001 - the model gets a short error instead of a crash
        logger.error("%s failed: %s", tool, type(error).__name__)  # the message may hold text
        answer, is_ok = ToolAnswer({"error": "this tool is not working at the moment"}), False
    session.record(ToolCall(tool, given, answer, is_ok))
    return answer.result


def _search(
    session: Session,
    query: str,
    only_work: bool,
    groups: list[GroupName] | None,
    branch: str | None,
    batch: int | None,
) -> ToolAnswer:
    wanted = {group for group, name in GROUPS.items() if groups is None or name in groups}
    records = [
        record
        for record in session.run.students().values()
        if record.group in wanted and _has_facts(session, record, branch, batch)
    ]
    # A student whom a rule excludes has no resume in the run, so is never searched.
    owners = {r.resume.version_id: (record, r) for record in records for r in record.resumes}
    searched = {record.student_id for record, _ in owners.values()}
    found = session.run.search(query, owners.keys(), only_work=only_work, limit=MAX_FOUND)
    entries = {
        entry.id: entry
        for own in session.run.entries([f.version_id for f in found]).values()
        for entry in own
    }
    chosen: dict[str, list[Hit]] = {}
    for hit in found:
        if hit.version_id in owners and hit.entry_id in entries:
            record, resume = owners[hit.version_id]
            chosen.setdefault(record.student_id, []).append((resume, entries[hit.entry_id]))

    asked, everyone = words(query), session.run.students()
    students = []
    for student_id, hits in list(chosen.items())[:MAX_STUDENTS]:
        record = everyone[student_id]
        # Only what is shown gets a short name, or the model could cite proof it never saw.
        proof = [
            describe_entry(session, record, resume, entry, asked)
            for resume, entry in _without_repeats(hits)[:PROOF_EACH]
        ]
        students.append({**describe_student(session, record), "proof": proof})
    result = {
        "students_searched": len(searched),
        "students": students,
        "more_students_may_fit": len(chosen) > MAX_STUDENTS,
    }
    rows = [
        (s["student"], s["group"], " ".join(f"[{p['id']}]" for p in s["proof"])) for s in students
    ]
    table = Table(columns=("Student", "Group", "Proof"), rows=tuple(rows))
    return ToolAnswer(result, table if rows else None, students_searched=len(searched))


def _without_repeats(hits: list[Hit]) -> list[Hit]:
    """The same project is often in two resumes of one student."""
    first: dict[str, Hit] = {}
    for hit in hits:
        first.setdefault(hit[1].text, hit)
    return list(first.values())


def _has_facts(
    session: Session, record: StudentRecord, branch: str | None, batch: int | None
) -> bool:
    facts = session.people.facts(record.student_id)
    if batch is not None and facts.batch != batch:
        return False
    if branch is None:
        return True
    wanted = standard_branch(branch)
    if wanted is None:
        raise ToolProblemError(f"not a known branch: {branch[:MAX_ECHO]}")
    return standard_branch(facts.branch or "") == wanted


def _result(session: Session, student: str) -> ToolAnswer:
    record = _find(session, student)
    entries = chosen_entries(session, record)
    rules = [
        {"rule": describe_rule(rule), "result": check.result.lower()}
        for rule, check in zip(session.run.checklist.rules, record.rules, strict=False)
    ]
    requirements = [
        {**describe_item(session, item), **describe_mark(session, record, item, entries)}
        for item in session.run.checklist.items
        if record.marks
    ]
    result = {
        **describe_student(session, record),
        "students_ranked": _ranked(session),
        "rules": rules,
        "requirements": requirements,
        "notes": describe_notes(record),
    }
    rows = [(r["requirement"], r["level"], _cite(r["proof"])) for r in requirements]
    rules_rows = [(f"Rule: {r['rule']}", r["result"], "") for r in rules]
    head = (result["student"], result["group"], "")
    columns = ("Requirement", "Shown", "Proof")
    return ToolAnswer(result, Table(columns=columns, rows=(head, *rules_rows, *rows)))


def _compare(session: Session, students: list[str]) -> ToolAnswer:
    if len({_clean(label) for label in students}) not in (2, 3):
        raise ToolProblemError("give 2 or 3 different students")
    records = in_order([_find(session, label) for label in students])
    entries = chosen_entries(session, *records)
    items, settings = session.run.checklist.items, session.run.settings
    shown = [{**describe_student(session, r), "notes": describe_notes(r)} for r in records]
    names = [s["student"] for s in shown]
    requirements = [
        {
            **describe_item(session, item),
            "students": [
                {"student": name, **describe_mark(session, record, item, entries)}
                for name, record in zip(names, records, strict=True)
            ],
        }
        for item in items
    ]
    order = [
        {
            "higher": session.labels.for_student(higher.student_id),
            "lower": session.labels.for_student(lower.student_id),
            "because": main_reason(higher, lower, uses_ai=session.run.uses_ai),
            "requirements_that_made_the_difference": [
                {
                    "requirement": describe_item(session, item)["requirement"],
                    "points": round(gain, 1),
                }
                for item, gain in decided_by(items, higher, lower, settings)
            ],
        }
        for higher, lower in pairs(records)
    ]
    rows = [
        (r["requirement"], *(f"{s['level']} {_cite(s['proof'])}".strip() for s in r["students"]))
        for r in requirements
    ]
    rows = [("Group", *(s["group"] for s in shown)), *rows]
    table = Table(columns=("Requirement", *names), rows=tuple(rows))
    return ToolAnswer({"students": shown, "order": order, "requirements": requirements}, table)


def _preview(session: Session, changes: list[Change]) -> ToolAnswer:
    items = {f"r{n}": item for n, item in enumerate(session.run.checklist.items, start=1)}
    unknown = [change.item_id[:MAX_ECHO] for change in changes if change.item_id not in items]
    if unknown:
        raise ToolProblemError(
            f"not on the checklist: {', '.join(unknown)}. A new requirement needs a new run",
            on_the_checklist=[
                {"id": id_, **describe_item(session, item)} for id_, item in items.items()
            ],
        )
    real = tuple(ChecklistChange(item_id=items[c.item_id].id, to=c.to) for c in changes)
    changed = change_checklist(session.run.checklist, real)
    # Both are calculated now, so a resume deleted since the run changes neither against the other.
    before, after = (rank_with(session.run, c) for c in (session.run.checklist, changed))
    moved = [
        record
        for record in in_order(list(after.values()))
        if record.group != before[record.student_id].group
    ]
    shown = [_move(session, before[r.student_id], r) for r in moved[:MAX_MOVED]]
    top = [r for r in in_order(list(after.values())) if r.position][:MAX_STUDENTS]
    result = {
        "saved": False,
        "students_who_change_group": len(moved),
        "changes": shown,
        "groups_before": _count(before.values()),
        "groups_after": _count(after.values()),
        "first_students_after": [
            {**describe_student(session, r), "position_before": before[r.student_id].position}
            for r in top
        ],
        **({} if session.run.uses_ai else {"note": "positions can't change in this preview"}),
    }
    counts = (result["groups_before"], result["groups_after"])
    rows = [(name, *(str(count.get(name, 0)) for count in counts)) for name in GROUPS.values()]
    table = Table(columns=("Group", "Now", "After the change"), rows=tuple(rows))
    return ToolAnswer(result, table, real)


def _move(session: Session, before: StudentRecord, after: StudentRecord) -> Fields:
    return {
        "student": session.labels.for_student(after.student_id),
        "from": GROUPS[before.group],
        "to": GROUPS[after.group],
        "score_before": None if before.score is None else round(before.score, 1),
        "score_after": None if after.score is None else round(after.score, 1),
    }


def _count(records: Any) -> dict[str, int]:  # noqa: ANN401
    groups: list[Group] = [record.group for record in records]
    return {name: groups.count(group) for group, name in GROUPS.items() if group in groups}


def _ranked(session: Session) -> int:
    return sum(n for group, n in session.run.groups.items() if group != "NOT_ELIGIBLE")


def _find(session: Session, label: str) -> StudentRecord:
    student_id = session.labels.student(_clean(label))
    record = session.run.students().get(student_id) if student_id else None
    if record is None:
        known = list(session.labels.students)[:MAX_STUDENTS]
        raise ToolProblemError(f"not in this run: {label[:MAX_ECHO]}", in_this_run=known)
    return record


def _clean(label: str) -> str:
    return label.strip().upper()


def _cite(proof: Fields | None) -> str:
    return f"[{proof['id']}]" if proof and proof["id"] else ""
