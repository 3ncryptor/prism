"""What the rest of Prism uses to ask an AI model. Spec: buildPlan.md section 15.

    gateway = get_gateway()
    gateway.decide(prompt, entries, questions, names=[student_name])  # fixed choices
    gateway.extract(prompt, {"jd": text}, Draft, names=[])            # typed answer
    gateway.extract_jd_file(prompt, file, Draft, names=[])            # a scanned JD, never a resume
    gateway.assist_agent(prompt, names=[], tools=[...])               # agent with tools

`names` is required so that no caller forgets it: the names that must not leave, or [] when the
text is not about a person. Every error is one of errors.py and holds no text.
"""

import asyncio
import os
from collections.abc import Awaitable, Callable, Mapping, Sequence
from datetime import UTC, datetime
from functools import lru_cache
from hashlib import sha256
from typing import Any, Unpack

from opentelemetry.trace import TracerProvider
from pydantic import BaseModel

from prism.gateway.cache import cache_key, questions_json
from prism.gateway.calls import Calls, Facts, Links, Reply
from prism.gateway.client import Gemini, GuardedModel, Provider
from prism.gateway.errors import BadAnswer, GatewayError, ModelFailed, Refused, SettingMissing
from prism.gateway.export import make_traces
from prism.gateway.guardrails import (
    Answers,
    Question,
    build_input,
    check_outgoing,
    texts_in,
)
from prism.gateway.prompt_files import Prompt
from prism.gateway.quota import Quota, Size, parse_limits
from prism.gateway.results import (
    DecideOptions,
    Decision,
    Extracted,
    ExtractOptions,
    facts_of,
    problem_in,
    read_saved,
    to_decision,
)
from prism.gateway.roles import Models, Role, is_on
from prism.gateway.tracing import private_settings
from prism.store.database import get_database
from prism.store.files import StoredFile
from prism.store.usage import Usage, UsageStore

# isort: split
from pydantic_ai import Agent, ModelRetry
from pydantic_ai.exceptions import UnexpectedModelBehavior
from pydantic_ai.messages import BinaryContent

DECISION_TOKENS = 20  # reserved per question for the answer
READING_TRIES = 2
EXTRACT_S = 55  # the answer and its repair together. A job step may take 60 s


