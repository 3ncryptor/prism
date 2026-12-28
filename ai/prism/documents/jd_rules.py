"""Draft rules from "Graduation Year" and "Eligibility Criteria". Spec: buildPlan.md section 11.1.

A wrong cutoff removes students without anyone noticing. So a rule is drafted only when every word
around it is understood. Otherwise it is left out, and the officer reads why.
"""

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any

from prism.documents.branches import is_between_branches, take_branches
from prism.models.checklist import BatchRule, BranchRule, CgpaRule, ExperienceRule, Rule

MAX_CGPA = 10
MONTHS_IN_YEAR = 12
MAX_EXPERIENCE_MONTHS = 60  # more than this in a campus JD is a misreading
NOTE_LENGTH = 160

_YEAR = r"(?:19|20)\d\d"
_YEARS = re.compile(rf"(?<!\d){_YEAR}(?!\d)")
_BATCH_WORDS = frozenset(
    "batch batches graduating graduates graduate graduation year years only passing passout pass "
    "out of in and or the class students candidates eligible from both for open to final "
    "be must should".split()
)
_BATCH = re.compile(
    rf"(?:(?:batch(?:es)?|class|graduating|passing out|graduation year)\s*(?:of|in|:)?\s*"
    rf"(?P<after>{_YEAR}(?:\s*(?:,|/|&|and|or)+\s*{_YEAR})*)(?!\s*-)"
    rf"|(?<!-)(?P<before>\b{_YEAR}(?:\s*(?:,|/|&|and|or)+\s*{_YEAR})*)\s*"
    r"(?:batch(?:es)?|graduates|pass\s?outs?|graduating))",
    re.I,
)

_DOTTED_CGPA = re.compile(r"\bc\.\s?g\.\s?p\.\s?a\b\.?", re.I)
_CGPA_WORD = re.compile(r"\b(?:cgpa|gpa|pointer)\b", re.I)
_NO_CGPA = re.compile(
    r"\bno\s+(?:minimum\s+|specific\s+|strict\s+)*c?gpa"
    r"(?:\s+(?:cut-?\s?off|criteria|criterion|limit|bar|requirement))?\b",
    re.I,
)
_BACKLOG = re.compile(
    r"\b(?:no|without|zero)\s+(?:(?:active|current|standing|history|of|any)\s+)*"
    r"(?:backlogs?|arrears?)(?:\s+allowed)?\b",
    re.I,
)
_NUMBER = re.compile(r"(?<![\w.])\d{1,2}(?:\.\d{1,2})?(?![\w%]|\.\d|\s*%)")
_CGPA_WORDS = frozenset(
    "minimum min at least and above or more higher of a an with cgpa required must have should be "
    "the is criteria cutoff cut off overall aggregate till date current degree students candidates "
    "need needed only greater than equal to over eligible eligibility all".split()
)

_EXPERIENCE_WORD = re.compile(r"\b(?:experience|internships?)\b", re.I)
_NO_EXPERIENCE = re.compile(
    r"\bno\s+(?:prior\s+|previous\s+|work\s+|professional\s+)*experience\b|\bfreshers?\b", re.I
)
_EXPERIENCE = re.compile(
    r"(?:(?P<low>\d{1,2}(?:\.\d)?)\s*(?:-|to)\s*)?(?P<value>\d{1,2}(?:\.\d)?)\s*\+?\s*"
    r"(?P<unit>months?|years?|yrs?)\b(?!\s+(?:degree|course|program))",
    re.I,
)
_EXPERIENCE_WORDS = frozenset(
    "minimum min at least and above or more of a an with experience required must have should be "
    "the is prior previous work working professional relevant internship internships industry in "
    "total candidates students".split()
)

