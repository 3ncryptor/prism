"""Look inside an agent's messages before they are sent."""

from collections.abc import Iterator, Mapping, Sequence

from pydantic_ai.messages import ModelMessage, ModelMessagesTypeAdapter, ModelResponse

from prism.gateway.errors import Refused
from prism.gateway.guardrails import texts_in

MAX_STEPS = 6
# Written by the libraries, not by people. IDs may look like phone numbers.
NOT_TEXT = {
    *("timestamp", "run_id", "conversation_id", "tool_call_id", "id", "signature", "usage"),
    *("provider_name", "provider_details", "provider_url", "provider_response_id", "model_name"),
}
FILE_FIELDS = {"media_type", "file_id"}


def texts_in_messages(messages: Sequence[ModelMessage]) -> Iterator[str]:
    """All text, whatever kind of part it is in, so a new kind of part is checked too."""
    yield from _texts(ModelMessagesTypeAdapter.dump_python(list(messages), mode="json"))


def _texts(value: object) -> Iterator[str]:
    if isinstance(value, Mapping):
        if FILE_FIELDS & set(value):
            raise Refused("file")  # its content can't be checked for personal details
        for key, item in value.items():
            if key not in NOT_TEXT:
                yield from _texts(item)
    elif isinstance(value, list):
        for item in value:
            yield from _texts(item)
    else:
        yield from texts_in(value)


def answers_in_run(messages: Sequence[ModelMessage]) -> int:
    """How many times the model has answered since the last question."""
    run = messages[-1].run_id
    return sum(isinstance(message, ModelResponse) and message.run_id == run for message in messages)


def model_in_use(messages: Sequence[ModelMessage], candidates: Sequence[str]) -> tuple[str, ...]:
    """A conversation stays on the model that started it. Only a first request may fall back."""
    for message in reversed(messages):
        if isinstance(message, ModelResponse):
            # Google may add a version to the name.
            name = message.model_name or ""
            return tuple(model for model in candidates if name.startswith(model))[:1] or (
                candidates[0],
            )
    return tuple(candidates)
