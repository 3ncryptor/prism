"""The review of one resume, from the job to what is saved. Spec: buildPlan.md section 13.4."""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import pytest
from pydantic_ai.messages import ModelMessage, ModelResponse, ToolCallPart
from pydantic_ai.models import Model
from pydantic_ai.models.function import AgentInfo, FunctionModel
from pymongo.database import Database

import prism.jobs.read_resume as reader
import prism.jobs.review_resume as review_job
import prism.retrieval.match_vectors as match_vectors
from tests.gateway.fakes import make_rig
from tests.jobs import add_job
from tests.match_run import WordReader
from tests.resumes import (
    add_resume,
    add_student,
    count_words,
    create_resume_indexes,
    fake_embed,
    run_waiting,
    saved_items,
)

pytestmark = pytest.mark.integration


@pytest.fixture
def db(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    monkeypatch.setattr(reader, "embed_texts", fake_embed)
    monkeypatch.setattr(reader, "count_tokens", count_words)
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)
    create_resume_indexes(jobs_database)
    return jobs_database


class Reviewer(WordReader):
    """Quotes the first words of the first entry it is asked to review."""

    @asynccontextmanager
    async def open_model(self, model: str) -> AsyncIterator[Model]:
        def answer(messages: list[ModelMessage], _info: AgentInfo) -> ModelResponse:
            entry = json.loads(str(messages[0].parts[-1].content))["entries"][0]  # type: ignore[union-attr]
            self.asked.append("REVIEW")
            point = {
                "kind": "NO_RESULT",
                "entry": entry["id"],
                "quote": " ".join(entry["text"].split()[:3]),
                "problem": "It names no result.",
                "fix": "Say what changed.",
                "example": "",
            }
            return ModelResponse(parts=[ToolCallPart("final_result", {"points": [point]})])

        yield FunctionModel(answer, model_name=model)


def test_a_review_follows_when_the_student_asks_and_only_once(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    resume_id = add_resume(db, add_student(db))
    run_waiting(db)  # AI is off, so there is no review
    assert db["resumeVersions"].count_documents({"review": {"$exists": True}}) == 0
    add_job(db, "resume.review", resumeId=resume_id)
    run_waiting(db)
    failed = db["jobQueue"].find_one({"type": "resume.review"})
    assert failed and (failed["state"], failed["error"]["code"]) == ("FAILED", "AI_OFF")

    model = Reviewer()
    rig = make_rig(provider=model)
    monkeypatch.setattr(review_job, "get_gateway", lambda: rig.gateway)
    for _ in range(2):
        db["jobQueue"].delete_many({"type": "resume.review"})
        add_job(db, "resume.review", resumeId=resume_id)
        run_waiting(db)

    assert model.asked == ["REVIEW"]
    version = db["resumeVersions"].find_one({"resumeId": resume_id})
    assert version
    review = version["review"]
    (point,) = review["points"]
    keys = {item["itemKey"] for item in saved_items(db, resume_id)}
    assert (review["state"], point["entry"] in keys) == ("READY", True)


def test_personal_details_are_never_sent_for_a_review(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    model = Reviewer()
    monkeypatch.setattr(review_job, "get_gateway", lambda: make_rig(provider=model).gateway)
    details = lambda _text, _name: frozenset({"PHONE"})  # noqa: E731
    monkeypatch.setattr("prism.documents.resume.details_left", details)
    add_resume(db, add_student(db))
    run_waiting(db)
    version = db["resumeVersions"].find_one({})
    assert version and version["review"] == {"state": "PRIVATE_DETAILS"}
    assert model.asked == []
