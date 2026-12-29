"""What another checklist or resume would have changed. Spec: buildPlan.md section 8.5, O10 and O11.

Nothing here is saved, and the group always comes from `rank_records`, as in a run.
"""

from collections.abc import Collection, Iterable, Mapping, Sequence

from prism.engine.code_marks import code_mark
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.engine.rule_changes import RuleOption, rule_options
from prism.engine.run_results import Entries, rank_records
from prism.engine.score import mark_from_chances
from prism.models.base import Record
from prism.models.checklist import Checklist, ChecklistItem, Rule
from prism.models.run import Chances, Group, ItemMark
from prism.models.run_record import Applicant, ResumeInRun, ResumeResult, StudentRecord
from prism.models.settings import Settings

GOOD_GROUPS: frozenset[Group] = frozenset({"STRONG", "GOOD"})
_LOW_GROUPS: frozenset[Group] = frozenset({"PARTIAL", "FEW"})


class RuleChange(Record):
    """`eligible` is exact. Nobody has read these resumes for this job, so `good` is a range."""

    rule: str
    value: float | str
    eligible: int
    good_low: int
    good_high: int


def count_good(records: Iterable[StudentRecord]) -> int:
    return sum(record.group in GOOD_GROUPS for record in records)


def facts_of(applicant: Applicant) -> StudentFacts:
    return StudentFacts(cgpa=applicant.cgpa, branch=applicant.branch, batch=applicant.batch)


def newcomers(
    rules: Sequence[Rule], shut_out: Sequence[Applicant], batches: Collection[int]
) -> list[tuple[RuleOption, tuple[Applicant, ...]]]:
    """Whom each softer rule would let in. Options that let nobody in are left out.

    Facts may have changed since the run. Someone whom today's rules already let in is not counted,
    because then it is not the change of the rule that does it.
    """
    still_out = [a for a in shut_out if not _is_let_in(rules, a)]
    options = [
        (option, tuple(a for a in still_out if _is_let_in(option.rules, a)))
        for option in rule_options(rules, batches)
    ]
    return [(option, let_in) for option, let_in in options if let_in]


def _is_let_in(rules: Sequence[Rule], applicant: Applicant) -> bool:
    return eligibility(check_rules(rules, facts_of(applicant))) != "NOT_ELIGIBLE"


def count_rule_change(
    option: RuleOption,
    let_in: Sequence[Applicant],
    checklist: Checklist,
    entries: Entries,
    settings: Settings,
    *,
    uses_ai: bool,
) -> RuleChange:
    changed = checklist.model_copy(update={"rules": option.rules})
    ranges = [
        _good_range(changed, applicant, entries, settings, uses_ai=uses_ai) for applicant in let_in
    ]
    return RuleChange(
        rule=option.rule,
        value=option.value,
        eligible=len(let_in),
        good_low=sum(low for low, _ in ranges),
        good_high=sum(high for _, high in ranges),
    )


def _good_range(
    checklist: Checklist,
    applicant: Applicant,
    entries: Entries,
    settings: Settings,
    *,
    uses_ai: bool,
) -> tuple[bool, bool]:
    """Whether the student is a good match at worst and at best.

    With AI: by skill names alone, and if AI also found everything that names can't show.
    Without AI only names count, but the resume with the best fit is chosen, and fit is not known.
    """

    def is_good(resume: ResumeInRun, *, is_best_case: bool) -> bool:
        own = entries.get(resume.version_id, ())
        marks = {item.id: code_mark(item, own, settings) for item in checklist.items}
        if is_best_case:
            marks = {i: m if m.is_checked else _shown(i, settings) for i, m in marks.items()}
        unread = uses_ai and not resume.can_send_to_ai
        result = ResumeResult(
            resume=resume,
            fit=0,
            state="NOT_READ" if unread else "CODE",
            marks=tuple(marks.values()),
        )
        checks = check_rules(checklist.rules, facts_of(applicant))
        record = StudentRecord(
            run_id="",
            job_id="",
            student_id=applicant.student_id,
            eligible=eligibility(checks),
            rules=checks,
            resumes=(result,),
            group="NEEDS_LOOK",
        )
        return _group_of(checklist, record, entries, settings) in GOOD_GROUPS

    by_names = [is_good(resume, is_best_case=False) for resume in applicant.resumes]
    if not uses_ai:
        return all(by_names), any(by_names)
    low = any(by_names)
    return low, low or any(is_good(resume, is_best_case=True) for resume in applicant.resumes)


def _group_of(
    checklist: Checklist, record: StudentRecord, entries: Entries, settings: Settings
) -> Group:
    # With one student the order says nothing, and the group doesn't depend on it.
    [ranked] = rank_records(checklist, [record], entries, settings, "SCORE", is_final=True)
    return ranked.group


def _shown(item_id: str, settings: Settings) -> ItemMark:
    """The mark of a requirement that the resume shows in use."""
    used = Chances(b=1)
    return ItemMark(
        item_id=item_id,
        mark=mark_from_chances(used, settings.marks),
        chances=used,
        basis="AI",
        clear=True,
    )


def items_that_help(
    checklist: Checklist, record: StudentRecord, entries: Entries, settings: Settings
) -> list[ChecklistItem]:
    """The requirements that, if the resume had shown them in use, would have made a good match.

    One at a time. Empty for someone whom a rule shut out, or who is a good match already.
    """
    if record.group not in _LOW_GROUPS:
        return []
    marks: Mapping[str, ItemMark] = {mark.item_id: mark for mark in record.marks}
    missing = [
        item
        for item in checklist.items
        if item.id in marks and marks[item.id].used < settings.groups.strong_core_used
    ]
    return [
        item
        for item in missing
        if _group_of(checklist, _with_proof(record, item.id, settings), entries, settings)
        in GOOD_GROUPS
    ]


def _with_proof(record: StudentRecord, item_id: str, settings: Settings) -> StudentRecord:
    """The chosen resume, with this one requirement shown in use."""
    chosen = tuple(
        result.model_copy(
            update={
                "marks": tuple(
                    _shown(item_id, settings) if mark.item_id == item_id else mark
                    for mark in result.marks
                )
            }
        )
        for result in record.resumes
        if result.resume.resume_id == record.resume_id
    )
    return record.model_copy(update={"resumes": chosen})
