"""Checks before and after each call. The prompt asks, this code makes sure.

Spec: buildPlan.md section 15.1. These are the checks every call needs. A feature adds its own
with the `check` argument of `decide` and `extract`: JD drafts in 2.4, readings in 5.1. The
assistant's checks on citations and support come in 6.2.
"""

import json
import math
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from prism.documents.details import find_details
from prism.gateway.errors import Refused
from prism.gateway.roles import Role

# A full resume with 12 requirements used 2,589 tokens (buildPlan.md section 11.1).
MAX_INPUT_TOKENS = {Role.JUDGE: 12_000, Role.EXTRACT: 20_000, Role.ASSIST: 30_000}
ASCII_PER_TOKEN = 3  # English is nearer 4, so this guesses high
OVERHEAD_TOKENS = 150  # JSON marks, option names and tool descriptions
ALLOWED_SUM_ERROR = 0.02
HIDE_BRACKETS = str.maketrans("[]{}<>", "()()()")


@dataclass(frozen=True)
class Choice:
    """Exactly one option is true. `options` maps an id to its meaning."""

    instructions: str
    options: Mapping[str, str]


@dataclass(frozen=True)
class YesNo:
    instructions: str


type Question = Choice | YesNo
type Answers = Mapping[str, Mapping[str, float] | float | None]


def build_input(data: object, *, hide_brackets: bool = False) -> str:
    """Data for the model, always as JSON.

    With `hide_brackets`, text inside the data can't imitate a new entry (D71). Not used when the
    answer must quote the text exactly.
    """
    if isinstance(data, BaseModel):
        data = data.model_dump(mode="json")
    if not isinstance(data, Mapping | list | tuple):
        raise Refused("not-json")
    cleaned = _hide_brackets(data) if hide_brackets else data
    try:
        return json.dumps(cleaned, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        pass
    raise Refused("not-json")


def _hide_brackets(value: object) -> object:
    if isinstance(value, str):
        return value.translate(HIDE_BRACKETS)
    if isinstance(value, Mapping):
        return {key: _hide_brackets(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_hide_brackets(item) for item in value]
    return value


def texts_in(value: object) -> Iterator[str]:
    """Every piece of text in nested data. Checked before JSON escapes can split a name."""
    if isinstance(value, BaseModel):
        value = value.model_dump(mode="json")
    if isinstance(value, str):
        yield value
    elif isinstance(value, int) and not isinstance(value, bool):
        yield str(value)  # a phone number may be stored as a number
    elif isinstance(value, Mapping):
        for key, item in value.items():
            yield str(key)
            yield from texts_in(item)
    elif isinstance(value, list | tuple | set | frozenset):
        for item in value:
            yield from texts_in(item)


def estimate_tokens(text: str) -> int:
    ascii_count = sum(char.isascii() for char in text)
    return math.ceil(ascii_count / ASCII_PER_TOKEN) + len(text) - ascii_count


def check_outgoing(role: Role, texts: Iterable[str], names: Sequence[str]) -> int:
    """The last look at everything about to be sent. Returns its size in tokens."""
    tokens = 0
    for text in texts:
        tokens += estimate_tokens(text)
        if tokens > MAX_INPUT_TOKENS[role]:
            raise Refused("too-large")
        found = find_details(text, names)
        if found:
            raise Refused(f"personal-details:{found[0]}")
    return tokens + OVERHEAD_TOKENS


def check_answers(questions: Mapping[str, Question], answers: Answers) -> str | None:
    """What is wrong with a decision, or None. The result never holds an answer's text."""
    for name, question in questions.items():
        answer = answers.get(name)
        if isinstance(question, YesNo):
            problem = _check_chance(answer)
        else:
            problem = _check_choice(question, answer)
        if problem:
            return problem
    return None


def _check_chance(answer: Any) -> str | None:  # noqa: ANN401 - unchecked until here
    if isinstance(answer, bool) or not isinstance(answer, int | float):
        return "answer-missing"
    # Written so that "not a number" fails too.
    return None if 0 <= answer <= 1 else "chance-out-of-range"


def _check_choice(question: Choice, answer: Any) -> str | None:  # noqa: ANN401
    if not isinstance(answer, Mapping):
        return "answer-missing"
    if set(answer) != set(question.options):
        return "wrong-options"
    problems = [problem for chance in answer.values() if (problem := _check_chance(chance))]
    if problems:
        return problems[0]
    if abs(sum(answer.values()) - 1) > ALLOWED_SUM_ERROR:
        return "chances-do-not-add-up"
    return None
