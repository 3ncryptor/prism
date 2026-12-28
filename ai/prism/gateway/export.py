"""Send traces to Langfuse, only when its keys are set. Spec: buildPlan.md section 28.

Uses the plain OpenTelemetry exporter, so there is no Langfuse package. Address and headers:
https://langfuse.com/integrations/native/opentelemetry (read 2026-12-28).
"""

import re
from collections.abc import Mapping, Sequence

from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SpanExporter, SpanExportResult
from opentelemetry.trace import NoOpTracerProvider, Status, StatusCode
from opentelemetry.trace import TracerProvider as AnyTracerProvider

from prism.gateway.errors import SettingMissing

EUROPE = "https://cloud.langfuse.com"
LOCAL = ("http://localhost:", "http://127.0.0.1:")
SHARE = 0.1  # of calls without an error or a mark. The free plan has 50,000 units a month
KEPT = {
    "langfuse.observation.type",
    "gen_ai.operation.name",
    "gen_ai.request.model",
    "gen_ai.response.model",
    "gen_ai.tool.name",
    "gen_ai.usage.input_tokens",
    "gen_ai.usage.output_tokens",
    "prism.prompt",
    "prism.repair",
    "prism.result",
    "prism.keep",
    "prism.resume_id",
    "prism.run_id",
    "prism.job_id",
}
# IDs, model names and result codes. A sentence has spaces and never matches.
CODE = re.compile(r"[\w.:/-]{1,100}")
SPAN_NAME = re.compile(r"[\w.:/-]{1,60}( [\w.:/-]{1,60})?")


class PrivateExporter(SpanExporter):
    """Second line of defence: a span leaves with known fields only, whoever wrote it."""

    def __init__(self, inner: SpanExporter, share: float = SHARE) -> None:
        self._inner = inner
        self._share = share

    def export(self, spans: Sequence[ReadableSpan]) -> SpanExportResult:
        kept = [clean(span) for span in spans if self._is_wanted(span)]
        return self._inner.export(kept) if kept else SpanExportResult.SUCCESS

    def shutdown(self) -> None:
        self._inner.shutdown()

    def force_flush(self, timeout_millis: int = 30_000) -> bool:
        return self._inner.force_flush(timeout_millis)

    def _is_wanted(self, span: ReadableSpan) -> bool:
        """Every error and marked call, and a fixed share of whole traces of the rest."""
        if span.status.status_code is StatusCode.ERROR or (span.attributes or {}).get("prism.keep"):
            return True
        return span.context.trace_id % 1000 < self._share * 1000


def clean(span: ReadableSpan) -> ReadableSpan:
    """A copy without events, links, error messages or unknown fields."""
    attributes = {
        key: value
        for key, value in (span.attributes or {}).items()
        if key in KEPT and (not isinstance(value, str) or CODE.fullmatch(value))
    }
    return ReadableSpan(
        name=span.name if SPAN_NAME.fullmatch(span.name) else "span",
        context=span.context,
        parent=span.parent,
        resource=Resource({"service.name": "prism-ai"}),
        attributes=attributes,
        kind=span.kind,
        status=Status(span.status.status_code),
        start_time=span.start_time,
        end_time=span.end_time,
        instrumentation_scope=span.instrumentation_scope,
    )


def langfuse_exporter(env: Mapping[str, str]) -> OTLPSpanExporter | None:
    secret, project = env.get("LANGFUSE_SECRET_KEY"), env.get("LANGFUSE_PROJECT_ID")
    if not secret and not project:
        return None
    if not secret or not project:
        missing = "LANGFUSE_PROJECT_ID" if secret else "LANGFUSE_SECRET_KEY"
        raise SettingMissing(f"{missing} is missing. Set both Langfuse variables, or neither")
    base = (env.get("LANGFUSE_BASE_URL") or EUROPE).rstrip("/")
    if not base.startswith(("https://", *LOCAL)):
        raise SettingMissing("LANGFUSE_BASE_URL must start with https://")
    return OTLPSpanExporter(
        endpoint=f"{base}/api/public/otel/v1/traces",
        headers={
            "Authorization": f"Bearer {secret}",
            "langfuse-project-id": project,
            "x-langfuse-ingestion-version": "4",
        },
    )


def make_traces(env: Mapping[str, str]) -> AnyTracerProvider:
    """Without keys, spans are not even recorded."""
    exporter = langfuse_exporter(env)
    if exporter is None:
        return NoOpTracerProvider()
    provider = TracerProvider()
    # Sent in the background, so a slow or missing Langfuse never delays a call.
    provider.add_span_processor(BatchSpanProcessor(PrivateExporter(exporter)))
    return provider
