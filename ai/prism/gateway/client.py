"""The only place that calls a text model. Features use service.py.

Spec: buildPlan.md section 15.
"""

import os
from collections.abc import AsyncIterator, Sequence
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass, replace
from typing import Any, Protocol

# Set before the import: the package would print a banner and ask the internet for updates.
os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")
os.environ.setdefault("PYDANTIC_AI_NO_VERSION_CHECK", "1")

from google import genai  # noqa: E402
from google.genai.types import HttpOptions, HttpRetryOptions  # noqa: E402
from pydantic_ai.messages import BinaryContent, ModelMessage, ModelResponse  # noqa: E402
from pydantic_ai.models import Model, ModelRequestParameters  # noqa: E402
from pydantic_ai.models.google import GoogleModel  # noqa: E402
from pydantic_ai.providers.google import GoogleProvider  # noqa: E402
from pydantic_ai.settings import ModelSettings  # noqa: E402

from prism.gateway.calls import Calls, Facts, Reply  # noqa: E402
from prism.gateway.conversation import (  # noqa: E402
    MAX_STEPS,
    answers_in_run,
    model_in_use,
    texts_in_messages,
    without_file,
)
from prism.gateway.errors import Refused  # noqa: E402
from prism.gateway.guardrails import Answers, check_outgoing  # noqa: E402
from prism.gateway.quota import Size  # noqa: E402
from prism.gateway.roles import Role  # noqa: E402

MAX_OUTPUT_TOKENS = 6_000
# Google counts a PDF by its pages. A JD has at most 10, so this is a high guess.
JD_FILE_TOKENS = 6_000
SETTINGS = ModelSettings(temperature=0, max_tokens=MAX_OUTPUT_TOKENS)


@dataclass(frozen=True)
class RawDecision:
    """A decision before it is checked."""

    answers: Answers
    tokens_in: int = 0
    tokens_out: int = 0


class Provider(Protocol):
    async def decide(self, model: str, text: str, questions: dict[str, Any]) -> RawDecision: ...
    def open_model(self, model: str) -> AbstractAsyncContextManager[Model]: ...


class Gemini:
    def __init__(self, key: str) -> None:
        self._key = key

    @asynccontextmanager
    async def _open(self) -> AsyncIterator[genai.Client]:
        # Decisions exist only on v1beta. One attempt: the client's own retries would not be
        # counted. A new client for each request, because it belongs to one event loop.
        options = HttpOptions(api_version="v1beta", retry_options=HttpRetryOptions(attempts=1))
        client = genai.Client(api_key=self._key, http_options=options)
        try:
            yield client
        finally:
            await client.aio.aclose()
            client.close()

    async def decide(self, model: str, text: str, questions: dict[str, Any]) -> RawDecision:
        async with self._open() as client:
            response = await client.aio.decisions.create(
                model=model, input=text, questions=questions
            )
        answers = {
            name: getattr(answer, "probabilities", None) or getattr(answer, "noul", None)
            for name, answer in (response.answers or {}).items()
        }
        usage = response.usage
        return RawDecision(
            answers=answers,
            tokens_in=(usage and usage.total_input_tokens) or 0,
            tokens_out=(usage and usage.total_output_tokens) or 0,
        )

    @asynccontextmanager
    async def open_model(self, model: str) -> AsyncIterator[Model]:
        async with self._open() as client:
            yield GoogleModel(model, provider=GoogleProvider(client=client))


class GuardedModel(Model):
    """What agents get instead of a real model. Each step passes the checks and the limits.

    It has no streaming, batch or other way out: the base class refuses those.
    """

    def __init__(
        self,
        calls: Calls,
        provider: Provider,
        facts: Facts,
        candidates: Sequence[str],
        names: Sequence[str],
        jd_file: BinaryContent | None = None,
    ) -> None:
        super().__init__(profile=GoogleProvider.model_profile(candidates[0]))
        self._calls = calls
        self._source = provider
        self._facts = facts
        self._candidates = candidates
        self._names = names
        self._jd_file = jd_file  # the only file that may pass (service.py checks what it is)
        self.last_model = candidates[0]

    @property
    def model_name(self) -> str:
        return self._candidates[0]

    @property
    def system(self) -> str:
        return "google"

    async def request(
        self,
        messages: list[ModelMessage],
        model_settings: ModelSettings | None,
        model_request_parameters: ModelRequestParameters,
    ) -> ModelResponse:
        self._calls.check_on()
        step = answers_in_run(messages)
        facts = replace(self._facts, repair=self._facts.role is Role.EXTRACT and step > 0)
        models = model_in_use(messages, self._candidates)
        try:
            if step >= MAX_STEPS:
                raise Refused("too-many-steps")
            file = self._jd_file
            to_check = without_file(messages, file) if file else messages
            tokens = check_outgoing(facts.role, texts_in_messages(to_check), self._names)
            tokens += JD_FILE_TOKENS if file else 0
        except Refused as refused:
            await self._calls.note(facts, models[0], refused.reason)
            raise
        settings = ModelSettings(**{**(model_settings or {}), **SETTINGS})

        async def send(model: str) -> Reply[ModelResponse]:
            async with self._source.open_model(model) as inner:
                answer = await inner.request(messages, settings, model_request_parameters)
            size = Size(answer.usage.input_tokens, answer.usage.output_tokens)
            return Reply(answer, size, model)

        reply = await self._calls.send(facts, models, Size(tokens, MAX_OUTPUT_TOKENS), send)
        self.last_model = reply.model
        return reply.value
