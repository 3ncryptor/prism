import json

import pytest

from prism.gateway.errors import AiOff, SettingMissing
from prism.gateway.prompt_files import load_prompt
from prism.gateway.quota import parse_limits
from prism.gateway.roles import Models, Role, is_on
from prism.gateway.service import make_gateway

from .fakes import ASSIST, EXTRACT, JUDGE, MemoryStore

GOOD = {
    "requestsPerMinute": 200,
    "tokensPerMinute": 50_000,
    "requestsPerDay": 10_000,
    "tokensPerDay": None,
}


def test_starting_models_are_the_ones_in_the_plan() -> None:
    models = Models.from_env({})

    assert [models.home(role) for role in (Role.JUDGE, Role.EXTRACT, Role.ASSIST)] == [
        JUDGE,
        EXTRACT,
        ASSIST,
    ]


def test_env_overrides_a_role() -> None:
    assert Models.from_env({"MODEL_EXTRACT": "gemini-x"}).home(Role.EXTRACT) == "gemini-x"


def test_only_writing_roles_have_a_fallback() -> None:
    models = Models()

    assert models.candidates(Role.EXTRACT) == (EXTRACT, ASSIST)
    assert models.candidates(Role.ASSIST) == (ASSIST, EXTRACT)
    assert models.candidates(Role.JUDGE) == (JUDGE,)


def test_the_judge_never_shares_a_model_with_a_writing_role() -> None:
    with pytest.raises(SettingMissing, match="MODEL_JUDGE"):
        Models.from_env({"MODEL_JUDGE": EXTRACT})


def test_limits_are_read_from_json() -> None:
    limits = parse_limits(json.dumps({JUDGE: GOOD}))

    assert limits[JUDGE].requests_per_day == 10_000
    assert limits[JUDGE].tokens_per_day is None


@pytest.mark.parametrize(
    "raw",
    [
        "not json",
        "[]",
        json.dumps({JUDGE: {**GOOD, "requestsPerDay": 0}}),
        json.dumps({JUDGE: {**GOOD, "requestPerDay": 5}}),
        # Google may state no daily token limit, but the owner has to say so with null.
        json.dumps({JUDGE: {k: v for k, v in GOOD.items() if k != "tokensPerDay"}}),
    ],
)
def test_bad_limits_name_the_variable(raw: str) -> None:
    with pytest.raises(SettingMissing, match="AI_LIMITS"):
        parse_limits(raw)


def test_no_limits_means_no_models() -> None:
    assert parse_limits(None) == {}


@pytest.mark.parametrize(("value", "expected"), [(None, True), ("on", True), ("off", False)])
def test_ai_mode(value: str | None, expected: bool) -> None:
    assert is_on({} if value is None else {"AI_MODE": value}) is expected


def test_a_mistyped_ai_mode_is_an_error() -> None:
    with pytest.raises(SettingMissing, match="AI_MODE"):
        is_on({"AI_MODE": "of"})


def test_the_key_is_needed_only_when_ai_is_on() -> None:
    with pytest.raises(SettingMissing, match="GEMINI_API_KEY"):
        make_gateway({}, MemoryStore())

    gateway = make_gateway({"AI_MODE": "off"}, MemoryStore())
    with pytest.raises(AiOff):
        gateway.check_on()


def test_a_prompt_is_loaded_by_name_with_a_hash(tmp_path, monkeypatch) -> None:  # noqa: ANN001
    monkeypatch.setattr("prism.gateway.prompt_files.FOLDER", tmp_path)
    (tmp_path / "demo.v1.md").write_text("Rules one\n")
    (tmp_path / "demo.v2.md").write_text("Rules two\n")

    one, two = load_prompt("demo.v1"), load_prompt("demo.v2")

    assert (one.name, one.text) == ("demo.v1", "Rules one")
    assert one.sha != two.sha


@pytest.mark.parametrize("name", ["../secrets.v1", "demo", "demo.v1.md", "missing.v1"])
def test_a_wrong_prompt_name_is_refused(name: str) -> None:
    with pytest.raises(ValueError, match="No prompt"):
        load_prompt(name)


def test_a_prompt_that_is_not_written_yet_is_refused(tmp_path, monkeypatch) -> None:  # noqa: ANN001
    monkeypatch.setattr("prism.gateway.prompt_files.FOLDER", tmp_path)
    (tmp_path / "later.v1.md").write_text("Not built yet. Feature 9.")

    with pytest.raises(ValueError, match="not written yet"):
        load_prompt("later.v1")
