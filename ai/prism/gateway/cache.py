"""Reuse earlier answers: same model, prompt and input means the same stored answer.

Spec: buildPlan.md sections 13.1 and 23. An answer is checked again when it is read.
"""

import json
from collections.abc import Mapping
from hashlib import sha256
from typing import Any

from prism.gateway.guardrails import Question, YesNo
from prism.gateway.prompt_files import Prompt


def cache_key(role: str, model: str, prompt: Prompt, text: str, expected: object) -> str:
    """`expected` is what the answer must look like: the questions, or the output's schema."""
    parts = [role, model, prompt.name, prompt.sha, text, expected]
    return sha256(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()


def questions_json(questions: Mapping[str, Question]) -> dict[str, dict[str, Any]]:
    """The questions as the Decisions API takes them. Their order is kept."""
    return {
        name: {"type": "noul", "instructions": question.instructions}
        if isinstance(question, YesNo)
        else {
            "type": "choice",
            "instructions": question.instructions,
            "criteria": dict(question.options),
        }
        for name, question in questions.items()
    }
