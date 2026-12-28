"""Find skills by name or alias, and add the ones they imply. Spec: buildPlan.md section 10.0."""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Self

from pydantic import TypeAdapter

from prism.models.base import Record

SKILL_FILE = Path(__file__).parents[2] / "data" / "skills.json"

# "Go", "R" and "Excel" are also ordinary words or letters. They count when the text around them
# is about technology: after one of these words, or on a line that names another skill.
_LEADS_IN = re.compile(
    r"\b(?:in|using|with|and|or|on|languages?|frameworks?|libraries|library|tools?)\W{1,3}$", re.I
)


class Skill(Record):
    name: str
    label: str
    group: str
    aliases: tuple[str, ...] = ()
    implies: tuple[str, ...] = ()
    ambiguous: tuple[str, ...] = ()


@dataclass(frozen=True)
class FoundSkill:
    name: str
    start: int
    end: int


class SkillList:
    def __init__(self, skills: Iterable[Skill]) -> None:
        self.by_name = {skill.name: skill for skill in skills}
        self._written: dict[str, str] = {}
        self._ambiguous: set[str] = set()
        for skill in self.by_name.values():
            self._add(skill)
        self._implied = {name: self._all_implied(name) for name in self.by_name}
        # Longest first, so "react native" is not read as "react".
        names = sorted(self._written, key=len, reverse=True)
        self._pattern = re.compile(
            rf"(?<![\w+#.])(?:{'|'.join(map(_pattern_for, names))})(?![\w+#]|\.\w)", re.I
        )

    @classmethod
    def from_file(cls, path: Path = SKILL_FILE) -> Self:
        return cls(TypeAdapter(list[Skill]).validate_json(path.read_bytes()))

    def standard_name(self, written: str) -> str | None:
        """The one name for a skill typed by a person or a model, or None if it isn't listed."""
        return self._written.get(skill_key(written)) or self._written.get(
            skill_key(written).rstrip("s")
        )

    def written_forms(self) -> dict[str, str]:
        """Every way to write a skill, and the skill it names."""
        return dict(self._written)

    def label(self, name: str) -> str:
        """As people write it: "node.js" is "Node.js". An unknown name stays as it is."""
        skill = self.by_name.get(name)
        return skill.label if skill else name

    def find(self, text: str, is_list: bool = False) -> tuple[FoundSkill, ...]:
        """Skills named in the text. In a skills list, every name counts without other context."""
        return tuple(
            found for line in re.finditer(r"[^\n]+", text) for found in self._in_line(line, is_list)
        )

    def with_implied(self, names: Iterable[str]) -> frozenset[str]:
        """One way only: Next.js proves React, but React doesn't prove Next.js."""
        given = set(names)
        return frozenset(given.union(*(self._implied.get(name, ()) for name in given)))

    def _in_line(self, line: re.Match[str], is_list: bool) -> list[FoundSkill]:
        text = line.group()
        matches = [(match, skill_key(match.group())) for match in self._pattern.finditer(text)]
        certain = any(key not in self._ambiguous for _, key in matches)
        return [
            FoundSkill(self._name(key), line.start() + match.start(), line.start() + match.end())
            for match, key in matches
            if is_list or key not in self._ambiguous or _in_context(match, text, certain)
        ]

    def _name(self, key: str) -> str:
        return self._written.get(key) or self._written[key.removesuffix("s")]

    def _add(self, skill: Skill) -> None:
        for written in (skill.name, *skill.aliases):
            key = skill_key(written)
            if self._written.setdefault(key, skill.name) != skill.name:
                raise ValueError(f"'{written}' belongs to two skills")
        self._ambiguous.update(skill_key(written) for written in skill.ambiguous)
        unknown = [name for name in skill.implies if name not in self.by_name]
        if unknown:
            raise ValueError(f"{skill.name} implies unknown skills: {unknown}")

    def _all_implied(self, name: str) -> frozenset[str]:
        found: set[str] = set()
        waiting = list(self.by_name[name].implies)
        while waiting:
            current = waiting.pop()
            if current not in found:
                found.add(current)
                waiting.extend(self.by_name[current].implies)
        return frozenset(found)


@lru_cache(maxsize=1)
def default_skills() -> SkillList:
    return SkillList.from_file()


def _in_context(match: re.Match[str], line: str, has_certain_skill: bool) -> bool:
    if not match.group()[0].isupper():
        return False  # "go", "react to" and "excel at" are verbs
    return has_certain_skill or bool(_LEADS_IN.search(line[: match.start()]))


def skill_key(written: str) -> str:
    """'Next-JS', 'next js' and 'next  js' are the same."""
    return re.sub(r"[\s\-]+", " ", written.strip().casefold())


def _pattern_for(key: str) -> str:
    pattern = r"[\s\-]+".join(re.escape(part) for part in key.split(" "))
    return pattern + ("s?" if len(key) > 3 and key[-1].isalpha() and key[-1] != "s" else "")
