"""Prompts are versioned files in prompts/. A change needs a new version, never an edit.

Spec: buildPlan.md sections 15.1 and 16.14.
"""

import re
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

FOLDER = Path(__file__).parent / "prompts"
NAME = re.compile(r"[a-z][a-z_]*\.v\d+")


@dataclass(frozen=True)
class Prompt:
    name: str
    text: str
    sha: str  # part of the cache key, so an edited file can't reuse old answers

    def filled(self, slot: str, value: str) -> "Prompt":
        """For a list that belongs to the instructions. Never for text from a person."""
        return _prompt(self.name, self.text.replace(slot, value))


def load_prompt(name: str) -> Prompt:
    """`load_prompt("jd_extract.v1")`"""
    path = FOLDER / f"{name}.md"
    if not NAME.fullmatch(name) or not path.is_file():
        raise ValueError("No prompt with that name")
    text = path.read_text(encoding="utf-8").strip()
    if not text or text.startswith("Not built yet"):
        raise ValueError(f"Prompt {name} is not written yet")
    return _prompt(name, text)


def _prompt(name: str, text: str) -> Prompt:
    return Prompt(name=name, text=text, sha=sha256(text.encode()).hexdigest())
