"""The real client against a local server, so its own error shapes and retries are covered."""

import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest
from pydantic import BaseModel

from prism.gateway.client import Gemini
from prism.gateway.errors import ModelBusy
from prism.gateway.guardrails import Choice, YesNo
from prism.gateway.prompt_files import Prompt

from .fakes import ASSIST, EXTRACT, make_rig

PROMPT = Prompt(name="demo.v1", text="List the skills.", sha="abc")
QUESTIONS = {"r1": Choice("Which?", {"a": "did", "b": "did not"}), "flag": YesNo("Order?")}


class Draft(BaseModel):
    count: int


class Google:
    def __init__(self) -> None:
        self.seen: list[tuple[str, dict[str, Any]]] = []
        self.answers: list[tuple[int, dict[str, str], Any]] = []


@pytest.fixture
def google(monkeypatch: pytest.MonkeyPatch) -> Iterator[Google]:
    state = Google()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:  # noqa: N802 - name set by the library
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            state.seen.append((self.path, body))
            status, headers, answer = state.answers.pop(0)
            sent = json.dumps(answer).encode()
            self.send_response(status)
            for name, value in {"content-type": "application/json", **headers}.items():
                self.send_header(name, value)
            self.send_header("content-length", str(len(sent)))
            self.end_headers()
            self.wfile.write(sent)

        def log_message(self, *_: Any) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    yield state
    server.shutdown()
    server.server_close()
    thread.join()


DECISION = {
    "answers": {
        "r1": {"type": "choice", "choice": "a", "confidence": 1, "probabilities": {"a": 1, "b": 0}},
        # Exactly 0 is an answer, not a missing one.
        "flag": {"type": "noul", "noul": 0.0, "confidence": 1.0},
    },
    "usage": {"total_input_tokens": 41, "total_output_tokens": 3},
}


def test_a_decision_goes_to_the_right_address_and_is_read(google: Google) -> None:
    google.answers = [(200, {}, DECISION)]
    rig = make_rig(provider=Gemini("made-up-key"))

    decision = rig.gateway.decide(PROMPT, [{"id": "e1"}], QUESTIONS, names=[])

    assert decision.choices == {"r1": {"a": 1, "b": 0}}
    assert decision.yes == {"flag": 0}
    path, body = google.seen[0]
    assert path.endswith("/v1beta/decisions")
    assert body["input"] == '[{"id": "e1"}]'
    assert rig.store.calls[0]["tokensIn"] == 41


def test_a_429_on_a_decision_is_not_repeated_by_the_client(google: Google) -> None:
    google.answers = [(429, {"retry-after": "120"}, {"error": {"message": "slow"}})] * 5
    rig = make_rig(provider=Gemini("made-up-key"))

    with pytest.raises(ModelBusy) as caught:
        rig.gateway.decide(PROMPT, [{"id": "e1"}], QUESTIONS, names=[])

    assert len(google.seen) == 1
    assert "02:00" in caught.value.retry_at.isoformat()


def test_a_429_on_writing_moves_to_the_other_model_after_one_request(google: Google) -> None:
    error = {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "quota",
            "details": [{"quotaId": "RequestsPerDay"}, {"retryDelay": "2s"}],
        }
    }
    call = {"functionCall": {"name": "final_result", "args": {"count": 3}}}
    good = {
        "candidates": [{"content": {"role": "model", "parts": [call]}, "finishReason": "STOP"}],
        "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 5},
    }
    google.answers = [(429, {}, error), (200, {}, good)]
    rig = make_rig(provider=Gemini("made-up-key"))

    result = rig.gateway.extract(PROMPT, {"jd": "Needs SQL"}, Draft, names=[])

    assert (result.value.count, result.model) == (3, ASSIST)
    assert [path.split("/")[-1].split(":")[0] for path, _ in google.seen] == [EXTRACT, ASSIST]
    # Gemini 3.5 ignores a temperature, so the library leaves it out for that model.
    assert google.seen[0][1]["generationConfig"]["temperature"] == 0
    assert google.seen[1][1]["generationConfig"]["maxOutputTokens"] == 6000
    assert [call["tokensIn"] for call in rig.store.calls] == [0, 50]
