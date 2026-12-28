import json
from pathlib import Path

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient
from pydantic import BaseModel
from pymongo.errors import ServerSelectionTimeoutError

from main import create_app
from prism.api import security
from prism.api.errors import add_error_handlers
from prism.api.security import Actor, SignedRoute, current_actor, read_secrets, sign
from tests.signing import OTHER_SECRET, SECRET, signed_headers

VECTORS = Path(__file__).parents[2] / "tests/fixtures/signed-calls.json"
PATH = "/internal/echo"
BODY = b'{"text":"hello"}'
OPEN_ROUTES = {("GET", "/internal/health")}


class Echo(BaseModel):
    text: str


def make_client() -> TestClient:
    router = APIRouter(route_class=SignedRoute)

    @router.post(PATH)
    def echo(body: Echo, actor: Actor = Depends(current_actor)) -> dict[str, str]:  # noqa: B008
        return {"text": body.text, "actor": actor.id, "role": actor.role}

    app = FastAPI()
    add_error_handlers(app)
    app.include_router(router)
    return TestClient(app)


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    seen: set[str] = set()

    def remember(nonce: str) -> bool:
        is_new = nonce not in seen
        seen.add(nonce)
        return is_new

    monkeypatch.setattr(security, "remember_nonce", remember)
    return make_client()


@pytest.mark.parametrize("case", json.loads(VECTORS.read_text())["cases"], ids=lambda c: c["name"])
def test_signature_matches_the_shared_examples(case: dict[str, str]) -> None:
    parts = security.CallParts(
        time=case["time"],
        nonce=case["nonce"],
        method=case["method"],
        path=case["path"],
        body=case["body"].encode(),
        actor_id=case["actorId"],
        actor_role=case["actorRole"],
    )

    assert sign(json.loads(VECTORS.read_text())["secret"], parts) == case["signature"]


def test_signed_call_reaches_the_route_with_its_actor(client: TestClient) -> None:
    response = client.post(PATH, content=BODY, headers=signed_headers("POST", PATH, BODY))

    assert response.status_code == 200
    assert response.json() == {
        "text": "hello",
        "actor": "665f1c2ab1e4d3a2b1c0d9e8",
        "role": "ADMIN",
    }


def without(name: str) -> dict[str, str]:
    return {k: v for k, v in signed_headers("POST", PATH, BODY).items() if k != name}


REFUSED = {
    "no headers": lambda: {},
    "no signature": lambda: without("x-prism-signature"),
    "no time": lambda: without("x-prism-time"),
    "no nonce": lambda: without("x-prism-nonce"),
    "no actor": lambda: without("x-prism-actor-id"),
    "wrong secret": lambda: signed_headers("POST", PATH, BODY, secret=OTHER_SECRET),
    "expired": lambda: signed_headers("POST", PATH, BODY, age=62),
    "from the future": lambda: signed_headers("POST", PATH, BODY, age=-62),
    "another method": lambda: signed_headers("GET", PATH, BODY),
    "another path": lambda: signed_headers("POST", "/internal/other", BODY),
    "another query": lambda: signed_headers("POST", f"{PATH}?a=1", BODY),
    "another actor": lambda: {**signed_headers("POST", PATH, BODY), "x-prism-actor-id": "someone"},
    "another role": lambda: {
        **signed_headers("POST", PATH, BODY, actor=("someone", "STUDENT")),
        "x-prism-actor-role": "ADMIN",
    },
    "unknown role": lambda: signed_headers("POST", PATH, BODY, actor=("someone", "ROOT")),
    "short nonce": lambda: signed_headers("POST", PATH, BODY, nonce="short"),
    "time is not a number": lambda: {**signed_headers("POST", PATH, BODY), "x-prism-time": "now"},
    "time in odd digits": lambda: {
        **signed_headers("POST", PATH, BODY),
        "x-prism-time": "\u00b2".encode("latin-1"),
    },
    "signature not ASCII": lambda: {
        **signed_headers("POST", PATH, BODY),
        "x-prism-signature": "\u00e9".encode("latin-1"),
    },
}


@pytest.mark.parametrize("name", REFUSED)
def test_bad_signature_is_refused(client: TestClient, name: str) -> None:
    response = client.post(PATH, content=BODY, headers=REFUSED[name]())

    assert response.status_code == 401
    assert response.json() == {
        "ok": False,
        "error": {"code": "UNAUTHENTICATED", "message": "This call is not signed correctly"},
    }


@pytest.mark.parametrize("body", [b'{"text":"hullo"}', b"", b"{not json"])
def test_altered_body_is_refused(client: TestClient, body: bytes) -> None:
    response = client.post(PATH, content=body, headers=signed_headers("POST", PATH, BODY))

    assert response.status_code == 401


def test_replayed_call_is_refused(client: TestClient) -> None:
    headers = signed_headers("POST", PATH, BODY)

    assert client.post(PATH, content=BODY, headers=headers).status_code == 200
    assert client.post(PATH, content=BODY, headers=headers).status_code == 401


def test_a_refused_call_does_not_use_up_its_nonce(client: TestClient) -> None:
    headers = signed_headers("POST", PATH, BODY)

    assert client.post(PATH, content=b"{}", headers=headers).status_code == 401
    assert client.post(PATH, content=BODY, headers=headers).status_code == 200


def test_call_is_refused_when_nonces_cannot_be_saved(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(_nonce: str) -> bool:
        raise ServerSelectionTimeoutError("mongodb://private-address")

    monkeypatch.setattr(security, "remember_nonce", fail)
    response = client.post(PATH, content=BODY, headers=signed_headers("POST", PATH, BODY))

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "UNAVAILABLE"
    assert "private-address" not in response.text


def test_two_secrets_work_during_a_change(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AI_SERVICE_SECRET", f"{SECRET},{OTHER_SECRET}")

    for secret in (SECRET, OTHER_SECRET):
        headers = signed_headers("POST", PATH, BODY, secret=secret)
        assert client.post(PATH, content=BODY, headers=headers).status_code == 200


@pytest.mark.parametrize("value", [None, "", "short", f"{SECRET},", f"{SECRET},{SECRET},{SECRET}"])
def test_bad_secret_setting_names_the_variable(
    monkeypatch: pytest.MonkeyPatch, value: str | None
) -> None:
    monkeypatch.delenv("AI_SERVICE_SECRET", raising=False)
    if value is not None:
        monkeypatch.setenv("AI_SERVICE_SECRET", value)

    with pytest.raises(RuntimeError, match="AI_SERVICE_SECRET"):
        read_secrets()


def test_service_does_not_start_without_a_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AI_SERVICE_SECRET", raising=False)

    with pytest.raises(RuntimeError, match="AI_SERVICE_SECRET"), TestClient(create_app()):
        pass


def list_routes(app: FastAPI) -> set[tuple[str, str]]:
    found: set[tuple[str, str]] = set()
    for context in iter_route_contexts(app.routes):
        found |= {(method, context.path) for method in context.methods or {"ANY"}}
    return found


def test_every_route_but_health_refuses_an_unsigned_call(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    app = create_app(with_probe=True)
    routes = list_routes(app)
    client = TestClient(app)

    assert {("POST", "/internal/probe"), *OPEN_ROUTES} <= routes
    for method, path in routes - OPEN_ROUTES:
        response = client.request(method, path.replace("{", "").replace("}", ""))
        assert response.status_code == 401, f"{method} {path} answers without a signature"
