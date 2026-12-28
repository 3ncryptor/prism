"""Read a provider's error: can it pass, and how long to wait? Spec: buildPlan.md section 5.5."""

import json
import re
from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime

CAN_RECOVER = {"timeout", "unavailable"}


@dataclass(frozen=True)
class Fault:
    kind: str
    retry_after: float | None = None


def read_fault(error: Exception) -> Fault:
    """Sort a provider's error by what to do next. Its message may repeat our text, so it is
    dropped here."""
    status = getattr(error, "status_code", None)
    if isinstance(error, TimeoutError) or "Timeout" in type(error).__name__ or status == 408:
        return Fault("timeout")
    if status == 429:
        return Fault("rate-limited", _retry_after(error))
    if isinstance(status, int):
        return Fault("unavailable" if status >= 500 else "rejected")
    names = {base.__name__ for base in type(error).__mro__}
    if names & {"TransportError", "APIConnectionError", "ModelAPIError", "ConnectionError"}:
        return Fault("unavailable")
    return Fault(f"unexpected-{type(error).__name__}")


def _retry_after(error: Exception) -> float | None:
    """Seconds to wait after a 429. None means until the daily reset."""
    body = getattr(error, "body", None)
    text = body if isinstance(body, str) else json.dumps(body, default=str)
    # Google also sends a delay of a few seconds when the whole day is used.
    if "PerDay" in text:
        return None
    response = getattr(error, "response", None)
    headers = getattr(error, "headers", None) or getattr(response, "headers", None) or {}
    header = _header_seconds(headers.get("retry-after"))
    if header is not None:
        return header
    delay = re.search(r'"retryDelay":\s*"(\d+(?:\.\d+)?)s"', text)
    if delay:
        return float(delay.group(1))
    return 60.0 if "PerMinute" in text else None


def _header_seconds(value: str | None) -> float | None:
    if not value:
        return None
    if re.fullmatch(r"\d+(\.\d+)?", value.strip()):
        return float(value)
    try:
        wait = parsedate_to_datetime(value) - datetime.now(UTC)
    except (TypeError, ValueError):
        return None
    return max(0.0, wait.total_seconds())
