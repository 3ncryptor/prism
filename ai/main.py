import os

from fastapi import FastAPI

from prism.api import health, probe

# The API description is not served. TypeScript types are generated from
# `app.openapi()` offline, so nobody can read the routes from outside.
app = FastAPI(title="Prism AI service", docs_url=None, redoc_url=None, openapi_url=None)

app.include_router(health.router)

if os.environ.get("PRISM_PROBE") == "on":
    app.include_router(probe.router)
