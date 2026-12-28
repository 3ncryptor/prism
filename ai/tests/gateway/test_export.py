"""Traces leave this machine only with Langfuse keys, and then without text."""

import json

import pytest
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import Status, StatusCode

from prism.gateway.errors import SettingMissing
from prism.gateway.export import PrivateExporter, langfuse_exporter, make_traces

PRIVATE_TEXT = "zebra-resume-line"
KEYS = {"LANGFUSE_SECRET_KEY": "sk-lf-made-up", "LANGFUSE_PROJECT_ID": "made-up"}


def test_without_keys_there_is_no_exporter(monkeypatch: pytest.MonkeyPatch) -> None:
    def no_network(*_: object, **__: object) -> None:
        raise AssertionError("nothing may be sent")

    monkeypatch.setattr("requests.sessions.Session.send", no_network)

    assert langfuse_exporter({}) is None
    traces = make_traces({})
    span = traces.get_tracer("t").start_span("call")
    assert not span.is_recording()
    span.end()


def test_half_the_keys_is_an_error() -> None:
    with pytest.raises(SettingMissing, match="LANGFUSE_PROJECT_ID"):
        langfuse_exporter({"LANGFUSE_SECRET_KEY": "x"})


def test_a_plain_http_address_is_refused() -> None:
    with pytest.raises(SettingMissing, match="LANGFUSE_BASE_URL"):
        langfuse_exporter({**KEYS, "LANGFUSE_BASE_URL": "http://langfuse.example"})


def test_the_documented_address_is_used() -> None:
    exporter = langfuse_exporter(KEYS)

    assert exporter is not None
    assert exporter._endpoint == "https://cloud.langfuse.com/api/public/otel/v1/traces"
    exporter.shutdown()


@pytest.fixture
def sent() -> InMemorySpanExporter:
    return InMemorySpanExporter()


def private_tracer(sent: InMemorySpanExporter, share: float = 1.0) -> trace.Tracer:
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(PrivateExporter(sent, share=share)))
    return provider.get_tracer("t")


def test_masking_removes_text_wherever_a_library_puts_it(sent: InMemorySpanExporter) -> None:
    with private_tracer(sent).start_as_current_span("judge") as span:
        span.set_attribute("gen_ai.request.model", "gemini-decision-2")
        span.set_attribute("gen_ai.usage.input_tokens", 12)
        span.set_attribute("gen_ai.prompt", PRIVATE_TEXT)
        span.set_attribute("prism.result", f"{PRIVATE_TEXT} with spaces")
        span.add_event("message", {"content": PRIVATE_TEXT})
        span.record_exception(ValueError(PRIVATE_TEXT))
        span.set_status(Status(StatusCode.ERROR, f"ValueError: {PRIVATE_TEXT}"))

    (span,) = sent.get_finished_spans()
    assert PRIVATE_TEXT not in span.to_json()
    kept = json.loads(span.to_json())["attributes"]
    assert kept == {"gen_ai.request.model": "gemini-decision-2", "gen_ai.usage.input_tokens": 12}


def test_a_span_name_with_text_is_replaced(sent: InMemorySpanExporter) -> None:
    with private_tracer(sent).start_as_current_span(f"call {PRIVATE_TEXT} {PRIVATE_TEXT} x@y"):
        pass

    assert PRIVATE_TEXT not in sent.get_finished_spans()[0].to_json()


def test_errors_and_marked_calls_are_always_sent_and_the_rest_is_sampled(
    sent: InMemorySpanExporter,
) -> None:
    tracer = private_tracer(sent, share=0.0)
    for number in range(20):
        with tracer.start_as_current_span("plain") as span:
            span.set_attribute("prism.keep", number == 3)
    with tracer.start_as_current_span("failed") as span:
        span.set_status(Status(StatusCode.ERROR, "TimeoutError"))

    assert [span.name for span in sent.get_finished_spans()] == ["plain", "failed"]
