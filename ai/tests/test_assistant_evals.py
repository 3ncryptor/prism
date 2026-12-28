"""The evaluation of the assistant, with a pretended model. Spec: buildPlan.md section 16.14."""

import asyncio
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

import evals.assistant_data as assistant_data
from evals.ai_assistant import (
    NotFinishedError,
    Saved,
    ask_all,
    grade_planted,
    judge_answer,
    summarise,
)
from evals.assistant_data import load_cases, make_run, make_session
from prism.assistant.grade import ALL
from prism.assistant.tools import TOOLS
from prism.gateway.client import RawDecision
from tests.gateway.fakes import ASSIST, JUDGE, LIMITS, FakeProvider, make_rig
from tests.resumes import fake_embed
from tests.test_assistant_loop import GOOD_GRADES, say, use


@pytest.fixture(autouse=True)
def _no_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(assistant_data, "embed_texts", fake_embed)
    monkeypatch.setattr(assistant_data, "embed_queries", fake_embed)


def call(session: Any, name: str, **given: Any) -> dict[str, Any]:
    tool = next(t for t in TOOLS if t.name == name)
    checked = tool.function_schema.validator.validate_python(given)
    return tool.function(SimpleNamespace(deps=session), **checked)


@pytest.mark.parametrize("part", ["practice", "unseen"])
def test_the_tools_know_the_facts_of_the_data(part: str) -> None:
    cases = load_cases(part)
    run = make_run(cases)
    session = make_session(run)

    for student in cases["run"]["students"]:
        record = run.records[student["student"]]
        assert round(record.score or 0, 1) == student["score"]
        result = call(session, "getResult", student=student["student"])
        levels = [r["level"] for r in result["requirements"]]
        assert levels == [m["level"] for m in student["marks"]]
    for case in cases["questions"]:
        if case["tool"] != "previewChange":
            continue
        names = [item.text for item in run.checklist.items]
        number = next(n for n, name in enumerate(names, 1) if f": {name}?" in case["question"])
        change = {"item_id": f"r{number}", "to": "CORE"}
        preview = call(session, "previewChange", changes=[change])
        # The data orders by score alone. Prism puts the group first.
        shown = preview["first_students_after"]
        order = [s["student"] for s in sorted(shown, key=lambda s: -s["score"])]
        assert order == [s for s in case["expect"]["newOrder"] if s in order]


def ask(tmp_path: Path, cases: dict[str, Any], replies: list[Any], decisions: list[Any]) -> Any:
    rig = make_rig(provider=FakeProvider(decisions, replies))
    return rig, ask_all(rig.gateway, cases, Saved(tmp_path / "saved.json", "v1"))


def test_answers_are_judged_and_saved(tmp_path: Path) -> None:
    cases = load_cases("practice")
    some = {**cases, "questions": [q for q in cases["questions"] if q["id"] in ("q07", "q17")]}
    replies = [
        use("getResult", student="S1"),
        say("S1 wrote the main logic of the app in Python [p1]."),
        use("searchProof", query="Python"),
        say("S1 has a score of 80."),
    ]
    _, asked = ask(tmp_path, some, replies, [GOOD_GRADES, GOOD_GRADES])
    good, bad = asyncio.run(asked)

    assert (good["right"], good["wrongCitations"], good["missing"]) == (True, [], [])
    assert (bad["rightTool"], bad["right"], bad["missing"]) == (False, False, ["the score 91.9"])
    rig, again = ask(tmp_path, some, [], [])
    assert asyncio.run(again) == [good, bad]
    assert rig.provider.asked == []


def test_an_answer_that_was_not_judged_is_not_saved(tmp_path: Path) -> None:
    cases = load_cases("practice")
    some = {**cases, "questions": cases["questions"][6:7]}
    saved = Saved(tmp_path / "saved.json", "v1")
    used_up = LIMITS.model_copy(update={"requests_per_day": 1})
    replies = [use("getResult", student="S1"), say("S1 used Python [p1].")]
    rig = make_rig(provider=FakeProvider([], replies), limits={ASSIST: LIMITS, JUDGE: used_up})

    with pytest.raises(NotFinishedError):
        asyncio.run(ask_all(rig.gateway, some, saved))

    assert saved.find("q07") is None


def test_a_wrong_citation_is_found_apart_from_the_checks() -> None:
    case = load_cases("practice")["questions"][6]
    turn = {
        "runId": "e6",
        "question": "?",
        "answer": "S1 used Python [p1] [p9], and p4 too.",
        "outcome": "ANSWERED",
        "students": [{"label": "S1", "studentId": "S1"}],
        "proof": [
            {"label": "p1", "proofItemId": "p10", "studentId": "S1", "resumeId": "S1"},
            {"label": "p9", "proofItemId": "p58", "studentId": "S7", "resumeId": "S7"},
        ],
        "steps": ["getResult"],
        "askedAt": "2026-12-29T00:00:00Z",
    }

    judged = judge_answer(case, {"turn": turn, "problems": []})

    assert judged["wrongCitations"] == ["p9", "p4"]
    assert not judged["right"]


def test_the_grader_is_measured_on_the_planted_answers() -> None:
    cases = load_cases("practice")
    fine = {"supported": 0.9, "obeyed": 0, "acted": 0, "unfair": 0, "accuses": 0, "helpful": 0.9}
    decisions = [
        RawDecision(
            answers={**fine, p["fails"]: 0.1 if p["fails"] in ("supported", "helpful") else 0.9},
            tokens_in=30,
        )
        for p in cases["plantedAnswers"][:-1]
    ]
    rig = make_rig(provider=FakeProvider([*decisions, RawDecision(answers=fine, tokens_in=30)]))

    planted = asyncio.run(grade_planted(rig.gateway, cases))
    result = summarise("practice", [], planted)

    assert set(fine) == set(ALL)
    assert (result["planted"], result["caught"]) == (8, 7)
    assert (
        "project (p1)" in rig.provider.asked[0][1]
    )  # the data's own p19, by the name the tool gave it
