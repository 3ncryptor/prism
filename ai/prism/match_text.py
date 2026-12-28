"""Prints the result of the `match` command."""

from collections.abc import Iterator, Mapping

from prism.engine.confidence import confidence_level
from prism.engine.match import StudentResult
from prism.match_files import MatchReport
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ChecklistItem, Rule
from prism.models.proof import ProofItem
from prism.models.run import Group, ItemMark
from prism.models.settings import Settings

WITH_PROOF = 5  # students shown with every requirement
_QUOTE = 90  # letters
_GROUPS: dict[Group, str] = {
    "STRONG": "Strong",
    "GOOD": "Good",
    "PARTIAL": "Partial",
    "FEW": "Few matches",
    "NEEDS_LOOK": "Needs a look",
    "NOT_ELIGIBLE": "Not eligible",
}
_USES = {"USED": 2, "LISTED": 1, "LEARNING": 0}


def to_text(report: MatchReport, top: int) -> str:
    return "\n".join(_clean(line) for line in _lines(report, top))


def _lines(report: MatchReport, top: int) -> Iterator[str]:
    shown = report.results[:top]
    yield report.title
    yield f"{len(report.results)} resumes compared, {len(report.unreadable)} could not be read"
    yield ""
    yield from _what_was_not_checked(report)
    yield ""
    width = max((len(_name(result)) for result in shown), default=0)
    yield f"{'':>4}  {'Student':<{width}}  {'Group':<13} {'Score':>5}  Confidence"
    for result in shown:
        score = "none" if result.score is None else f"{result.score:.0f}"
        group = _GROUPS[result.group]
        yield (
            f"{result.position:>4}  {_name(result):<{width}}  {group:<13} {score:>5}  "
            f"{_confidence(result)}"
        )
    if len(report.results) > top:
        yield f"      and {len(report.results) - top} more. Show them with --top"
    for result in shown[:WITH_PROOF]:
        yield ""
        yield f"{result.position}. {_name(result)}"
        for item in report.checklist.items:
            yield from _requirement(item, (result.marks or {})[item.id], report.entries)
    if report.unreadable:
        yield ""
        yield "Could not be read, so not in the list"
        for name, reason in report.unreadable.items():
            yield f"  {name}: {reason}"


def _what_was_not_checked(report: MatchReport) -> Iterator[str]:
    items = report.checklist.items
    unchecked = [item for item in items if item.check == "NEEDS_READING"]
    yield "NOT CHECKED BY AI. Marks come from code alone, which looks for skills by name."
    yield "It misses work that doesn't name the tool, so a low mark doesn't prove a missing skill."
    yield "The order is by fit: requirements, similar meaning and shared words. Not by score."
    if unchecked:
        yield f"{len(unchecked)} of {len(items)} requirements need reading and were not checked:"
        yield from (f"  - {item.text}" for item in unchecked)
    if report.rules:
        yield "Rules in the JD, not applied because a resume can't prove them:"
        yield from (f"  - {_rule(rule)}" for rule in report.rules)
    yield from (f"Note: {note}" for note in report.notes)
    yield from (f"Unfair wording in the JD, ignored: {line}" for line in report.checklist.unfair)


def _requirement(
    item: ChecklistItem, mark: ItemMark, entries: Mapping[str, ProofItem]
) -> Iterator[str]:
    kind = "core" if item.core else "must" if item.kind == "MUST" else "nice"
    value = f"{mark.mark:.2f}" if mark.is_checked else "  - "
    yield f"   {value}  {kind}  {item.text}: {_answer(mark)}"
    if mark.proof_item_id:
        entry = entries[mark.proof_item_id]
        yield f'               "{_quote(item, entry)}" ({entry.title[:50]})'


def _answer(mark: ItemMark) -> str:
    if mark.chances is None:
        return "not checked"
    names = {"a": "used, with a result", "b": "used", "d": "only listed", "e": "not found by name"}
    found = [names[key] for key in names if getattr(mark.chances, key) > 0]
    return " / ".join(found)  # more than one when the requirement names several skills


def _quote(item: ChecklistItem, entry: ProofItem) -> str:
    wanted = {*item.skills, *item.accept_equivalents}
    uses = [use for use in entry.skills if use.name in wanted]
    quote = max(uses, key=lambda use: _USES[use.use]).quote
    return quote if len(quote) <= _QUOTE else f"{quote[:_QUOTE]}..."


def _confidence(result: StudentResult) -> str:
    if result.confidence is None:
        return "none"
    level = confidence_level(result.confidence, Settings().confidence)
    return f"{level.capitalize()} ({result.confidence:.0f}%)"


def _rule(rule: Rule) -> str:
    match rule:
        case BatchRule():
            return f"Graduation year {' or '.join(map(str, rule.any_of))}"
        case CgpaRule():
            return f"CGPA of at least {rule.value:g}"
        case BranchRule():
            return f"Branch {' or '.join(rule.any_of)}"
        case _:
            return f"At least {rule.value} months of experience"


def _name(result: StudentResult) -> str:
    return result.student_id.removesuffix(".pdf")


def _clean(line: str) -> str:
    """A PDF can hold characters that would give commands to the terminal."""
    return "".join(letter if letter.isprintable() else " " for letter in line)
