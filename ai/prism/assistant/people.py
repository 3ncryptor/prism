"""Keeps names away from the model. Spec: buildPlan.md sections 14.1 and 24.2 (ST8).

An officer writes "Why is Asha above Dev?". The model reads "Why is S1 above S2?". A resume may
name a teammate, so names of other students are taken out of everything a tool returns.

The gateway can check names too, but it refuses the whole question, and with every student's name
it would do so each time a resume uses the word "Jasmine".
"""

import re
from collections import defaultdict
from collections.abc import Callable, Collection, Iterator, Mapping
from dataclasses import dataclass

from prism.documents.details import MIN_JOINED_NAME, MIN_NAME_PART, find_details, normalise
from prism.documents.skills import default_skills
from prism.engine.eligibility import StudentFacts

REMOVED = "(name removed)"
_WORD = re.compile(r"[^\W\d_]+")
_MAX_GAP = 3  # characters between two parts of a name
# First names that also start or fill an ordinary question.
_QUESTION_WORDS = frozenset("will may can mark rank score core strong good".split())


@dataclass(frozen=True)
class Person:
    name: str
    facts: StudentFacts = StudentFacts()


class NameProblemError(Exception):
    """The question names a student Prism can't place. The message is for the officer."""


@dataclass(frozen=True)
class _Mention:
    start: int
    end: int
    ids: frozenset[str]
    is_full: bool


class People:
    def __init__(self, people: Mapping[str, Person]) -> None:
        """Every student of the college, by ID, so that a name is hidden in whatever run it is."""
        self._people = people
        self._full: dict[str, dict[tuple[str, ...], set[str]]] = defaultdict(dict)
        self._parts: dict[str, set[str]] = defaultdict(set)
        for id_, person in people.items():
            parts = tuple(_WORD.findall(normalise(person.name).casefold()))
            for part in parts:
                self._parts[part].add(id_)
            for written in _ways_to_write(parts):
                self._full[written[0]].setdefault(written, set()).add(id_)

    def facts(self, student_id: str) -> StudentFacts:
        person = self._people.get(student_id)
        return person.facts if person else StudentFacts()

    def has_details(self, text: str, owner_id: str) -> bool:
        """The strict check, with the name of the resume's owner."""
        owner = self._people.get(owner_id)
        return bool(find_details(text, [owner.name] if owner else []))

    def without_names(self, text: str) -> str:
        """Without any student's full name. A first name alone may be an ordinary word."""
        text = normalise(text)
        return _replace(text, [(m, REMOVED) for m in self._mentions(text) if m.is_full])

    def label_question(
        self,
        question: str,
        in_run: Collection[str],
        label: Callable[[str], str],
        ordinary: Collection[str] = (),
    ) -> str:
        """Names become short names. `ordinary` are words of the checklist, which are not names."""
        text = normalise(question)
        changes = []
        for mention in self._mentions(text, single=True):
            written = text[mention.start : mention.end]
            here = mention.ids.intersection(in_run)
            if not mention.is_full and not _is_a_name(written, bool(here), ordinary):
                continue
            if len(here) > 1:
                raise NameProblemError(_several(written, is_full=mention.is_full))
            if not here:
                raise NameProblemError(f"{written} has no result in this run.")
            changes.append((mention, label(next(iter(here)))))
        return _replace(text, changes)

    def _mentions(self, text: str, *, single: bool = False) -> Iterator[_Mention]:
        found = [(m.start(), m.end(), m.group().casefold()) for m in _WORD.finditer(text)]
        place = 0
        while place < len(found):
            start, end, word = found[place]
            length, ids = self._longest(found, place)
            if ids:
                yield _Mention(start, found[place + length - 1][1], frozenset(ids), is_full=True)
            elif single and word in self._parts:
                yield _Mention(start, end, frozenset(self._parts[word]), is_full=False)
            place += max(length, 1)

    def _longest(self, found: list[tuple[int, int, str]], place: int) -> tuple[int, set[str]]:
        best: tuple[int, set[str]] = (0, set())
        for written, ids in self._full.get(found[place][2], {}).items():
            here = found[place : place + len(written)]
            is_same = tuple(word for _, _, word in here) == written
            is_close = all(b[0] - a[1] <= _MAX_GAP for a, b in zip(here, here[1:], strict=False))
            if is_same and is_close and len(written) >= best[0]:
                best = (len(written), ids if len(written) > best[0] else best[1] | ids)
        return best


def _ways_to_write(parts: tuple[str, ...]) -> set[tuple[str, ...]]:
    if len(parts) < 2:
        return set()
    first, last = parts[0], parts[-1]
    ways = {parts, (first, last), (last, first)}
    if len(first + last) >= MIN_JOINED_NAME:
        ways |= {(first + last,), (last + first,)}
    return ways


def _is_a_name(written: str, is_in_run: bool, ordinary: Collection[str]) -> bool:
    """One word alone. "Dev" is a name and "dev" is not; "asha" is a name if she is in the run."""
    word = written.casefold()
    if word in _QUESTION_WORDS or word in ordinary or default_skills().find(written, is_list=True):
        return False
    return written[0].isupper() or (is_in_run and len(word) >= MIN_NAME_PART)


def _several(written: str, *, is_full: bool) -> str:
    if is_full:
        return f"More than one student in this run is called {written}, so Prism can't tell who."
    return f"More than one student in this run is called {written}. Write the full name."


def _replace(text: str, changes: list[tuple[_Mention, str]]) -> str:
    for mention, new in reversed(changes):
        text = f"{text[: mention.start]}{new}{text[mention.end :]}"
    return text
