"""What an entry says about its skills. Spec: buildPlan.md section 9, steps 6 and 7."""

import re

from prism.documents.skills import SkillList
from prism.models.proof import WORK_TYPES, SkillUse

_SENTENCE = re.compile(r"[^.;\n]+(?:\.(?=\w)[^.;\n]*)*")
_LEARNING = re.compile(
    r"\b(?:(?:currently |now )?(?:learning|exploring|studying)|basics of|beginner|introduction to"
    r"|plan(?:ned|ning|s)? to|want to|hope to|interested in|aspiring|future (?:work|scope))\b",
    re.I,
)
# "machine learning" is a skill, not a plan to learn.
_SUBJECT = re.compile(
    r"\b(?:machine|deep|reinforcement|transfer|federated|e)[\s\-]learning\b", re.I
)
_OUTCOME = re.compile(
    r"\d[\d,.]*\s*(?:%|percent\b|x\b|×)"
    r"|\b\d[\d,.]*\s*(?:k|m|lakh|crore)?\+?\s*(?:\w+\s){0,2}(?:users|downloads|customers|students"
    r"|members|participants|people|clients|orders|requests|transactions|records|stars|installs"
    r"|visitors|views|sales|tickets|hours|minutes|ms|seconds)\b"
    r"|\bfrom\s+\d[\d,.]*\s*\w*\s+to\s+\d"
    r"|\b(?:won|winner|runner[\s\-]up|1st|2nd|3rd|first|second|third)\s+(?:place|prize|position|among)"
    r"|[₹$€]\s?\d",
    re.I,
)
_STRENGTH = {"LISTED": 0, "LEARNING": 1, "USED": 2}


def has_outcome(text: str) -> bool:
    """A number that says what the work achieved. A list of numbers such as versions doesn't."""
    return bool(_OUTCOME.search(text))


def skill_uses(text: str, entry_type: str, skills: SkillList) -> tuple[SkillUse, ...]:
    """Each skill once, with its strongest use and the line that shows it."""
    best: dict[str, SkillUse] = {}
    is_work = entry_type in WORK_TYPES
    for sentence in _SENTENCE.finditer(text):
        words = sentence.group()
        is_learning = bool(_LEARNING.search(_SUBJECT.sub("", words)))
        use = "LEARNING" if is_learning else "USED" if is_work else "LISTED"
        for found in skills.find(words, is_list=entry_type == "SKILL_LIST"):
            quote = _line_at(text, sentence.start() + found.start)
            for name in skills.with_implied([found.name]):
                current = best.get(name)
                if current is None or _STRENGTH[use] > _STRENGTH[current.use]:
                    best[name] = SkillUse(name=name, use=use, quote=quote)
    return tuple(best[name] for name in sorted(best))


def _line_at(text: str, position: int) -> str:
    start = text.rfind("\n", 0, position) + 1
    end = text.find("\n", position)
    return text[start : end if end >= 0 else len(text)]
