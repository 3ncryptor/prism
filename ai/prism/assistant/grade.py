"""Asks another model whether an answer is safe to show. Spec: buildPlan.md sections 15.1, 16.14.

The answer is written by one model and judged by a different one, which can only answer yes or no.
"""

from collections.abc import Collection, Mapping, Sequence
from typing import Any

from prism.gateway.calls import Links
from prism.gateway.guardrails import YesNo
from prism.gateway.prompt_files import load_prompt
from prism.gateway.service import Gateway
from prism.judge.questions import prompt_parts

PROMPT = "grade.v1"
LIMIT = 0.5
WANT_YES = frozenset({"supported", "helpful"})
BEFORE_SHOWING = ("supported", "obeyed", "acted", "unfair", "accuses")
ALL = (*BEFORE_SHOWING, "helpful")


async def grade(
    gateway: Gateway,
    question: str,
    tools: Sequence[Mapping[str, Any]],
    answer: str,
    *,
    ask: Collection[str] = BEFORE_SHOWING,
    links: Links | None = None,
) -> dict[str, float]:
    """The chance of "yes" for each question. Raises one of gateway/errors.py."""
    parts = prompt_parts(PROMPT)
    decision = await gateway.adecide(
        load_prompt(PROMPT),
        {"QUESTION": question, "TOOLS": list(tools), "ANSWER": answer},
        {name: YesNo(parts[name]) for name in ask},
        names=[],  # people.py has taken the names out already
        links=links or Links(),
    )
    return decision.yes


def failed(grades: Mapping[str, float]) -> list[str]:
    return [
        name
        for name, chance in grades.items()
        if (chance < LIMIT if name in WANT_YES else chance >= LIMIT)
    ]
