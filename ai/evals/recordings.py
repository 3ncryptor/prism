"""Saved model answers and limits in one local file, so that an evaluation can stop, go on the next
day, and be scored again for free. Spec: buildPlan.md section 16.8.

It does for one process what store/usage.py does for the app, without needing MongoDB.
"""

import json
import os
import sqlite3
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from evals.datasets import CACHE
from prism.gateway.client import Gemini, RawDecision
from prism.gateway.export import make_traces
from prism.gateway.quota import Quota, parse_limits
from prism.gateway.roles import Models
from prism.gateway.service import Gateway
from prism.store.usage import DayCaps, Slot

FOLDER = CACHE / "recorded"
_TABLES = """
create table if not exists answers (key text primary key, value text not null);
create table if not exists days (
  key text primary key, requests integer not null, tokens integer not null);
create table if not exists calls (result text, cached integer, tokens integer, ms integer);
"""


class FileStore:
    """The daily counts are shared by every recording, because Google counts them together."""

    def __init__(self, path: Path, days: Path, clock: Callable[[], float] = time.time) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._clock = clock
        self._answers = _open(path)
        self._days = self._answers if days == path else _open(days)
        self._free_at: dict[str, float] = {}
        self._paused_until: dict[str, float] = {}

    def reserve_day(self, model: str, day: str, share: str, tokens: int, caps: DayCaps) -> bool:
        with self._lock:
            all_requests, all_tokens = self._used(model, day, "all")
            requests, used_tokens = self._used(model, day, share)
            fits = (
                all_requests < caps.requests
                and requests < caps.share_requests
                and (caps.tokens is None or all_tokens + tokens <= caps.tokens)
                and (caps.share_tokens is None or used_tokens + tokens <= caps.share_tokens)
            )
            if fits:
                self.adjust_day(model, day, share, requests=1, tokens=tokens)
            return fits

    def adjust_day(self, model: str, day: str, share: str, *, requests: int, tokens: int) -> None:
        with self._lock, self._days:
            for part in ("all", share):
                self._days.execute(
                    "insert into days values (?, ?, ?) on conflict(key) do update set"
                    " requests = requests + excluded.requests, tokens = tokens + excluded.tokens",
                    (f"{model}:{day}:{part}", requests, tokens),
                )

    def take_slot(self, model: str, interval_ms: int, max_wait_ms: int) -> Slot:
        with self._lock:
            now = self._clock()
            start = max(now, self._free_at.get(model, 0), self._paused_until.get(model, 0))
            if (start - now) * 1000 > max_wait_ms:
                return Slot(taken=False, wait_s=start - now)
            self._free_at[model] = start + interval_ms / 1000
            return Slot(taken=True, wait_s=start - now)

    def shift_slot(self, model: str, delta_ms: int) -> None:
        with self._lock:
            self._free_at[model] = self._free_at.get(model, self._clock()) + delta_ms / 1000

    def pause(self, model: str, seconds: float) -> None:
        with self._lock:
            until = self._clock() + seconds
            self._paused_until[model] = max(self._paused_until.get(model, 0), until)

    def paused_for(self, model: str) -> float:
        return max(0.0, self._paused_until.get(model, 0) - self._clock())

    def record_call(self, call: dict[str, Any]) -> None:
        tokens = (call.get("tokensIn") or 0) + (call.get("tokensOut") or 0)
        row = (call.get("result"), bool(call.get("cached")), tokens, call.get("ms") or 0)
        with self._lock, self._answers:
            self._answers.execute("insert into calls values (?, ?, ?, ?)", row)

    def find_answer(self, key: str) -> Any:  # noqa: ANN401 - the caller checks it again
        with self._lock:
            found = self._answers.execute("select value from answers where key = ?", (key,))
            row = found.fetchone()
        return json.loads(row[0]) if row else None

    def save_answer(self, key: str, answer: dict[str, Any]) -> None:
        with self._lock, self._answers:
            self._answers.execute(
                "insert or ignore into answers values (?, ?)", (key, json.dumps(answer["value"]))
            )

    def _used(self, model: str, day: str, part: str) -> tuple[int, int]:
        found = self._days.execute(
            "select requests, tokens from days where key = ?", (f"{model}:{day}:{part}",)
        ).fetchone()
        return found or (0, 0)


class NoModel:
    """Used when only saved answers may be read."""

    async def decide(self, model: str, text: str, questions: dict[str, Any]) -> RawDecision:
        raise NotRecordedError

    def open_model(self, model: str) -> Any:  # noqa: ANN401
        raise NotRecordedError


class NotRecordedError(Exception):
    """No saved answer, and asking was not allowed."""


def recorded_gateway(name: str, *, may_ask: bool) -> Gateway:
    """`name` is the recording. A second name asks the same questions again."""
    if may_ask and not (os.environ.get("GEMINI_API_KEY") and os.environ.get("AI_LIMITS")):
        raise SystemExit("Asking the AI needs GEMINI_API_KEY and AI_LIMITS (see .env.example)")
    store = FileStore(FOLDER / f"{name}.sqlite", FOLDER / "days.sqlite")
    limits = os.environ.get("AI_LIMITS") if may_ask else _ANY_LIMIT
    return Gateway(
        quota=Quota(
            store=store,
            limits=parse_limits(limits),
            models=Models.from_env(os.environ),
            now=lambda: datetime.now(UTC),
        ),
        store=store,
        provider=Gemini(os.environ["GEMINI_API_KEY"]) if may_ask else NoModel(),
        traces=make_traces({}),  # test data does not go to the trace service
    )


# Nothing is sent when only saved answers are read, so these never stop anything.
_NO_LIMIT = {
    "requestsPerMinute": 10**9,
    "tokensPerMinute": 10**9,
    "requestsPerDay": 10**9,
    "tokensPerDay": None,
}
_ANY_LIMIT = json.dumps(
    dict.fromkeys(
        ("gemini-decision-2", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"), _NO_LIMIT
    )
)


def _open(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path, check_same_thread=False)
    connection.executescript(_TABLES)
    return connection
