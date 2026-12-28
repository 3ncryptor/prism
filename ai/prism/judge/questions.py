"""Prompt files with several parts, and the words both questions about a requirement share."""

import re
from functools import lru_cache

from prism.documents.skills import default_skills
from prism.gateway.prompt_files import load_prompt
from prism.models.checklist import ChecklistItem


@lru_cache(maxsize=8)
def prompt_parts(name: str) -> dict[str, str]:
    """A part starts with a line such as "# question"."""
    parts = re.split(r"^# (\w+)\n", load_prompt(name).text, flags=re.M)
    return dict(zip(parts[1::2], (part.strip("\n") for part in parts[2::2]), strict=True))


def ask_about(item: ChecklistItem, parts: dict[str, str]) -> str:
    accepted = (*item.skills, *item.accept_equivalents)
    any_of = ""
    if len(accepted) > 1 and (item.any_of or item.accept_equivalents):
        labels = ", ".join(default_skills().label(skill) for skill in accepted)
        any_of = parts["any_of"].replace("{options}", labels)
    text = parts["question"].replace("{any_of}", any_of)
    return text.replace("{requirement}", item.text.rstrip(" .?"))
