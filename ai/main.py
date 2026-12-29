import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from prism.api import (
    assistant,
    checklists,
    guidance,
    health,
    jobs,
    probe,
    runs,
    settings,
    tune,
    usage,
    what_if,
)
from prism.api.errors import ErrorBody, add_error_handlers
from prism.api.security import read_secrets


@asynccontextmanager
async def check_settings(_app: FastAPI) -> AsyncIterator[None]:
    read_secrets()  # stops the start with a clear message if the secret is missing
    yield


def create_app(with_probe: bool = False) -> FastAPI:
    # The API description is not served. TypeScript types are generated from
    # `app.openapi()` offline, so nobody can read the routes from outside.
    app = FastAPI(
        title="Prism AI service",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=check_settings,
        responses={"default": {"model": ErrorBody}},
    )
    add_error_handlers(app)
    app.include_router(health.router)
    app.include_router(jobs.router)
    app.include_router(checklists.router)
    app.include_router(runs.router)
    app.include_router(settings.router)
    app.include_router(guidance.router)
    app.include_router(usage.router)
    app.include_router(what_if.router)
    app.include_router(tune.router)
    app.include_router(assistant.router)
    if with_probe:
        app.include_router(probe.router)
    return app


app = create_app(with_probe=os.environ.get("PRISM_PROBE") == "on")
