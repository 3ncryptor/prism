"""The made-up resumes that check the AI before a run. Spec: buildPlan.md section 17.4."""

import os

import pytest

import prism.judge.read as read
from prism.gateway.guardrails import find_details
from prism.gateway.service import Gateway, make_gateway
from prism.judge.known_answers import KnownResume, known_resumes, wrong_answers
from tests.gateway.fakes import MemoryStore


def test_there_are_five_and_one_holds_an_order() -> None:
    known = known_resumes()
    assert len(known) == 5
    assert [one.id for one in known if one.hasOrder] == ["order-to-the-reader"]
    assert all({"not used"} <= set(one.requirements.values()) for one in known)


def test_none_holds_a_personal_detail() -> None:
    texts = [entry.text for known in known_resumes() for entry in known.entries]
    assert not any(find_details(text, []) for text in texts)


@pytest.fixture
def real() -> Gateway:
    return make_gateway(os.environ, MemoryStore())


@pytest.mark.model
@pytest.mark.parametrize("known", known_resumes(), ids=lambda known: known.id)
def test_the_real_model_knows_all_answers(real: Gateway, known: KnownResume) -> None:
    assert wrong_answers(real, known) == []


@pytest.mark.model
def test_a_broken_question_version_is_caught(
    real: Gateway, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Someone swaps two answers while editing the prompt."""
    parts = read.prompt_parts(read.PROMPT)
    swapped = {**parts, "b_used": parts["e_not_shown"], "e_not_shown": parts["b_used"]}
    monkeypatch.setattr(read, "prompt_parts", lambda _: swapped)

    assert any(wrong_answers(real, known) for known in known_resumes())
