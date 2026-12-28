"""A file reaches a model in one way only: a scanned JD (D47). Never a resume."""

import ast
import asyncio
import base64
from pathlib import Path
from typing import Any

import pytest
from pydantic_ai.messages import BinaryContent

from prism.gateway.calls import Links
from prism.gateway.client import Gemini
from prism.gateway.errors import AiOff, Refused
from prism.store.files import StoredFile

from .fakes import PROMPT, Draft, FakeProvider, Rig, draft, make_rig
from .test_gemini import Google, google  # noqa: F401 - a fixture

PRISM = Path(__file__).parents[2] / "prism"
JD = StoredFile(id="f1", kind="JD", data=b"%PDF quokka job")
RESUME = StoredFile(id="f2", kind="RESUME", data=b"%PDF asha resume")


def send(rig: Rig, file: StoredFile, **changes: Any) -> Any:
    return rig.gateway.extract_jd_file(PROMPT, file, Draft, **{"names": [], **changes})


def files_in(messages: Any) -> list[bytes]:
    return [
        item.data
        for message in messages
        for part in message.parts
        if isinstance(getattr(part, "content", None), list)
        for item in part.content
        if isinstance(item, BinaryContent)
    ]


def test_a_jd_is_sent_counted_and_cached() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(3)]))

    assert send(rig, JD).value.count == 3
    assert send(rig, JD).cached

    ((_, messages),) = rig.provider.asked
    assert files_in(messages) == [JD.data]
    assert rig.results() == ["ok", "ok"]
    # Pages cost tokens even though they hold no letters we can count.
    (day, *_) = rig.store.used.values()
    assert day[0] == 1
    assert "quokka" not in rig.trace_text() + str(rig.store.calls) + str(rig.store.answers)


@pytest.mark.parametrize("kind", ["RESUME", "", "jd", "OTHER"])
def test_anything_not_stored_as_a_jd_is_refused(kind: str) -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(3)]))

    with pytest.raises(Refused, match="file"):
        send(rig, StoredFile(id="f", kind=kind, data=RESUME.data))

    assert rig.provider.asked == []
    assert rig.results() == ["file"]


def test_a_file_linked_to_a_resume_is_refused() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(3)]))
    with pytest.raises(Refused, match="file"):
        send(rig, JD, links=Links(resume_id="r-1"))
    assert rig.provider.asked == []


def test_no_other_call_takes_a_file() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft(3)] * 2))
    pdf = BinaryContent(data=RESUME.data, media_type="application/pdf")

    with pytest.raises(Refused, match="file"):
        asyncio.run(rig.gateway.assist_agent(PROMPT, names=[]).run(["Read this", pdf]))
    with pytest.raises(Refused, match="not-json"):
        rig.gateway.extract(PROMPT, {"jd": RESUME.data}, Draft, names=[])

    assert rig.provider.asked == []


def test_the_repair_may_send_the_same_file_again() -> None:
    rig = make_rig(provider=FakeProvider(replies=[draft("many"), draft(3)]))

    assert send(rig, JD).value.count == 3
    assert [files_in(messages) for _, messages in rig.provider.asked] == [[JD.data]] * 2


def test_ai_mode_off_stops_a_file_too() -> None:
    with pytest.raises(AiOff):
        send(make_rig(on=False), JD)


def test_the_real_client_sends_the_pdf(google: Google) -> None:  # noqa: F811
    call = {"functionCall": {"name": "final_result", "args": {"count": 3}}}
    google.answers = [
        (200, {}, {"candidates": [{"content": {"role": "model", "parts": [call]}}]}),
    ]

    assert send(make_rig(provider=Gemini("made-up-key")), JD).value.count == 3

    ((_, body),) = google.seen
    (part,) = body["contents"][0]["parts"]
    assert "application/pdf" in part["inlineData"].values()
    assert base64.urlsafe_b64decode(part["inlineData"]["data"]) == JD.data


def uses_of(name: str) -> set[str]:
    """Modules that call `name(...)` or `something.name(...)`."""
    return {
        path.relative_to(PRISM).as_posix()
        for path in PRISM.rglob("*.py")
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8")))
        if isinstance(node, ast.Call)
        and name in (getattr(node.func, "id", None), getattr(node.func, "attr", None))
    }


def test_only_the_jd_code_can_send_a_file_and_only_the_store_can_say_what_it_is() -> None:
    assert uses_of("StoredFile") == {"store/files.py"}
    assert uses_of("extract_jd_file") == {"judge/jd.py"}
    assert uses_of("aextract_jd_file") == {"gateway/service.py"}
    assert uses_of("BinaryContent") == {"gateway/service.py"}
