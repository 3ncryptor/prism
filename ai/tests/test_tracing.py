import asyncio

import pytest
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic_ai import Agent
from pydantic_ai.models.instrumented import InstrumentedModel
from pydantic_ai.models.test import TestModel

from prism.gateway.tracing import model_span, private_settings

PRIVATE_TEXT = "zebra-resume-line"


@pytest.fixture
def traced() -> tuple[TracerProvider, InMemorySpanExporter]:
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    return provider, exporter


def test_agent_trace_has_no_text(traced: tuple[TracerProvider, InMemorySpanExporter]) -> None:
    provider, exporter = traced
    model = InstrumentedModel(
        TestModel(custom_output_text=f"answer {PRIVATE_TEXT}"), private_settings(provider)
    )
    agent = Agent(model, instructions=f"rules {PRIVATE_TEXT}")

    @agent.tool_plain
    def get_proof(student: str) -> str:
        return f"proof {PRIVATE_TEXT} {student}"

    # Not run_sync, which leaves its event loop open: Python then complains when the tests end.
    asyncio.run(agent.run(f"question {PRIVATE_TEXT}"))

    spans = exporter.get_finished_spans()
    assert spans
    assert PRIVATE_TEXT not in "".join(span.to_json() for span in spans)


def test_a_failed_call_records_only_the_error_type(
    traced: tuple[TracerProvider, InMemorySpanExporter],
) -> None:
    provider, exporter = traced

    with pytest.raises(ValueError), model_span(provider, "decision", {"questions": 2}):
        raise ValueError(PRIVATE_TEXT)

    (span,) = exporter.get_finished_spans()
    assert span.status.description == "ValueError"
    assert span.attributes == {"questions": 2}
    assert PRIVATE_TEXT not in span.to_json()
