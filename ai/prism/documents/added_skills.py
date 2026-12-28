"""The shipped skill list plus what officers added in Settings. Spec: buildPlan.md section 10.0.

The web app writes the additions and checks them (lib/services/skillService.ts). The rules for
joining the two lists are the same there, in lib/skills.ts.
"""

from functools import lru_cache

from prism.documents.signals import skill_uses
from prism.documents.skills import Skill, SkillList, default_skills, skill_key
from prism.models.base import Record
from prism.models.proof import ProofItem

SHORT = 3  # characters. "gin" or "dot" is also an ordinary word


class AddedSkill(Record):
    name: str
    label: str
    aliases: tuple[str, ...] = ()
    implies: tuple[str, ...] = ()


class AddedAlias(Record):
    """Another way to write a skill of the shipped list."""

    skill: str
    alias: str


class AddedSkills(Record):
    version: int = 0  # goes up with every change. 0: nothing was ever added
    skills: tuple[AddedSkill, ...] = ()
    aliases: tuple[AddedAlias, ...] = ()


@lru_cache(maxsize=4)
def skills_with(added: AddedSkills) -> SkillList:
    """The shipped list wins. A release may ship a name that an officer had already added, and
    that must not stop a run, so what no longer fits is left out."""
    if not added.skills and not added.aliases:
        return default_skills()
    shipped = default_skills()
    taken = shipped.written_forms()
    extra: dict[str, tuple[str, ...]] = {}
    for alias in added.aliases:
        if alias.skill in shipped.by_name and skill_key(alias.alias) not in taken:
            taken = {**taken, skill_key(alias.alias): alias.skill}
            extra = {**extra, alias.skill: (*extra.get(alias.skill, ()), alias.alias)}
    new: list[Skill] = []
    for skill in added.skills:
        if skill_key(skill.name) in taken:
            continue
        free = tuple(a for a in skill.aliases if skill_key(a) not in taken)
        taken = {**taken, **{skill_key(form): skill.name for form in (skill.name, *free)}}
        new.append(_skill(skill, free))
    known = {*shipped.by_name, *(skill.name for skill in new)}
    return SkillList(
        [
            *(_with_aliases(skill, extra.get(name, ())) for name, skill in shipped.by_name.items()),
            *(
                skill.model_copy(
                    update={"implies": tuple(name for name in skill.implies if name in known)}
                )
                for skill in new
            ),
        ]
    )


def with_skills_of(entry: ProofItem, added: AddedSkills) -> ProofItem:
    """The entry as if it was read with this list. Its text is stored, so no file is needed."""
    return entry.model_copy(
        update={"skills": skill_uses(entry.text, entry.type, skills_with(added))}
    )


def _skill(added: AddedSkill, aliases: tuple[str, ...]) -> Skill:
    return Skill(
        name=added.name,
        label=added.label,
        group="added",
        aliases=aliases,
        implies=added.implies,
        ambiguous=_short((added.name, *aliases)),
    )


def _with_aliases(skill: Skill, aliases: tuple[str, ...]) -> Skill:
    if not aliases:
        return skill
    return skill.model_copy(
        update={
            "aliases": (*skill.aliases, *aliases),
            "ambiguous": (*skill.ambiguous, *_short(aliases)),
        }
    )


def _short(forms: tuple[str, ...]) -> tuple[str, ...]:
    return tuple(form for form in forms if len(form) <= SHORT)
