"""The answers and options of service.py, and how a raw answer becomes one."""

import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, NotRequired, Required, TypedDict

from pydantic import BaseModel, ValidationError

from prism.gateway.calls import Facts, Links
from prism.gateway.guardrails import Answers, Question, YesNo, check_answers
from prism.gateway.prompt_files import Prompt
from prism.gateway.quota import Purpose
from prism.gateway.roles import Role

CODE = re.compile(r"[a-z0-9-]{1,60}")


@dataclass(frozen=True)
class Decision:
    choices: dict[str, dict[str, float]]  # question -> option -> chance
    yes: dict[str, float]  # question -> chance of yes
    model: str
    cached: bool


@dataclass(frozen=True)
class Extracted[T]:
    value: T
    model: str
    cached: bool


class DecideOptions(TypedDict):
    names: Required[Sequence[str]]
    purpose: NotRequired[Purpose]  # "upload" may use the part of the day kept for new resumes
    links: NotRequired[Links]
    # Returns a short code such as "wrong-entry" for an answer to ask again, or None.
    check: NotRequired[Callable[[Decision], str | None]]
    keep_trace: NotRequired[bool]
    fresh: NotRequired[bool]  # ask the model even when an answer is saved


class ExtractOptions[T](TypedDict):
    names: Required[Sequence[str]]
    links: NotRequired[Links]
    # Returns what is wrong, in words for the model, or None. The model gets one repair.
    check: NotRequired[Callable[[T], str | None]]
    keep_trace: NotRequired[bool]


def facts_of(role: Role, prompt: Prompt, options: Mapping[str, Any]) -> Facts:
    return Facts(
        role=role,
        prompt=prompt.name,
        links=options.get("links") or Links(),
        purpose=options.get("purpose", "run"),
        keep_trace=options.get("keep_trace", False),
    )


def problem_in(
    questions: Mapping[str, Question],
    answers: Answers,
    model: str,
    check: Callable[[Decision], str | None] | None,
) -> str | None:
    problem = check_answers(questions, answers)
    if problem or check is None:
        return problem
    problem = check(to_decision(questions, answers, model, cached=False))
    if not problem:
        return None
    # This is recorded, so only a code gets through, never a sentence.
    return problem if CODE.fullmatch(problem) else "failed-check"


def to_decision(
    questions: Mapping[str, Question], answers: Answers, model: str, *, cached: bool
) -> Decision:
    yes = {name for name, question in questions.items() if isinstance(question, YesNo)}
    return Decision(
        choices={name: dict(answers[name]) for name in questions if name not in yes},
        yes={name: answers[name] for name in questions if name in yes},
        model=model,
        cached=cached,
    )


def read_saved[T: BaseModel](output_type: type[T], saved: object) -> T | None:
    if saved is None:
        return None
    try:
        return output_type.model_validate(saved)
    except ValidationError:
        return None
