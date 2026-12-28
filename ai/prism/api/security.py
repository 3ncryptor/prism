"""Checks the signature on every call from the web app (buildPlan.md section 24.3).

A new router needs `APIRouter(route_class=SignedRoute)`. A test calls every route
without a signature and fails if one answers.
"""

import hashlib
import hmac
import os
import re
import time
from collections.abc import Callable, Coroutine
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal, cast

from fastapi import Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.routing import APIRoute
from pymongo.errors import DuplicateKeyError, PyMongoError

from prism.api.errors import ApiError
from prism.store.database import get_database

MAX_AGE_SECONDS = 60
MIN_SECRET_LENGTH = 32
MAX_SECRETS = 2
SIGNATURE_HEADER = "x-prism-signature"
HEADER_FORMATS = {
    "x-prism-time": re.compile(r"[0-9]{1,12}"),
    "x-prism-nonce": re.compile(r"[A-Za-z0-9_-]{16,64}"),
    "x-prism-actor-id": re.compile(r"[A-Za-z0-9_-]{1,64}"),
    "x-prism-actor-role": re.compile(r"ADMIN|STUDENT|SYSTEM"),
    SIGNATURE_HEADER: re.compile(r"[0-9a-f]{64}"),
}


@dataclass(frozen=True)
class Actor:
    """Who asked. SYSTEM is the web app itself, for example when it starts the job runner."""

    id: str
    role: Literal["ADMIN", "STUDENT", "SYSTEM"]


@dataclass(frozen=True)
class CallParts:
    time: str
    nonce: str
    method: str
    path: str  # with its query, exactly as sent
    body: bytes
    actor_id: str
    actor_role: str


def read_secrets() -> list[str]:
    """One secret, or two separated by a comma while changing from one to the other."""
    secrets = os.environ.get("AI_SERVICE_SECRET", "").split(",")
    if len(secrets) > MAX_SECRETS or any(len(secret) < MIN_SECRET_LENGTH for secret in secrets):
        raise RuntimeError(
            "AI_SERVICE_SECRET must hold one secret of at least "
            f"{MIN_SECRET_LENGTH} characters, or two separated by a comma"
        )
    return secrets


def sign(secret: str, call: CallParts) -> str:
    body_hash = hashlib.sha256(call.body).hexdigest()
    parts = [call.time, call.nonce, call.method, call.path]
    text = "\n".join([*parts, body_hash, call.actor_id, call.actor_role])
    return hmac.new(secret.encode(), text.encode(), hashlib.sha256).hexdigest()


def remember_nonce(nonce: str) -> bool:
    """False if it was used before. As `_id` it is unique even if no index was ever created."""
    try:
        get_database()["nonces"].insert_one({"_id": nonce, "createdAt": datetime.now(UTC)})
    except DuplicateKeyError:
        return False
    return True


def _refuse() -> ApiError:
    # One message for every reason, so a caller learns nothing from it.
    return ApiError(401, "UNAUTHENTICATED", "This call is not signed correctly")


def _sent_path(request: Request) -> str:
    path = request.scope.get("raw_path") or request.scope["path"].encode()
    query = request.scope["query_string"]
    return (path + b"?" + query if query else path).decode("latin-1")


def _read_headers(request: Request) -> dict[str, str]:
    headers = {name: request.headers.get(name, "") for name in HEADER_FORMATS}
    if not all(HEADER_FORMATS[name].fullmatch(value) for name, value in headers.items()):
        raise _refuse()
    if abs(time.time() - int(headers["x-prism-time"])) > MAX_AGE_SECONDS:
        raise _refuse()
    return headers


async def verify_call(request: Request) -> Actor:
    headers = _read_headers(request)
    call = CallParts(
        time=headers["x-prism-time"],
        nonce=headers["x-prism-nonce"],
        method=request.method,
        path=_sent_path(request),
        body=await request.body(),
        actor_id=headers["x-prism-actor-id"],
        actor_role=headers["x-prism-actor-role"],
    )
    # Both secrets are always compared, so timing doesn't tell which one matched.
    matches = [
        hmac.compare_digest(sign(secret, call), headers[SIGNATURE_HEADER])
        for secret in read_secrets()
    ]
    if not any(matches):
        raise _refuse()
    try:
        is_new = await run_in_threadpool(remember_nonce, call.nonce)
    except PyMongoError as error:
        raise ApiError(503, "UNAVAILABLE", "The database is not available") from error
    if not is_new:
        raise _refuse()
    return Actor(id=call.actor_id, role=cast(Any, call.actor_role))


class SignedRoute(APIRoute):
    """Checks the signature before FastAPI reads the input.

    A normal dependency runs after the JSON is parsed, so an unsigned call with broken
    JSON would get a 400 instead of a 401.
    """

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handle = super().get_route_handler()

        async def handle_signed(request: Request) -> Response:
            request.state.actor = await verify_call(request)
            return await handle(request)

        return handle_signed


def current_actor(request: Request) -> Actor:
    """Use in a route: `actor: Annotated[Actor, Depends(current_actor)]`."""
    return request.state.actor
