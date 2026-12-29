"""Daily and per-minute limits, shared by every process. Spec: buildPlan.md section 15."""

import json
import math
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, PositiveInt, TypeAdapter, ValidationError
from pydantic.alias_generators import to_camel

from prism.gateway.errors import ModelBusy, QuotaReached, Refused, SettingMissing
from prism.gateway.roles import Models, Role
from prism.store.usage import DayCaps, Usage

GOOGLE_DAY = ZoneInfo("America/Los_Angeles")
OUR_PART = 0.8  # of Google's limit, so we stop first
RUN_PART = 0.8  # of the judge's day. The rest waits for new uploads
GUEST_PART = 0.5  # of another role's model, when a role falls back to it
MAX_WAIT_S = 10  # a longer wait goes back to the job queue
MINUTE_MS = 60_000

type Purpose = Literal["run", "upload"]


class ModelLimits(BaseModel):
    """Google's own numbers for one model. Our 80% is taken here in code, not by the owner."""

    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", frozen=True)

    requests_per_minute: PositiveInt
    tokens_per_minute: PositiveInt
    requests_per_day: PositiveInt
    # Write null when Google states no daily token limit. Leaving it out is an error.
    tokens_per_day: PositiveInt | None = Field(...)


def parse_limits(raw: str | None) -> dict[str, ModelLimits]:
    """Read AI_LIMITS: {"gemini-decision-2": {"requestsPerMinute": 200, ...}}. No default."""
    if not raw:
        return {}
    try:
        return TypeAdapter(dict[str, ModelLimits]).validate_python(json.loads(raw))
    except (json.JSONDecodeError, ValidationError) as error:
        raise SettingMissing(
            "AI_LIMITS must be JSON with requestsPerMinute, tokensPerMinute, requestsPerDay "
            "and tokensPerDay (a number or null) for each model"
        ) from error


@dataclass(frozen=True)
class Size:
    tokens_in: int
    tokens_out: int = 0

    @property
    def total(self) -> int:
        return self.tokens_in + self.tokens_out


@dataclass(frozen=True)
class Ticket:
    """Permission for one request, `wait_s` from now."""

    model: str
    day: str
    share: str
    size: Size
    wait_s: float


def pacific_day(now: datetime) -> str:
    return now.astimezone(GOOGLE_DAY).date().isoformat()


def next_reset(now: datetime) -> datetime:
    tomorrow = now.astimezone(GOOGLE_DAY).date() + timedelta(days=1)
    return datetime.combine(tomorrow, time(), GOOGLE_DAY).astimezone(UTC)


def until_reset(now: datetime) -> timedelta:
    return next_reset(now) - now


class Quota:
    def __init__(
        self,
        *,
        store: Usage,
        limits: Mapping[str, ModelLimits],
        models: Models,
        now: Callable[[], datetime],
    ) -> None:
        self._store = store
        self._limits = limits
        self._now = now
        self.models = models

    def has_limit(self, model: str) -> bool:
        return model in self._limits

    def reserve(self, role: Role, purpose: Purpose, model: str, size: Size) -> Ticket:
        """Take one request and its likely tokens, or raise and take nothing."""
        limits = self._limits.get(model)
        if limits is None:
            raise SettingMissing(f"AI_LIMITS has no limit for {model}, so it is not called")
        per_minute = _part(limits.tokens_per_minute, OUR_PART)
        share, part = self._share(role, purpose, model)
        caps = _day_caps(limits, part)
        if size.tokens_in > per_minute or (
            caps.share_tokens is not None and size.total > caps.share_tokens
        ):
            raise Refused("too-large")

        day = pacific_day(self._now())
        if not self._store.reserve_day(model, day, share, size.total, caps):
            raise QuotaReached("daily-limit", model, next_reset(self._now()))
        slot = self._store.take_slot(model, self._interval_ms(limits, size), MAX_WAIT_S * 1000)
        ticket = Ticket(model, day, share, size, slot.wait_s)
        if not slot.taken:
            self._give_back_day(ticket)
            raise self.busy(model, slot.wait_s)
        return ticket

    def settle(self, ticket: Ticket, real: Size) -> None:
        """Replace the guess with the size the provider reported."""
        self._store.adjust_day(
            ticket.model,
            ticket.day,
            ticket.share,
            requests=0,
            tokens=real.total - ticket.size.total,
        )
        limits = self._limits[ticket.model]
        change = self._interval_ms(limits, real) - self._interval_ms(limits, ticket.size)
        if change:
            self._store.shift_slot(ticket.model, change)

    def cancel(self, ticket: Ticket) -> None:
        """For a request that was never sent."""
        self._give_back_day(ticket)
        self._store.shift_slot(
            ticket.model, -self._interval_ms(self._limits[ticket.model], ticket.size)
        )

    def pause(self, model: str, seconds: float | None) -> float:
        """After a 429. None means until the daily reset. Returns the length."""
        length = until_reset(self._now()).total_seconds() if seconds is None else seconds
        self._store.pause(model, length)
        return length

    def paused_for(self, model: str) -> float:
        return self._store.paused_for(model)

    def busy(self, model: str, seconds: float) -> ModelBusy:
        return ModelBusy("busy", model, self._now() + timedelta(seconds=seconds))

    def _give_back_day(self, ticket: Ticket) -> None:
        self._store.adjust_day(
            ticket.model, ticket.day, ticket.share, requests=-1, tokens=-ticket.size.total
        )

    def _share(self, role: Role, purpose: Purpose, model: str) -> tuple[str, float]:
        """The name of the count this call goes to, and how much of the day it may use."""
        if role is Role.JUDGE:
            return ("upload", 1.0) if purpose == "upload" else ("run", RUN_PART)
        # Both writing roles may be set to the same model. JD drafts matter more than questions.
        owner = Role.EXTRACT if model == self.models.home(Role.EXTRACT) else Role.ASSIST
        return role.value, 1.0 if role is owner else GUEST_PART

    @staticmethod
    def _interval_ms(limits: ModelLimits, size: Size) -> int:
        """How long this request keeps the line busy. Google counts input tokens per minute."""
        by_tokens = size.tokens_in / (limits.tokens_per_minute * OUR_PART)
        by_requests = 1 / (limits.requests_per_minute * OUR_PART)
        return math.ceil(max(by_tokens, by_requests) * MINUTE_MS)


def _part(limit: int, part: float) -> int:
    # Rounded first, because 0.8 * 0.8 * 100 is 64.00000000000001 in floating point.
    return math.floor(round(limit * part, 6))


def usable_per_day(limits: ModelLimits) -> tuple[int, int | None]:
    """Requests and tokens of a day that Prism lets itself use."""
    tokens = None if limits.tokens_per_day is None else _part(limits.tokens_per_day, OUR_PART)
    return _part(limits.requests_per_day, OUR_PART), tokens


def _day_caps(limits: ModelLimits, part: float) -> DayCaps:
    requests, tokens = usable_per_day(limits)
    return DayCaps(
        requests=requests,
        tokens=tokens,
        share_requests=_part(requests, part),
        share_tokens=None if tokens is None else _part(tokens, part),
    )
