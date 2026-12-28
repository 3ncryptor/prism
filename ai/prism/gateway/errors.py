"""What can go wrong with a model call. No message ever holds prompt, resume or answer text."""

from datetime import datetime


class GatewayError(Exception):
    """Base for all of them."""


class SettingMissing(GatewayError):
    """An environment variable is missing or wrong. The message names it."""


class AiOff(GatewayError):
    """AI_MODE is off. Use the marks from code."""

    def __init__(self) -> None:
        super().__init__("AI_MODE is off")


class Refused(GatewayError):
    """A guardrail stopped the request. Nothing was sent. Trying again won't help."""

    def __init__(self, reason: str) -> None:
        super().__init__(f"Not sent: {reason}")
        self.reason = reason


class TryLater(GatewayError):
    """Put the job back and run it again at `retry_at`."""

    def __init__(self, reason: str, model: str, retry_at: datetime) -> None:
        super().__init__(f"{reason} for {model}, try again at {retry_at.isoformat()}")
        self.reason = reason
        self.retry_at = retry_at


class QuotaReached(TryLater):
    """Our share of today's free limit is used."""


class ModelBusy(TryLater):
    """The per-minute limit is full, or the model is paused after a 429."""


class ModelFailed(GatewayError):
    """The provider failed. `reason` is one of the kinds in calls.py."""

    def __init__(self, reason: str, model: str) -> None:
        super().__init__(f"{model}: {reason}")
        self.reason = reason


class BadAnswer(GatewayError):
    """The answer was still wrong after one more try."""

    def __init__(self, problem: str, model: str) -> None:
        super().__init__(f"{model}: {problem}")
        self.problem = problem
