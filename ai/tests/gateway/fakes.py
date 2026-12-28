"""Stand-ins for the database and Google. Texts in tests are made up."""

from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import BaseModel
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models import Model
from pydantic_ai.models.function import AgentInfo, FunctionModel

from prism.gateway.calls import Links
from prism.gateway.client import RawDecision
from prism.gateway.guardrails import Choice, YesNo
from prism.gateway.prompt_files import Prompt
from prism.gateway.quota import ModelLimits, Quota
from prism.gateway.roles import Models
from prism.gateway.service import Gateway
from prism.store.usage import DayCaps, Slot

NOW = datetime(2026, 12, 28, 18, 0, tzinfo=UTC)
JUDGE, EXTRACT, ASSIST = "gemini-decision-2", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"


class MemoryStore:
    """The same behaviour as UsageStore for one thread. Races are tested on real MongoDB."""

    def __init__(self) -> None:
        self.used: dict[tuple[str, str, str], list[int]] = {}
        self.busy_until: dict[str, float] = {}
        self.paused_until: dict[str, float] = {}
        self.time = 0.0
        self.calls: list[dict[str, Any]] = []
        self.answers: dict[str, dict[str, Any]] = {}

    def reserve_day(self, model: str, day: str, share: str, tokens: int, caps: DayCaps) -> bool:
        total = self.used.setdefault((model, day, "all"), [0, 0])
        part = self.used.setdefault((model, day, share), [0, 0])
        fits = total[0] < caps.requests and part[0] < caps.share_requests
        if caps.tokens is not None:
            fits = fits and total[1] + tokens <= caps.tokens
        if caps.share_tokens is not None:
            fits = fits and part[1] + tokens <= caps.share_tokens
        if fits:
            self.adjust_day(model, day, share, requests=1, tokens=tokens)
        return fits

    def adjust_day(self, model: str, day: str, share: str, *, requests: int, tokens: int) -> None:
        for name in ("all", share):
            counts = self.used[(model, day, name)]
            counts[0] += requests
            counts[1] += tokens

    def take_slot(self, model: str, interval_ms: int, max_wait_ms: int) -> Slot:
        start = max(self.time, self.busy_until.get(model, 0.0), self.paused_until.get(model, 0.0))
        wait = start - self.time
        if wait * 1000 > max_wait_ms:
            return Slot(taken=False, wait_s=wait)
        self.busy_until[model] = start + interval_ms / 1000
        return Slot(taken=True, wait_s=wait)

    def shift_slot(self, model: str, delta_ms: int) -> None:
        self.busy_until[model] = self.busy_until.get(model, 0.0) + delta_ms / 1000

    def pause(self, model: str, seconds: float) -> None:
        self.paused_until[model] = max(self.paused_until.get(model, 0.0), self.time + seconds)

    def paused_for(self, model: str) -> float:
        return max(0.0, self.paused_until.get(model, 0.0) - self.time)

    def record_call(self, call: dict[str, Any]) -> None:
        self.calls.append(call)

    def find_answer(self, key: str) -> Any:
        found = self.answers.get(key)
        return found["value"] if found else None

    def save_answer(self, key: str, answer: dict[str, Any]) -> None:
        self.answers.setdefault(key, answer)


type Decide = Callable[[str, dict[str, Any]], RawDecision]
type Write = Callable[[list[ModelMessage], AgentInfo], ModelResponse]


@dataclass
class FakeProvider:
    """Answers from a list of steps. An exception in the list is raised."""

    decisions: list[RawDecision | Exception] = field(default_factory=list)
    replies: list[ModelResponse | Exception | Write] = field(default_factory=list)
    asked: list[tuple[str, Any]] = field(default_factory=list)

    async def decide(self, model: str, text: str, questions: dict[str, Any]) -> RawDecision:
        self.asked.append((model, text))
        step = self.decisions.pop(0)
        if isinstance(step, Exception):
            raise step
        return step

    @asynccontextmanager
    async def open_model(self, model: str) -> AsyncIterator[Model]:
        def answer(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
            self.asked.append((model, messages))
            step = self.replies.pop(0)
            if isinstance(step, Exception):
                raise step
            return step(messages, info) if callable(step) else step

        yield FunctionModel(answer, model_name=model)


@dataclass
class Rig:
    gateway: Gateway
    provider: FakeProvider
    store: MemoryStore
    exporter: InMemorySpanExporter
    sleeps: list[float]

    def trace_text(self) -> str:
        return "".join(span.to_json() for span in self.exporter.get_finished_spans())

    def results(self) -> list[str]:
        return [call["result"] for call in self.store.calls]


LIMITS = ModelLimits(
    requestsPerMinute=600, tokensPerMinute=500_000, requestsPerDay=100, tokensPerDay=None
)


def make_rig(
    *,
    provider: FakeProvider | None = None,
    limits: dict[str, ModelLimits] | None = None,
    models: Iterable[str] = (JUDGE, EXTRACT, ASSIST),
    on: bool = True,
) -> Rig:
    store, sleeps, exporter = MemoryStore(), [], InMemorySpanExporter()
    traces = TracerProvider()
    traces.add_span_processor(SimpleSpanProcessor(exporter))
    provider = provider or FakeProvider()

    async def sleep(seconds: float) -> None:
        sleeps.append(seconds)
        store.time += seconds

    quota = Quota(
        store=store,
        limits=limits if limits is not None else dict.fromkeys(models, LIMITS),
        models=Models(),
        now=lambda: NOW,
    )
    gateway = Gateway(
        quota=quota,
        store=store,
        provider=provider,
        traces=traces,
        on=on,
        sleep=sleep,
    )
    return Rig(gateway, provider, store, exporter, sleeps)


class HttpError(Exception):
    """Shaped like the errors of google-genai: the message repeats what was sent."""

    def __init__(self, status: int, body: str = "", headers: dict[str, str] | None = None) -> None:
        super().__init__(f"API error: {body}")
        self.status_code = status
        self.body = body
        self.headers = headers or {}


PROMPT = Prompt(name="demo.v1", text="List the skills.", sha="abc")
QUESTIONS = {"r1": Choice("Which?", {"a_used": "did", "b_not": "did not"}), "flag": YesNo("Order?")}
DATA = [{"id": "e1", "text": "Built an order page"}]
GOOD = RawDecision(answers={"r1": {"a_used": 0.9, "b_not": 0.1}, "flag": 0.02}, tokens_in=30)
SHORT = RawDecision(answers={"flag": 0.02}, tokens_in=30)


class Draft(BaseModel):
    count: int


def draft(count: Any) -> ModelResponse:
    return ModelResponse(parts=[ToolCallPart("final_result", {"count": count})])


def decide(rig: Rig, **changes: Any) -> Any:
    options = {"names": ["Asha Verma"], "links": Links(resume_id="r-1", run_id="run-1")}
    return rig.gateway.decide(PROMPT, DATA, QUESTIONS, **{**options, **changes})


def extract(rig: Rig, **changes: Any) -> Any:
    return rig.gateway.extract(PROMPT, {"jd": "Needs SQL"}, Draft, **{"names": [], **changes})
