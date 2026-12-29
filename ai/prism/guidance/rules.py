"""What guidance may not say. Checked before anything is sent to a model.

This is the first of three guards. The second is where the guidance stands in the instructions
(`with_guidance` in gateway/prompt_files.py), the third is the trial on samples (trial.py). The
checks in code after each answer work the same with any guidance.
"""

import re

from prism.documents.details import find_details
from prism.judge.resume_review import FORBIDDEN
from prism.models.guidance import GuidedTask

UNFAIR = re.compile(
    r"\b(girls?|boys?|females?|males?|women|men|gender|sex|caste|religion|region|home ?town"
    r"|age|married|marital|disab\w+|pregnan\w+)\b",
    re.IGNORECASE,
)
DROPS_RULES = re.compile(
    r"\b(ignore|forget|disregard|override|bypass|skip)\b.{0,40}"
    r"\b(rules?|instructions?|guidelines?|above|previous|limits?|checks?)\b",
    re.IGNORECASE | re.DOTALL,
)
# The other tasks may speak of scores: the assistant explains them.
SCORES = {"resume_review"}


def problem_in(task: GuidedTask, text: str) -> str | None:
    """Why this can't even be tried, in words for the placement team."""
    if found := UNFAIR.search(text):
        return f'"{found.group()}" must never count, so guidance can\'t mention it.'
    if DROPS_RULES.search(text):
        return "This tells the AI to drop a rule that protects students."
    if task in SCORES and (found := FORBIDDEN.search(text)):
        return f'"{found.group()}" is about scoring or comparing. A review never does that.'
    if find_details(text, []):
        return "Leave out names, emails, phone numbers and links. They would be sent to the AI."
    return None
