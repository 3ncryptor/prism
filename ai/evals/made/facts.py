"""The hidden facts: what each resume will show. Drawn before any text is written.

The right answers come from here, never from a model and never from Prism.
"""

import json
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from enum import IntEnum
from functools import lru_cache
from pathlib import Path
from random import Random
from typing import Literal

DATA = Path(__file__).parents[1] / "data"
UNNAMED_SHARE = 1 / 3  # of the "used" cases never name the tool


class Level(IntEnum):
    """Higher is better, so `max` gives the strongest one."""

    NONE = 0
    LEARNING = 1
    LISTED = 2
    USED = 3
    USED_WITH_RESULT = 4


@dataclass(frozen=True)
class Ability:
    id: str
    label: str  # as written inside a sentence
    skill: str | None  # the standard name in ai/data/skills.json
    domain: str
    words: tuple[str, ...]  # patterns that name it
    implies: tuple[str, ...]  # using this shows these too
    near: tuple[str, ...]  # closely related, but not proof
    named: tuple[str, ...]  # wordings that name it
    unnamed: tuple[str, ...]  # wordings that don't


@dataclass(frozen=True)
class Fact:
    level: Level
    # "implied": shown only by another skill that needs it, such as React for JavaScript
    how: Literal["named", "unnamed", "implied"] = "named"


type Facts = Mapping[str, Fact]  # ability ID to fact; a missing one means NONE


@lru_cache(maxsize=1)
def abilities() -> dict[str, Ability]:
    rows = json.loads((DATA / "phrases.json").read_text())
    return {
        row["id"]: Ability(**{k: tuple(v) if isinstance(v, list) else v for k, v in row.items()})
        for row in rows
    }


def all_implied(ability_id: str) -> frozenset[str]:
    """Everything this ability shows besides itself."""
    direct = abilities()[ability_id].implies
    return frozenset(direct).union(*(all_implied(other) for other in direct))


def settle(rng: Random, levels: Mapping[str, Level]) -> dict[str, Fact]:
    """Decides how each level will be shown, so that no two facts contradict each other."""
    levels = dict(levels)
    for ability_id, level in list(levels.items()):
        if level is Level.LISTED:  # a list with Next.js names React and JavaScript too
            for other in all_implied(ability_id):
                levels[other] = max(levels.get(other, Level.NONE), Level.LISTED)
    used = {ability_id: level for ability_id, level in levels.items() if level >= Level.USED}
    implied: dict[str, Level] = {}
    for ability_id, level in used.items():
        for other in all_implied(ability_id):
            implied[other] = max(implied.get(other, Level.NONE), level)

    facts: dict[str, Fact] = {}
    for ability_id in sorted(levels.keys() | implied.keys()):
        level = levels.get(ability_id, Level.NONE)
        if implied.get(ability_id, Level.NONE) >= level > Level.NONE or level is Level.NONE:
            if ability_id in implied:
                facts[ability_id] = Fact(implied[ability_id], "implied")
            continue
        # A skill that another one already gives away can't be the "never named" kind.
        is_unnamed = (
            level >= Level.USED and ability_id not in implied and rng.random() < UNNAMED_SHARE
        )
        facts[ability_id] = Fact(level, "unnamed" if is_unnamed else "named")
    return facts


def best_level(facts: Facts, options: Iterable[str]) -> Level:
    """For an any-one-of requirement, the best option counts."""
    return max((facts[o].level for o in options if o in facts), default=Level.NONE)


def related_used(facts: Facts, options: Iterable[str]) -> list[str]:
    """Closely related abilities that were used. A reader may fairly answer "related" then."""
    near = {other for option in options for other in abilities()[option].near}
    return sorted(o for o in near if o in facts and facts[o].level >= Level.USED)