_ANY_BRANCH = re.compile(
    r"\b(?:all|any)\s+(?:engineering\s+)?(?:branch(?:es)?|streams?|disciplines?|backgrounds?)\b",
    re.I,
)
_BRANCH_WORDS = frozenset(
    "branch branches stream streams department departments only students candidates eligible from "
    "for open to and or the of in b tech btech be engineering must should all with degree a "
    "eligibility criteria".split()
)
# The words that may stand beside each kind of rule without changing what it means.
_WORDS = {
    "batch": _BATCH_WORDS,
    "CGPA": _CGPA_WORDS,
    "branch": _BRANCH_WORDS,
    "experience": _EXPERIENCE_WORDS,
}
_ENDS = re.compile(r"[\n;•]+|(?<=[^\W\d_])\.(?=\s|$)|(?<=\d)\.(?=\s|$)")


@dataclass(frozen=True)
class DraftRules:
    rules: tuple[Rule, ...] = ()
    notes: tuple[str, ...] = ()  # what the officer should read, and decide by hand


@dataclass
class _Found:
    """What the sentences said, by kind. A kind in `unclear` must not become a rule."""

    said: dict[str, list[Any]] = field(default_factory=lambda: {kind: [] for kind in _WORDS})
    unclear: set[str] = field(default_factory=set)
    notes: list[str] = field(default_factory=list)


def draft_rules(graduation_year: str, eligibility: str) -> DraftRules:
    found = _Found()
    if graduation_year.strip():
        years = read_years(graduation_year)
        if years:
            found.said["batch"].append(years)
        else:
            found.unclear.add("batch")
            reason = "Graduation year is unclear, so no rule was made"
            found.notes.append(_note(reason, graduation_year))
    for sentence in _sentences(eligibility):
        _read_sentence(sentence, found)

    rules: list[Rule] = []
    for kind, values in found.said.items():
        different = set(values)
        if len(different) > 1:
            found.notes.append(f"The JD gives more than one {kind} rule, so none was made")
        elif kind not in found.unclear and (value := next(iter(different), None)):
            rules.append(_make_rule(kind, value))
    return DraftRules(tuple(rules), tuple(dict.fromkeys(found.notes)))


def _make_rule(kind: str, value: Any) -> Rule:  # noqa: ANN401 - its type depends on the kind
    if kind == "batch":
        return BatchRule(any_of=tuple(sorted(value)))
    if kind == "CGPA":
        return CgpaRule(value=value)
    if kind == "branch":
        return BranchRule(any_of=value)
    return ExperienceRule(value=value)


def read_years(text: str) -> frozenset[int] | None:
    """The graduation years, or None when any word or range could mean something else."""
    plain = re.sub(r"[\u2013\u2014]", "-", text.casefold())
    years = [int(year) for year in _YEARS.findall(plain)]
    if not years:
        return None
    span = re.fullmatch(rf"\D*({_YEAR})\s*(?:-|to)\s*({_YEAR})\D*", plain)
    if span:
        # "2026-2027" is two batches. "2023-2027" is one student's whole degree.
        if years[1] - years[0] != 1:
            return None
        plain = plain.replace("-", " ")
    rest = _YEARS.sub(" ", plain)
    if "-" in rest or (not span and re.search(rf"{_YEAR}\s+to\s+{_YEAR}", plain)):
        return None
    return frozenset(years) if _words(rest) <= _BATCH_WORDS and not re.search(r"\d", rest) else None


