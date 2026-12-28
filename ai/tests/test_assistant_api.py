"""POST /internal/assistant on a real MongoDB, with a pretended model. Spec: sections 22, 24."""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pymongo.database import Database

import prism.api.assistant as api
import prism.store.assistant as store
from main import create_app
from prism.gateway.errors import SettingMissing
from prism.retrieval.backends.exact import ExactSearch
from tests.gateway.fakes import FakeProvider, HttpError, Rig, make_rig
from tests.match_run import add_applicant
from tests.resumes import fake_embed
from tests.signing import SECRET, signed_headers
from tests.test_assistant_loop import GOOD_GRADES, say, use
from tests.test_assistant_mongo import (  # noqa: F401
    REACT,
    finish_run,
    open_college,
    publish_entries,
)

pytestmark = pytest.mark.integration
PATH = "/internal/assistant"
OFFICER = "officer-1"


@pytest.fixture
def service(college: Database, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_SECRET", SECRET)
    monkeypatch.setattr(store, "ExactSearch", lambda db: ExactSearch(db, fake_embed))
    return TestClient(create_app())


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Rig:
    rig = make_rig(provider=FakeProvider())
    monkeypatch.setattr(api, "get_gateway", lambda: rig.gateway)
    return rig


def post(client: TestClient, officer: str = OFFICER, role: str = "ADMIN", **body: Any) -> Any:
    sent = json.dumps(body).encode()
    headers = signed_headers("POST", PATH, sent, actor=(officer, role))
    return client.post(PATH, content=sent, headers=headers)


def events(answer: Any) -> list[dict[str, Any]]:
    assert answer.status_code == 200, answer.text
    return [json.loads(line) for line in answer.text.splitlines() if line]


def error_of(answer: Any) -> tuple[int, str]:
    return answer.status_code, answer.json()["error"]["code"]


@pytest.fixture
def job(college: Database) -> str:
    add_applicant(college, "Asha Verma", REACT)
    add_applicant(college, "Dev Rao", {"sql": "USED"})
    publish_entries(college)
    return finish_run(college, "react", "sql", title="Web Intern")


def test_a_question_with_names_is_answered_in_steps(
    college: Database,
    service: TestClient,
    model: Rig,
    job: str,
) -> None:
    model.provider.replies = [
        use("compareStudents", students=["S1", "S2"]),
        say("S1 built an app with React [p1]."),
    ]
    model.provider.decisions = [GOOD_GRADES]
    before = {name: college[name].count_documents({}) for name in college.list_collection_names()}

    answer = post(service, jobId=job, message="Why is Asha above Dev?")

    step, last = events(answer)
    assert answer.headers["content-type"].startswith("application/jsonl")
    assert step == {"type": "step", "tool": "compareStudents"}
    turn = last["turn"]
    assert (last["type"], turn["outcome"]) == ("answer", "ANSWERED")
    assert turn["question"] == "Why is S1 above S2?"
    asha = college["users"].find_one({"name": "Asha Verma"})
    assert turn["students"][0] == {"label": "S1", "studentId": str(asha["_id"])}
    assert turn["proof"][0]["proofItemId"].endswith(":project-1")
    for private in ("Asha", "Verma", "Rao", str(asha["_id"])):
        assert private not in str(model.provider.asked)
    after = {name: college[name].count_documents({}) for name in before}
    assert {**after, "nonces": 0} == {**before, "nonces": 0}


def test_only_the_officer_of_a_thread_can_go_on_with_it(
    college: Database,
    service: TestClient,
    model: Rig,
    job: str,
) -> None:
    model.provider.replies = [use("searchProof", query="react"), say("S1 used React [p1].")]
    model.provider.decisions = [GOOD_GRADES, GOOD_GRADES]
    turn = events(post(service, jobId=job, message="Who used React?"))[-1]["turn"]
    thread = {"_id": "t1", "jobId": job, "officerId": OFFICER, "turns": [{**turn, "extra": 1}]}
    college["assistantThreads"].insert_one(thread)

    model.provider.replies = [say("S1 used React [p1].")]
    follow_up = events(post(service, jobId=job, threadId="t1", message="Say that again"))[-1]

    assert follow_up["turn"]["proof"] == turn["proof"]
    asked = {"threadId": "t1", "message": "Say that again"}
    assert error_of(post(service, "officer-2", jobId=job, **asked)) == (404, "NOT_FOUND")
    assert error_of(post(service, jobId="another-job", **asked)) == (404, "NOT_FOUND")


def test_what_can_be_refused_first_gets_a_normal_error(
    college: Database,
    service: TestClient,
    model: Rig,
    job: str,
) -> None:
    add_applicant(college, "Zoya Khan", REACT)

    def refused(**body: Any) -> tuple[int, str]:
        return error_of(post(service, **{"jobId": job, "message": "Who used React?", **body}))

    assert refused(role="STUDENT") == (403, "FORBIDDEN")
    assert refused(role="SYSTEM") == (403, "FORBIDDEN")
    assert refused(message="x" * 501) == (400, "INVALID")
    assert refused(message="  ") == (400, "INVALID")
    assert refused(runId="run-2") == (400, "INVALID")
    assert refused(jobId="no-run-yet") == (409, "NO_RUN")
    assert refused(message="Is Zoya Khan good?") == (400, "WHICH_STUDENT")
    assert model.provider.asked == []


def test_an_unsigned_call_is_refused(service: TestClient, model: Rig) -> None:
    assert service.post(PATH, json={"jobId": "j", "message": "Hi"}).status_code == 401
    assert model.provider.asked == []


def test_a_model_that_does_not_answer_ends_with_an_error_event(
    service: TestClient, model: Rig, job: str
) -> None:
    model.provider.replies = [HttpError(429, "private text"), HttpError(429)] * 3

    answer = post(service, jobId=job, message="Who used React?")

    assert events(answer)[-1]["type"] == "error"
    assert events(answer)[-1]["code"] == "BUSY"
    assert "private" not in answer.text


def test_a_crash_ends_with_an_error_event(
    service: TestClient,
    model: Rig,
    job: str,
    monkeypatch: pytest.MonkeyPatch,  # noqa: ARG001
) -> None:
    async def crash(*_args: Any) -> None:
        raise RuntimeError("Asha Verma")

    monkeypatch.setattr(api, "answer_question", crash)

    answer = post(service, jobId=job, message="Who used React?")

    assert events(answer) == [
        {"type": "error", "code": "INTERNAL", "message": "Something went wrong", "retryAt": None}
    ]


def test_without_a_key_the_assistant_is_off(
    service: TestClient, job: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    def missing() -> None:
        raise SettingMissing("GEMINI_API_KEY is missing")

    monkeypatch.setattr(api, "get_gateway", missing)

    answer = post(service, jobId=job, message="Who used React?")

    assert error_of(answer) == (503, "UNAVAILABLE")
    assert "GEMINI" not in answer.text