class Gateway:
    def __init__(
        self,
        *,
        quota: Quota,
        store: Usage,
        provider: Provider,
        traces: TracerProvider,
        on: bool = True,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._models = quota.models
        self._store = store
        self._provider = provider
        self._traces = traces
        self._calls = Calls(quota=quota, store=store, traces=traces, on=on, sleep=sleep)

    def check_on(self) -> None:
        """Raises AiOff when AI_MODE is off, so a run can skip reading from the start."""
        self._calls.check_on()

    def decide(
        self,
        prompt: Prompt,
        data: object,
        questions: Mapping[str, Question],
        **options: Unpack[DecideOptions],
    ) -> Decision:
        """`adecide` for code that is not async, such as a job."""
        return asyncio.run(self.adecide(prompt, data, questions, **options))

    def extract[T: BaseModel](
        self,
        prompt: Prompt,
        data: object,
        output_type: type[T],
        **options: Unpack[ExtractOptions[T]],
    ) -> Extracted[T]:
        """`aextract` for code that is not async, such as a job."""
        return asyncio.run(self.aextract(prompt, data, output_type, **options))

    def extract_jd_file[T: BaseModel](
        self,
        prompt: Prompt,
        file: StoredFile,
        output_type: type[T],
        **options: Unpack[ExtractOptions[T]],
    ) -> Extracted[T]:
        """`aextract_jd_file` for code that is not async, such as a job."""
        return asyncio.run(self.aextract_jd_file(prompt, file, output_type, **options))

    async def adecide(
        self,
        prompt: Prompt,
        data: object,
        questions: Mapping[str, Question],
        **options: Unpack[DecideOptions],
    ) -> Decision:
        """Ask the judge closed questions about `data`. `questions` were written from `prompt`,
        whose name and hash are recorded."""
        facts = facts_of(Role.JUDGE, prompt, options)
        model = self._models.judge
        asked = questions_json(questions)
        text, tokens = await self._prepare(facts, model, data, texts_in(asked), options["names"])
        key = cache_key(facts.role, model, prompt, text, asked)
        check = options.get("check")

        saved = None if options.get("fresh") else await self._find(key)
        if isinstance(saved, dict) and not problem_in(questions, saved, model, check):
            await self._calls.note(facts, model, "ok", cached=True)
            return to_decision(questions, saved, model, cached=True)

        async def send(name: str) -> Reply[Answers]:
            raw = await self._provider.decide(name, text, asked)
            problem = problem_in(questions, raw.answers, model, check)
            return Reply(raw.answers, Size(raw.tokens_in, raw.tokens_out), name, problem)

        size = Size(tokens, DECISION_TOKENS * len(questions))
        for _ in range(READING_TRIES):
            reply = await self._calls.send(facts, (model,), size, send)
            if reply.problem is None:
                await self._save(key, facts, model, reply.value)
                return to_decision(questions, reply.value, model, cached=False)
        raise BadAnswer(reply.problem, model)

    async def aextract[T: BaseModel](
        self,
        prompt: Prompt,
        data: object,
        output_type: type[T],
        **options: Unpack[ExtractOptions[T]],
    ) -> Extracted[T]:
        """Get a typed answer. `prompt` is the system instruction, `data` the user message."""
        facts = facts_of(Role.EXTRACT, prompt, options)
        home = self._models.home(Role.EXTRACT)
        text, _ = await self._prepare(facts, home, data, [prompt.text], options["names"])
        return await self._extract(facts, prompt, text, None, output_type, options)

    async def aextract_jd_file[T: BaseModel](
        self,
        prompt: Prompt,
        file: StoredFile,
        output_type: type[T],
        **options: Unpack[ExtractOptions[T]],
    ) -> Extracted[T]:
        """The only way a file reaches a model: a scanned JD (D47). What is inside a file can't be
        checked for personal details, so anything not stored as a JD is refused."""
        facts = facts_of(Role.EXTRACT, prompt, options)
        home = self._models.home(Role.EXTRACT)
        self.check_on()
        if file.kind != "JD" or facts.links.resume_id is not None:
            await self._calls.note(facts, home, "file")
            raise Refused("file")
        about = {"pdf": sha256(file.data).hexdigest()}
        text, _ = await self._prepare(facts, home, about, [prompt.text], options["names"])
        pdf = BinaryContent(data=file.data, media_type="application/pdf")
        return await self._extract(facts, prompt, text, pdf, output_type, options)

    async def _extract[T: BaseModel](
        self,
        facts: Facts,
        prompt: Prompt,
        text: str,
        pdf: BinaryContent | None,
        output_type: type[T],
        options: ExtractOptions[T],
    ) -> Extracted[T]:
        """`text` names the input in the cache, and is the user message unless there is a PDF."""
        candidates, names = self._models.candidates(Role.EXTRACT), options["names"]
        home, check = candidates[0], options.get("check")
        schema = output_type.model_json_schema()

        saved = await self._find(cache_key(facts.role, home, prompt, text, schema))
        value = read_saved(output_type, saved)
        if value is not None and not (check and check(value)):
            await self._calls.note(facts, home, "ok", cached=True)
            return Extracted(value, home, cached=True)

        model = GuardedModel(self._calls, self._provider, facts, candidates, names, pdf)
        message = [pdf] if pdf else text
        value = await self._run_extract(model, facts, prompt, message, output_type, check)
        used = model.last_model
        key = cache_key(facts.role, used, prompt, text, schema)
        await self._save(key, facts, used, value.model_dump(mode="json"))
        return Extracted(value, used, cached=False)

    async def _run_extract[T: BaseModel](
        self,
        model: GuardedModel,
        facts: Facts,
        prompt: Prompt,
        message: str | list[BinaryContent],
        output_type: type[T],
        check: Callable[[T], str | None] | None,
    ) -> T:
        # retries=1 is the one repair: the model gets the validation error and answers again.
        agent = Agent(model, output_type=output_type, instructions=prompt.text, retries=1)

        @agent.output_validator
        def run_check(value: T) -> T:
            problem = check(value) if check else None
            if problem:
                raise ModelRetry(problem)
            return value

        try:
            async with asyncio.timeout(EXTRACT_S):
                return (await agent.run(message)).output
        except GatewayError:
            raise
        except TimeoutError:
            failure: GatewayError = ModelFailed("timeout", model.last_model)
        except UnexpectedModelBehavior:
            failure = BadAnswer("bad-answer", model.last_model)
        except Exception as error:  # noqa: BLE001 - its message may repeat our text
            failure = ModelFailed(f"unexpected-{type(error).__name__}", model.last_model)
        result = "bad-answer" if isinstance(failure, BadAnswer) else failure.reason
        await self._calls.note(facts, model.last_model, result)
        # Raised out here so that the original error is not attached to it.
        raise failure

    def assist_agent[Deps, Out](
        self,
        prompt: Prompt,
        *,
        names: Sequence[str],
        tools: Sequence[Callable[..., Any]] = (),
        deps_type: type[Deps] | None = None,
        output_type: type[Out] = str,
        links: Links | None = None,
    ) -> Agent[Deps, Out]:
        """An agent for one conversation. Every step is checked, counted and recorded, and it
        stops after 6. Feature 6.2 adds the question limit and the checks of the answer.

        Errors from the agent loop itself come from pydantic_ai and may hold text: log their type
        only."""
        facts = Facts(Role.ASSIST, prompt.name, links or Links())
        candidates = self._models.candidates(Role.ASSIST)
        agent = Agent(
            GuardedModel(self._calls, self._provider, facts, candidates, names),
            name="assist",
            instructions=prompt.text,
            tools=tools,
            deps_type=deps_type or type(None),
            output_type=output_type,
            retries=1,
        )
        agent.instrument = private_settings(self._traces)
        return agent

    async def _prepare(
        self, facts: Facts, model: str, data: object, more: Sequence[str], names: Sequence[str]
    ) -> tuple[str, int]:
        """The checks before a call. A refusal is recorded by its reason."""
        self.check_on()
        try:
            text = build_input(data, hide_brackets=facts.role is Role.JUDGE)
            tokens = check_outgoing(facts.role, [*texts_in(data), *more], names)
        except Refused as refused:
            await self._calls.note(facts, model, refused.reason)
            raise
        return text, tokens

    async def _find(self, key: str) -> object:
        return await asyncio.to_thread(self._store.find_answer, key)

    async def _save(self, key: str, facts: Facts, model: str, value: object) -> None:
        answer = {
            "role": facts.role.value,
            "model": model,
            "prompt": facts.prompt,
            "value": value,
            "resumeId": facts.links.resume_id,
            "createdAt": datetime.now(UTC),
        }
        await asyncio.to_thread(Calls.write_safely, self._store.save_answer, key, answer)


def make_gateway(env: Mapping[str, str], store: Usage) -> Gateway:
    on = is_on(env)
    key = env.get("GEMINI_API_KEY")
    if on and not key:
        raise SettingMissing("GEMINI_API_KEY is missing. Set AI_MODE=off to work without AI")
    quota = Quota(
        store=store,
        limits=parse_limits(env.get("AI_LIMITS")),
        models=Models.from_env(env),
        now=lambda: datetime.now(UTC),
    )
    return Gateway(
        quota=quota, store=store, provider=Gemini(key or ""), traces=make_traces(env), on=on
    )


@lru_cache(maxsize=1)
def get_gateway() -> Gateway:
    """One per process. Settings are read once, so a change needs a restart."""
    store = UsageStore(get_database())
    store.ensure_indexes()
    return make_gateway(os.environ, store)
