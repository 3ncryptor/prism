"""Prompt files with several parts, and the words both questions about a requirement share."""

import re
from collections.abc import Collection, Iterable
from functools import lru_cache

from prism.documents.skills import default_skills
from prism.gateway.prompt_files import load_prompt
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem


@lru_cache(maxsize=8)
def prompt_parts(name: str) -> dict[str, str]:
    """A part starts with a line such as "# question"."""
    parts = re.split(r"^# (\w+)\n", load_prompt(name).text, flags=re.M)
    return dict(zip(parts[1::2], (part.strip("\n") for part in parts[2::2]), strict=True))


def ask_about(item: ChecklistItem, parts: dict[str, str], shown: Collection[str]) -> str:
    """`shown` are the skills that code found in this resume."""
    skills = default_skills()
    accepted = (*item.skills, *item.accept_equivalents)
    any_of = ""
    if len(accepted) > 1 and (item.any_of or item.accept_equivalents):
        labels = ", ".join(skills.label(skill) for skill in accepted)
        any_of = parts["any_of"].replace("{options}", labels)
    implied = "".join(
        parts["implied"]
        .replace("{tools}", " or ".join(skills.label(tool) for tool in tools))
        .replace("{skill}", skills.label(skill))
        for skill in accepted
        if (tools := proving_tools(skill, shown))
    )
    text = parts["question"].replace("{any_of}", any_of).replace("{implied}", implied)
    return text.replace("{requirement}", item.text.rstrip(" .?"))


def proving_tools(skill: str, shown: Collection[str]) -> list[str]:
    """Next.js proves React, which the AI does not always credit. The names come from our skill
    list and never from the resume. Only the closest are given: with Next.js there, React is not
    needed to prove JavaScript."""
    skills = default_skills()
    tools = {tool for tool in shown if tool != skill and skill in skills.with_implied([tool])}
    also_implied = {
        other for tool in tools for other in skills.with_implied([tool]) if other != tool
    }
    return sorted(tools - also_implied)


def skills_shown(entries: Iterable[ProofItem]) -> frozenset[str]:
    """Without those the student is only learning."""
    return frozenset(s.name for e in entries for s in e.skills if s.use != "LEARNING")
