"""An assistant for tests of the web app: the real endpoint and tools, with a pretended model.

It looks up S1 and says what the first proof shows. "busy" in the question gives an error instead.
"""

from typing import Any

from pydantic_ai.messages import ModelMessage, ModelResponse, ToolReturnPart
from pydantic_ai.models.function import AgentInfo

import prism.api.assistant as api
from prism.gateway.client import RawDecision
from tests.gateway.fakes import FakeProvider, HttpError, make_rig
from tests.test_assistant_loop import GOOD_GRADES, say, use


class _Replies(list[Any]):
    """Never runs out."""

    def pop(self, _index: int = -1) -> Any:  # noqa: ANN401
        return self[0]


def _reply(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
    if "busy" in str(messages):
        raise HttpError(503)
    if not any(isinstance(part, ToolReturnPart) for part in messages[-1].parts):
        return use("getResult", student="S1")
    return say("S1 built the order page [p1].")


def switch_on() -> None:
    decisions: list[RawDecision | Exception] = _Replies([GOOD_GRADES])
    rig = make_rig(provider=FakeProvider(decisions, _Replies([_reply])))
    api.get_gateway = lambda: rig.gateway
