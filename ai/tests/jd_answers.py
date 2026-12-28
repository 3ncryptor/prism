"""Ready answers of a pretended model, for tests about JDs."""

from typing import Any

from pydantic_ai.messages import ModelResponse, ToolCallPart

from prism.gateway.client import RawDecision
from prism.judge.roles import ROLES

GOOD_ITEM = {
    "text": "FastAPI or Django",
    "kind": "must",
    "core": True,
    "any_of": True,
    "skills": ["fastapi", "django"],
    "check": "NAMED_SKILL",
    "quote": "Hands-on with a web framework such as FastAPI or Django",
}
PLANTED_ITEM = {**GOOD_ITEM, "text": "Ten years of Rust", "quote": "Ten years of Rust needed"}


def reply(**fields: Any) -> ModelResponse:
    return ModelResponse(parts=[ToolCallPart("final_result", fields)])


def draft_reply(*items: dict[str, Any], **more: Any) -> ModelResponse:
    lists = {"not_checkable": ["Curious"], "unfair": [], **more}
    return reply(items=list(items or [GOOD_ITEM]), **lists)


def sorted_reply(**boxes: str) -> ModelResponse:
    names = ("company_name", "designation", "graduation_year", "eligibility", "role_overview")
    names = (*names, "looking_for", "good_to_have", "other")
    return reply(**{**dict.fromkeys(names, ""), **boxes})


def check_answer(order: float = 0.01, **roles: float) -> RawDecision:
    return RawDecision(answers={"order": order, **dict.fromkeys(ROLES, 0.1), **roles})
