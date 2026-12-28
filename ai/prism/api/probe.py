"""Checks that a host can run Prism: model, database, PDF process and a long request.

On only when PRISM_PROBE=on. Used in features 0.5 (Mac) and 7.4 (Vercel).
"""

import resource
import sys
import time
from typing import Annotated

from fastapi import APIRouter
from pydantic import BaseModel, Field

from prism.api.security import SignedRoute
from prism.documents.extract_text import extract_pages
from prism.store.database import ping

MAX_SECONDS = 240
BYTES_PER_MB = 1024 * 1024

router = APIRouter(route_class=SignedRoute)


class ProbeRequest(BaseModel):
    seconds: Annotated[int, Field(ge=0, le=MAX_SECONDS)] = 0
    text: Annotated[str, Field(max_length=2_000)] = "Built order pages in React"
    pdf: Annotated[bytes, Field(max_length=1_000_000)] = b""


class ProbeResult(BaseModel):
    database: bool
    vector_size: int
    pages: int
    first_embed_ms: int
    next_embed_ms: int
    pdf_ms: int
    ran_seconds: int
    peak_memory_mb: int


def _ms_since(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


@router.post("/internal/probe")
def run_probe(request: ProbeRequest) -> ProbeResult:
    began = time.perf_counter()
    from prism.retrieval.embed import embed_texts  # inside, so its load time is counted

    vector_size = embed_texts([request.text]).shape[1]
    first_embed_ms = _ms_since(began)

    start = time.perf_counter()
    embed_texts([request.text])
    next_embed_ms = _ms_since(start)

    start = time.perf_counter()
    pages = len(extract_pages(request.pdf)) if request.pdf else 0
    pdf_ms = _ms_since(start)

    while time.perf_counter() - began < request.seconds:
        time.sleep(1)

    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return ProbeResult(
        database=ping(),
        vector_size=vector_size,
        pages=pages,
        first_embed_ms=first_embed_ms,
        next_embed_ms=next_embed_ms,
        pdf_ms=pdf_ms,
        ran_seconds=round(time.perf_counter() - began),
        # macOS reports bytes, Linux reports kilobytes
        peak_memory_mb=round(peak / (BYTES_PER_MB if sys.platform == "darwin" else 1024)),
    )
