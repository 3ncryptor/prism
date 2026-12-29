"""Everything that belongs to one question while it is being answered."""

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from prism.assistant.labels import Labels
from prism.assistant.people import People
from prism.assistant.run_data import RunData
from prism.models.assistant import ChecklistChange, Table, ToolName

type Fields = dict[str, Any]


class ToolProblemError(Exception):
    """A wrong input. The message goes back to the model, so it can correct itself once."""

    def __init__(self, message: str, **more: object) -> None:
        super().__init__(message)
        self.result = {"error": message, **more}


class SameCallFailedError(Exception):
    """The model repeated a call that had already failed."""


@dataclass(frozen=True)
class ToolAnswer:
    """`result` is for the model, `table` for the officer if the answer can't be shown."""

    result: Fields
    table: Table | None = None
    changes: tuple[ChecklistChange, ...] = ()
    students_searched: int | None = None


@dataclass(frozen=True)
class ToolCall:
    tool: ToolName
    given: Fields
    answer: ToolAnswer
    is_ok: bool


@dataclass
class Session:
    """The server fills in the first three. The model has no way to change them."""

    run: RunData
    people: People
    labels: Labels
    on_step: Callable[[ToolName], None] = lambda _tool: None
    calls: list[ToolCall] = field(default_factory=list)
    prompt: str = ""  # the name of the instructions in use
    # Why no answer was shown: failed checks, or the type of an error. For logs and evaluations.
    problems: tuple[str, ...] = ()

    def record(self, call: ToolCall) -> None:
        repeats = [c for c in self.calls if not c.is_ok and _key(c) == _key(call)]
        self.calls.append(call)
        if repeats and not call.is_ok:
            raise SameCallFailedError


def _key(call: ToolCall) -> str:
    return json.dumps([call.tool, call.given], sort_keys=True, default=str)
