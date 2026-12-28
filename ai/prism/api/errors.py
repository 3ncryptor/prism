"""One error shape for every route: {"ok": false, "error": {code, message, fields}}."""

import logging
import traceback
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException

logger = logging.getLogger(__name__)

# Errors raised by the framework itself. Ours carry their own code in ApiError.
FRAMEWORK_CODES = {404: "NOT_FOUND", 405: "NOT_ALLOWED"}


class ErrorDetail(BaseModel):
    code: str
    message: str
    fields: dict[str, str] | None = None


class ErrorBody(BaseModel):
    ok: Literal[False] = False
    error: ErrorDetail


class ApiError(Exception):
    """Raise this in a route. The message is shown to people, so keep private text out of it."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def describe_error(error: BaseException) -> str:
    """Error type and place for a log. Its message is left out: it can hold resume text."""
    frames = traceback.extract_tb(error.__traceback__)
    place = f" at {frames[-1].filename}:{frames[-1].lineno}" if frames else ""
    return f"{type(error).__name__}{place}"


def _reply(
    status: int, code: str, message: str, fields: dict[str, str] | None = None
) -> JSONResponse:
    body = ErrorBody(error=ErrorDetail(code=code, message=message, fields=fields))
    return JSONResponse(body.model_dump(exclude_none=True), status_code=status)


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def on_api_error(_request: Request, error: ApiError) -> JSONResponse:
        return _reply(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def on_bad_input(_request: Request, error: RequestValidationError) -> JSONResponse:
        # The first part of each location is where it was: body, path or query.
        fields = {".".join(map(str, e["loc"][1:])) or "body": e["msg"] for e in error.errors()}
        return _reply(400, "INVALID", "Some of the input is not valid", fields)

    @app.exception_handler(HTTPException)
    async def on_framework_error(_request: Request, error: HTTPException) -> JSONResponse:
        code = FRAMEWORK_CODES.get(error.status_code, "INVALID")
        return _reply(error.status_code, code, str(error.detail))

    @app.exception_handler(Exception)
    async def on_unexpected_error(request: Request, error: Exception) -> JSONResponse:
        logger.error("%s failed: %s", request.url.path, describe_error(error))
        return _reply(500, "INTERNAL", "Something went wrong")
