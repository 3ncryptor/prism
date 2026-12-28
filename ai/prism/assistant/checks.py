"""Removes claims and citations without proof. Spec: buildPlan.md section 15.1.

The prompt asks the model to cite [p1] after each claim. This code makes sure of it:

- an ID that was never shown, or that belongs to a student the sentence doesn't name, is removed
- a sentence that says there is no proof carries no ID
- anything else in square brackets is removed
- a claim about a student that is left without proof is removed

The second check, with a model, is in grade.py. It finds what words alone can't show.
"""

import re
from collections.abc import Collection
from dataclasses import dataclass

from prism.assistant.labels import CITED, NOT_A_STUDENT, STUDENT, Labels

NOTHING_PROVEN = "I couldn't find proof for that."
MAX_WORDS = 200  # the prompt asks for 120

_BRACKETS = re.compile(r"\s*\[([^\[\]]*)\]")
_ROUND = re.compile(r"\((\s*p\d+(?:\s*(?:,|;|and|&)\s*p\d+)*\s*)\)", re.I)
_ID = re.compile(r"\bp\d+\b", re.I)
_MARKUP = re.compile(r"\*\*|__|`|^#+\s*", re.M)
_ID_AFTER_STOP = re.compile(r"([.!?\u0964])((?:\s*\[[^\[\]]*\])+)")
_SENTENCE = re.compile(r"(?<=[.!?\u0964])(?<!e\.g\.)(?<!i\.e\.)\s+(?=[^a-z\s])")
_CLAUSE = re.compile(r"(;\s+|,?\s+(?:but|while|whereas|although|though|however)\s+)", re.I)
_NO_PROOF = re.compile(
    r"\b(?:no|without|lacks?|missing)\b[^.;]{0,40}\b(?:proof|evidence|mention)\b"
    r"|\bnot (?:shown|found|mentioned|checked)\b"
    r"|\b(?:could|did|does|do|can)(?:\s?not|n['\u2019]t) (?:find|show|mention|see)\b"
    r"|\bnothing\b",
    re.I,
)
# What may be said about a student without proof: the engine's own results, and what the
# assistant can't do.
_NEEDS_NO_PROOF = re.compile(
    r"\b(?:scor\w+|marks?|points?|groups?|positions?|rank\w*|places?|above|below|higher|lower|ahead"
    r"|behind|moves? (?:to|from|up|down)|eligible|rules?|cgpa|batch|graduat\w+|branch|core"
    r"|requirements?|must-haves?|strong|good|partial|few matches|needs a look|interviews?"
    r"|message aimed|not in this run|officer|cannot|can['\u2019]t)\b|[?:]\s*$",
    re.I,
)


@dataclass(frozen=True)
class Checked:
    text: str
    cited: tuple[str, ...]
    removed: int  # sentences

    @property
    def is_proven(self) -> bool:
        return self.text != NOTHING_PROVEN


def check_answer(answer: str, labels: Labels) -> Checked:
    text = _ROUND.sub(r"[\1]", _MARKUP.sub("", answer))
    text = _ID_AFTER_STOP.sub(r"\2\1", text)
    lines: list[str | None] = []  # None: everything in this line was removed
    about: set[str] = set()
    removed = said = 0
    for line in text.split("\n"):
        kept = []
        for sentence in _SENTENCE.split(line.strip()):
            named = _students_in(sentence, labels)
            about = named or about
            checked = _check_sentence(sentence, named, about, labels)
            if checked is None:
                removed += 1
                continue
            said += len(checked.split())
            if said > MAX_WORDS:
                break
            kept.append(checked)
        whole = " ".join(kept).strip()
        is_lost = bool(line.strip()) and not re.search(r"[^\W\d_]", whole)
        lines.append(None if is_lost else whole)
        if said > MAX_WORDS:
            break
    clean = _without_empty_headings(lines)
    cited = tuple(dict.fromkeys(CITED.findall(clean)))
    # "Yes." must not stay when the reason after it was removed.
    if not clean or (removed and not cited):
        return Checked(NOTHING_PROVEN, (), removed)
    return Checked(clean, cited, removed)


def _students_in(sentence: str, labels: Labels) -> set[str]:
    found = set(STUDENT.findall(sentence))
    return found if labels.student(NOT_A_STUDENT) else found - {NOT_A_STUDENT}


def _check_sentence(
    sentence: str, named: Collection[str], about: Collection[str], labels: Labels
) -> str | None:
    """The sentence with only its valid citations, or None when it is a claim without proof."""
    has_proof = says_none = False
    parts = []
    for clause in _CLAUSE.split(sentence):
        is_none = bool(_NO_PROOF.search(clause))
        says_none = says_none or is_none
        given = [i for m in _BRACKETS.finditer(clause) for i in _ID.findall(m.group(1).lower())]
        valid = [] if is_none else [i for i in given if _belongs(i, about, labels)]
        if given and not valid and not is_none:
            return None
        has_proof = has_proof or bool(valid)
        parts.append(_BRACKETS.sub(lambda m, ids=valid: _rewrite(m.group(1), ids), clause))
    is_claim = bool(named) and sentence.isascii() and not _NEEDS_NO_PROOF.search(sentence)
    if is_claim and not has_proof and not says_none:
        return None
    whole = "".join(parts).replace("[[", "[").replace("]]", "]")
    whole = re.sub(r"\[(?!p\d+\])|(?<!\d)\]", "", whole)
    return re.sub(r"\s+([.,;:!?])", r"\1", re.sub(r"\s{2,}", " ", whole)).strip()


def _belongs(id_: str, about: Collection[str], labels: Labels) -> bool:
    proof = labels.proof(id_)
    if proof is None:
        return False
    return not about or any(labels.student(label) == proof.student_id for label in about)


def _rewrite(inside: str, valid: Collection[str]) -> str:
    ids = [id_ for id_ in _ID.findall(inside.lower()) if id_ in valid]
    if ids:
        return "".join(f" [{id_}]" for id_ in dict.fromkeys(ids))
    # A model sometimes writes a student as [S1].
    return f" {inside.strip()}" if STUDENT.fullmatch(inside.strip()) else ""


def _without_empty_headings(lines: list[str | None]) -> str:
    """ "Three students show it:" says nothing once the students below it are gone."""
    kept = []
    for place, line in enumerate(lines):
        if line is None:
            continue
        below = [other for other in lines[place + 1 :] if other != ""]
        if line.endswith(":") and below and below[0] is None and not any(below):
            continue
        kept.append(line)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(kept)).strip()
