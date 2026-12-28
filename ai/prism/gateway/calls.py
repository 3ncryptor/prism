"""One request to a model, from permission to record: reserve, wait, send, retry, count, trace.

Spec: buildPlan.md sections 5.5, 15 and 19.1.
"""

import asyncio
import logging
import secrets
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any

from opentelemetry.trace import TracerProvider
from pymongo.errors import PyMongoError

from prism.gateway.errors import AiOff, ModelFailed, TryLater
from prism.gateway.faults import CAN_RECOVER, Fault, read_fault
from prism.gateway.quota import MAX_WAIT_S, Purpose, Quota, Size, Ticket
from prism.gateway.roles import Role
from prism.gateway.tracing import model_span
from prism.store.usage import Usage

TRIES = 3
REQUEST_S = 30
CALL_S = 45  # no try starts later than this plus one wait, so a job step of 60 s is enough

logger = logging.getLogger(__name__)
_random = secrets.SystemRandom()


@dataclass(frozen=True)
class Links:
    """What a call was for. IDs only."""

    resume_id: str | None = None
    run_id: str | None = None
    job_id: str | None = None


@dataclass(frozen=True)
class Facts:
    """What is recorded about a call. Nothing here may hold text from a document or a person."""

    role: Role
    prompt: str
    links: Links = field(default_factory=Links)
    purpose: Purpose = "run"
    repair: bool = False
    keep_trace: bool = False


@dataclass(frozen=True)
class Reply[T]:
    value: T
    size: Size
    model: str = ""
    problem: str | None = None  # the answer arrived but a check refused it


type Send[T] = Callable[[str], Awaitable[Reply[T]]]


