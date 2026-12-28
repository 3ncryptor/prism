"""What a trace may contain: names, sizes and times. Never prompts, resumes or answers.

Sending traces to Langfuse is added with the gateway in feature 1.5. Spec: buildPlan.md section 28.
"""

from collections.abc import Iterator, Mapping
from contextlib import contextmanager

from opentelemetry import trace
from opentelemetry.trace import Span, Status, StatusCode, TracerProvider
from pydantic_ai.models.instrumented import InstrumentationSettings

type Fact = str | int | float | bool


def private_settings(provider: TracerProvider) -> InstrumentationSettings:
    """Pydantic AI writes every message into its spans unless told not to."""
    return InstrumentationSettings(
        tracer_provider=provider,
        include_content=False,
        include_binary_content=False,
        include_model_request_parameters=False,
        include_message_history=False,
    )


@contextmanager
def model_span(provider: TracerProvider, name: str, facts: Mapping[str, Fact]) -> Iterator[Span]:
    """For calls that Pydantic AI doesn't make. Records an error's type, not its message,
    because a provider's error can repeat the text we sent."""
    tracer = trace.get_tracer(__name__, tracer_provider=provider)
    with tracer.start_as_current_span(
        name, attributes=dict(facts), record_exception=False, set_status_on_exception=False
    ) as span:
        try:
            yield span
        except Exception as error:
            span.set_status(Status(StatusCode.ERROR, type(error).__name__))
            raise