def _read_sentence(sentence: str, found: _Found) -> None:
    text = _BACKLOG.sub(" ", sentence)
    has_backlog = text != sentence
    batch = _BATCH.search(text)
    rest = f"{text[: batch.start()]} {text[batch.end() :]}" if batch else text

    # "All branches" is a rule that allows everyone. It is kept, to notice another rule against it.
    has_no_months, rest = _take_out(_NO_EXPERIENCE, rest)
    has_no_cgpa, rest = _take_out(_NO_CGPA, rest)
    has_any_branch, rest = _take_out(_ANY_BRANCH, rest)
    months, rest = _take_experience(rest)
    cgpa, rest = _take_cgpa(rest)
    branches, rest = take_branches(rest)

    says: dict[str, list[Any]] = {
        "batch": [frozenset(map(int, _YEARS.findall(batch.group())))] if batch else [],
        "CGPA": [0.0] * has_no_cgpa + ([] if cgpa is None else [cgpa]),
        "branch": [()] * has_any_branch + ([branches] if branches else []),
        "experience": [0] * has_no_months + ([] if months is None else [months]),
    }
    allowed = frozenset[str]().union(*(_WORDS[kind] for kind, values in says.items() if values))
    # One strange word, such as "preferred", "except" or "below", can turn a rule around.
    is_clear = _words(rest) <= allowed and not re.search(r"\d", rest)
    if is_clear and not _joins_two_kinds(text, rest, says):
        for kind, values in says.items():
            found.said[kind].extend(values)
        if has_backlog:
            found.notes.append("Backlogs are not checked, because Prism doesn't store them")
        return
    found.unclear.update(kind for kind, values in says.items() if values)
    if _CGPA_WORD.search(rest):
        found.unclear.add("CGPA")
    if _YEARS.search(rest):
        found.unclear.add("batch")
    found.notes.append(_note("Not turned into a rule. Please check", sentence))


def _joins_two_kinds(text: str, rest: str, says: Mapping[str, Sequence[Any]]) -> bool:
    """ "CGPA 7 for CSE" and "CGPA 7 or 2 years of experience" are not two separate rules."""
    if sum(bool(values) for values in says.values()) < 2:
        return False
    is_for_one_branch = says["CGPA"] and says["branch"] and "for" in _words(rest)
    alternatives = [
        match
        for match in re.finditer(r"\bor\b(?!\s+(?:above|more|higher|equal|over))", text, re.I)
        if not is_between_branches(text, match.start(), match.end())
        and not re.search(rf"{_YEAR}\s*$", text[: match.start()])
    ]
    return bool(is_for_one_branch or alternatives)


def _take_out(pattern: re.Pattern[str], text: str) -> tuple[bool, str]:
    rest = pattern.sub(" ", text)
    return rest != text, rest


def _take_cgpa(text: str) -> tuple[float | None, str]:
    """The one CGPA in a sentence, and the sentence without it."""
    if not _CGPA_WORD.search(text):
        return None, text
    plain = re.sub(r"(?<=\d)\s*(?:/|out of)\s*10(?:\.0+)?\b", " ", text, flags=re.I)
    numbers = list(_NUMBER.finditer(plain))
    if len(numbers) != 1 or not 0 < float(numbers[0].group()) <= MAX_CGPA:
        return None, text
    number = numbers[0]
    rest = f"{plain[: number.start()]} {plain[number.end() :]}"
    return float(number.group()), re.sub(r"[+>=≥]", " ", _CGPA_WORD.sub(" ", rest))


def _take_experience(text: str) -> tuple[int | None, str]:
    if not _EXPERIENCE_WORD.search(text):
        return None, text
    found = list(_EXPERIENCE.finditer(text))
    if len(found) != 1:
        return None, text
    amount = float(found[0]["low"] or found[0]["value"])
    is_years = found[0]["unit"].lower().startswith("y")
    months = round(amount * (MONTHS_IN_YEAR if is_years else 1))
    if months > MAX_EXPERIENCE_MONTHS:
        return None, text
    return months, f"{text[: found[0].start()]} {text[found[0].end() :]}"


def _sentences(text: str) -> Iterable[str]:
    text = _DOTTED_CGPA.sub("CGPA", text)
    return (part.strip(" ,-") for part in _ENDS.split(text) if part.strip(" ,-."))


def _words(text: str) -> frozenset[str]:
    return frozenset(re.findall(r"[^\W\d_]+", text.casefold()))


def _note(reason: str, text: str) -> str:
    short = " ".join(text.split())
    return f'{reason}: "{short[:NOTE_LENGTH]}"'