class Calls:
    def __init__(
        self,
        *,
        quota: Quota,
        store: Usage,
        traces: TracerProvider,
        on: bool,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._quota = quota
        self._store = store
        self._traces = traces
        self._on = on
        self._sleep = sleep

    def check_on(self) -> None:
        if not self._on:
            raise AiOff

    async def send[T](
        self, facts: Facts, models: Sequence[str], size: Size, send: Send[T]
    ) -> Reply[T]:
        """Try the first model, then its fallbacks. A fallback without a limit is left out."""
        self.check_on()
        usable = [models[0], *(name for name in models[1:] if self._quota.has_limit(name))]
        errors: list[TryLater | ModelFailed] = []
        deadline = time.monotonic() + CALL_S
        for model in usable:
            if time.monotonic() >= deadline:
                break
            try:
                return await self._send_to(model, facts, size, send, deadline)
            except TryLater as error:
                errors.append(error)
            except ModelFailed as error:
                if error.reason not in CAN_RECOVER:
                    raise
                errors.append(error)
        # The role's own model decides what the caller is told.
        raise errors[0]

    async def _send_to[T](
        self, model: str, facts: Facts, size: Size, send: Send[T], deadline: float
    ) -> Reply[T]:
        for attempt in range(1, TRIES + 1):
            ticket = await self._admit(model, facts, size)
            left = min(REQUEST_S, deadline - time.monotonic())
            outcome = await self._once(model, facts, ticket, send, max(left, 0))
            if isinstance(outcome, Reply):
                return outcome
            await self._after(outcome, model, attempt, deadline)
        raise AssertionError("the last attempt returns or raises")

    async def _admit(self, model: str, facts: Facts, size: Size) -> Ticket:
        try:
            ticket = await asyncio.to_thread(
                self._quota.reserve, facts.role, facts.purpose, model, size
            )
        except TryLater as error:
            await self.note(facts, model, error.reason)
            raise
        if ticket.wait_s <= 0:
            return ticket
        await self._sleep(ticket.wait_s)
        # Another process may have been told to stop while we waited.
        paused = await asyncio.to_thread(self._quota.paused_for, model)
        if paused > 0:
            await asyncio.to_thread(self._quota.cancel, ticket)
            await self.note(facts, model, "busy")
            raise self._quota.busy(model, paused)
        return ticket

    async def _once[T](
        self, model: str, facts: Facts, ticket: Ticket, send: Send[T], limit_s: float
    ) -> Reply[T] | Fault:
        start = time.perf_counter()
        reply, fault = None, None
        with model_span(self._traces, facts.role.value, _span_facts(facts, model)) as span:
            try:
                async with asyncio.timeout(limit_s):
                    reply = await send(model)
            except asyncio.CancelledError:
                self._write(facts, model, "cancelled", start=start)
                raise
            except Exception as error:  # noqa: BLE001 - every kind becomes a Fault without text
                fault = read_fault(error)
            result = fault.kind if fault else (reply.problem or "ok")
            span.set_attribute("prism.result", result)
            if reply:
                span.set_attribute("gen_ai.usage.input_tokens", reply.size.tokens_in)
                span.set_attribute("gen_ai.usage.output_tokens", reply.size.tokens_out)
            if result != "ok":
                span.set_attribute("prism.keep", True)
        size = reply.size if reply else None
        if size:
            await self._safely(self._quota.settle, ticket, size)
        await asyncio.to_thread(self._write, facts, model, result, start=start, size=size)
        return fault or reply

    async def _after(self, fault: Fault, model: str, attempt: int, deadline: float) -> None:
        """Wait for the next try, or raise when there is none."""
        left = deadline - time.monotonic()
        if fault.kind == "rate-limited":
            seconds = await asyncio.to_thread(self._quota.pause, model, fault.retry_after)
            if seconds > min(MAX_WAIT_S, left) or attempt == TRIES:
                raise self._quota.busy(model, seconds)
            return  # the next reservation waits for the end of the pause
        delay = _random.uniform(0.5, 1) * 2 ** (attempt - 1)
        if fault.kind not in CAN_RECOVER or attempt == TRIES or delay >= left:
            raise ModelFailed(fault.kind, model)
        await self._sleep(delay)

    async def note(self, facts: Facts, model: str, result: str, *, cached: bool = False) -> None:
        """Record something that used no request: a refusal, a saved answer, a wrong answer."""
        await asyncio.to_thread(self._write, facts, model, result, cached=cached)

    async def _safely(self, write: Callable[..., None], *args: Any) -> None:  # noqa: ANN401
        await asyncio.to_thread(self.write_safely, write, *args)

    def _write(
        self,
        facts: Facts,
        model: str,
        result: str,
        *,
        start: float | None = None,
        size: Size | None = None,
        cached: bool = False,
    ) -> None:
        links = asdict(facts.links)
        self.write_safely(
            self._store.record_call,
            {
                "role": facts.role.value,
                "model": model,
                "prompt": facts.prompt,
                "purpose": facts.purpose,
                "repair": facts.repair,
                "result": result,
                "cached": cached,
                "requests": 0 if start is None else 1,
                "tokensIn": size.tokens_in if size else 0,
                "tokensOut": size.tokens_out if size else 0,
                "ms": 0 if start is None else round((time.perf_counter() - start) * 1000),
                "resumeId": links["resume_id"],
                "runId": links["run_id"],
                "jobId": links["job_id"],
                "createdAt": datetime.now(UTC),
            },
        )

    @staticmethod
    def write_safely(write: Callable[..., None], *args: Any) -> None:  # noqa: ANN401
        """An answer already paid for is not lost because a record could not be saved."""
        try:
            write(*args)
        except PyMongoError as error:
            # The type only: a driver message can contain the server address.
            logger.error("AI usage was not saved: %s", type(error).__name__)


def _span_facts(facts: Facts, model: str) -> dict[str, str | bool]:
    links = {f"prism.{name}": value for name, value in asdict(facts.links).items() if value}
    return {
        "langfuse.observation.type": "generation",
        "gen_ai.request.model": model,
        "prism.prompt": facts.prompt,
        "prism.repair": facts.repair,
        "prism.keep": facts.keep_trace,
        **links,
    }
