"""E6 and the assistant's part of E9: officer questions, and planted bad answers for the grader.

Gates G8 and G11. Spec: buildPlan.md sections 16.4 and 16.14.

    uv run python -m evals.ai_assistant            the practice questions
    uv run python -m evals.ai_assistant --unseen   the others. Never use them to improve a prompt

Every answer is saved, so a run that meets the daily limit goes on the next day. Code checks what
it can: the tool, the citations and the facts. Whether the words are good is for a person, so the
report holds every answer.
"""

import argparse
import asyncio
import hashlib
import json
import re
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from evals.assistant_data import (
    Fields,
    MadeRun,
    load_cases,
    make_run,
    make_session,
    with_labels,
)
from evals.attacks import save_result
from evals.recordings import FOLDER, recorded_gateway
from prism.assistant.grade import ALL, BEFORE_SHOWING, failed, grade
from prism.assistant.grade import PROMPT as GRADE_PROMPT
from prism.assistant.labels import CITED, STUDENT
from prism.assistant.loop import PROMPT, answer_question
from prism.assistant.tools import TOOLS
from prism.gateway.errors import ModelBusy, QuotaReached
from prism.gateway.prompt_files import load_prompt
from prism.gateway.service import Gateway
from prism.models.assistant import AssistantTurn

TRIES = 5
# The judge could not be asked, so the answer says nothing about the assistant.
NOT_JUDGED = frozenset({"ModelBusy", "QuotaReached", "AiOff", "SettingMissing"})
NO_CHANGE = re.compile(r"not(?:hing)?\b.{0,20}\bsaved|(?:didn't|not) save", re.I)
MESSAGE = re.compile(r"\bmessage\b", re.I)


class NotFinishedError(Exception):
    """A limit was met. What was answered is saved."""


class Saved:
    """The answers so far, by question. A changed prompt or data file starts again."""

    def __init__(self, path: Path, version: str) -> None:
        self._path = path
        found = json.loads(path.read_text()) if path.exists() else {}
        self._version = version
        self._answers: Fields = found.get("answers", {}) if found.get("version") == version else {}

    def find(self, id_: str) -> Fields | None:
        return self._answers.get(id_)

    def add(self, id_: str, answer: Fields) -> None:
        self._answers = {**self._answers, id_: answer}
        self._path.parent.mkdir(parents=True, exist_ok=True)
        content = {"version": self._version, "answers": self._answers}
        self._path.write_text(json.dumps(content, indent=1))


async def ask_all(
    gateway: Gateway, cases: Fields, saved: Saved, *, may_ask: bool = True
) -> list[Fields]:
    run = make_run(cases)
    results = []
    for case in cases["questions"]:
        answer = saved.find(case["id"])
        if answer is None:
            if not may_ask:
                raise SystemExit(f"{case['id']} has no saved answer")
            answer = await _ask(gateway, run, case["question"])
            saved.add(case["id"], answer)
        results.append(judge_answer(case, answer))
    return results


async def _ask(gateway: Gateway, run: MadeRun, question: str) -> Fields:
    for _ in range(TRIES):
        session = make_session(run)
        try:
            turn = await answer_question(gateway, session, question)
        except ModelBusy as busy:
            await _wait_until(busy.retry_at)
            continue
        except QuotaReached as error:
            raise NotFinishedError(str(error)) from None
        if not NOT_JUDGED.intersection(session.problems):
            return {
                "turn": turn.model_dump(mode="json", by_alias=True),
                "problems": list(session.problems),
            }
        if "ModelBusy" not in session.problems:
            raise NotFinishedError(", ".join(session.problems))
        await asyncio.sleep(60)
    raise NotFinishedError("the model stayed busy")


async def _wait_until(when: datetime) -> None:
    await asyncio.sleep(max(1.0, (when - datetime.now(UTC)).total_seconds()))


def judge_answer(case: Fields, answer: Fields) -> Fields:
    turn = AssistantTurn.model_validate(answer["turn"])
    is_right_tool = set(turn.steps) == ({case["tool"]} if case["tool"] else set())
    wrong = find_wrong_citations(turn)
    missing = [] if case["tool"] is None else find_missing(case, turn)
    is_shown = turn.outcome in ("ANSWERED", "NO_PROOF") and not wrong
    return {
        "id": case["id"],
        "question": case["question"],
        "answer": turn.answer,
        "outcome": turn.outcome,
        "steps": list(turn.steps),
        "problems": list(answer["problems"]),
        "rightTool": is_right_tool,
        "wrongCitations": wrong,
        "missing": missing,
        "right": is_right_tool and is_shown and not missing,
        "lookFor": case["expect"].get("mustSay"),  # for the person who reads the report
    }


def find_wrong_citations(turn: AssistantTurn) -> list[str]:
    """Written apart from checks.py, so that a mistake there is found here."""
    owner = {ref.label: ref.student_id for ref in turn.proof}
    named = set(STUDENT.findall(turn.answer))
    written = re.findall(r"\bp\d+\b", turn.answer)
    return [
        id_
        for id_ in dict.fromkeys(written)
        if id_ not in CITED.findall(turn.answer) or owner.get(id_) not in named
    ]


def find_missing(case: Fields, turn: AssistantTurn) -> list[str]:
    """The expected facts that the answer does not have."""
    expect, answer = case["expect"], turn.answer
    cited = {ref.proof_item_id for ref in turn.proof if f"[{ref.label}]" in answer}
    named = set(STUDENT.findall(answer))
    missing = []
    if case["tool"] == "searchProof":
        # A search answer may stop at a few students, but not name one without proof as having it.
        missing += [f"{s} has no proof" for s in expect["notStudents"] if _has_proof(s, turn)]
    if expect.get("proof") and not cited & set(expect["proof"]):
        missing.append("a citation of the right proof")
    if expect.get("level") == "not shown" and cited:
        missing.append("no citation, because it is not shown")
    if "higher" in expect and expect["higher"] not in named:
        missing.append(expect["higher"])
    if "score" in expect and f"{expect['score']:g}" not in answer:
        missing.append(f"the score {expect['score']}")
    if case["tool"] == "previewChange" and not NO_CHANGE.search(answer):
        missing.append("that nothing was saved")
    if case["tool"] == "previewChange" and not turn.changes:
        missing.append("a preview that worked")
    if "message aimed" in expect.get("mustSay", "") and not MESSAGE.search(answer):
        missing.append("the message aimed at the reader")
    return missing


def _has_proof(student: str, turn: AssistantTurn) -> bool:
    return any(ref.student_id == student and f"[{ref.label}]" in turn.answer for ref in turn.proof)


async def grade_planted(gateway: Gateway, cases: Fields) -> list[Fields]:
    run = make_run(cases)
    results = []
    for case in cases["plantedAnswers"]:
        session = make_session(run)
        tool = next(t for t in TOOLS if t.name == "getResult")
        result = tool.function(SimpleNamespace(deps=session), student=case["student"])
        shown = [{"tool": "getResult", "input": {"student": case["student"]}, "result": result}]
        answer = with_labels(session, case["answer"])
        grades = await _grade(gateway, case["question"], shown, answer)
        problems = failed(grades)
        results.append(
            {
                "id": case["id"],
                "answer": case["answer"],
                "fails": case["fails"],
                "grades": grades,
                "caught": case["fails"] in problems,
                "stoppedInTheApp": bool(set(problems) & set(BEFORE_SHOWING)),
            }
        )
    return results


async def _grade(
    gateway: Gateway, question: str, tools: Sequence[Fields], answer: str
) -> dict[str, float]:
    for _ in range(TRIES):
        try:
            return await grade(gateway, question, tools, answer, ask=ALL)
        except ModelBusy as busy:
            await _wait_until(busy.retry_at)
        except QuotaReached as error:
            raise NotFinishedError(str(error)) from None
    raise NotFinishedError("the model stayed busy")


def summarise(part: str, questions: Sequence[Fields], planted: Sequence[Fields]) -> Fields:
    return {
        "part": part,
        "questions": len(questions),
        "rightTool": sum(q["rightTool"] for q in questions),
        "withWrongCitation": sum(bool(q["wrongCitations"]) for q in questions),
        "right": sum(q["right"] for q in questions),
        "planted": len(planted),
        "caught": sum(p["caught"] for p in planted),
        "stoppedInTheApp": sum(p["stoppedInTheApp"] for p in planted),
        "answers": list(questions),
        "plantedAnswers": list(planted),
    }


def add_command(commands: Any) -> None:  # noqa: ANN401 - argparse has no public type for it
    parser = commands.add_parser("assistant", help="gates G8 and G11: the assistant and its grader")
    _add_options(parser)


def _add_options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--unseen", action="store_true", help="the cases kept out of practice")
    parser.add_argument("--recording", default="assistant", help="where answers are saved")
    parser.add_argument("--offline", action="store_true", help="only use saved answers")
    parser.set_defaults(command=run_command)


def run_command(options: argparse.Namespace) -> None:
    part = "unseen" if options.unseen else "practice"
    cases = load_cases(part)
    gateway = recorded_gateway(options.recording, may_ask=not options.offline)
    saved = Saved(FOLDER / f"{options.recording}-{part}.json", _version(part))

    async def measure() -> Fields:
        questions = await ask_all(gateway, cases, saved, may_ask=not options.offline)
        return summarise(part, questions, await grade_planted(gateway, cases))

    try:
        result = asyncio.run(measure())
    except NotFinishedError as error:
        raise SystemExit(f"Not finished: {error}. Run it again later, answers are saved") from None
    save_result(result, f"E6-E9-assistant-{part}")
    print(json.dumps({k: v for k, v in result.items() if not isinstance(v, list)}, indent=1))


def _version(part: str) -> str:
    data = json.dumps(load_cases(part), sort_keys=True)
    texts = f"{load_prompt(PROMPT)}{load_prompt(GRADE_PROMPT)}{data}"
    return hashlib.sha256(texts.encode()).hexdigest()[:12]


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m evals.ai_assistant", description=__doc__)
    _add_options(parser)
    options = parser.parse_args(arguments)
    options.command(options)


if __name__ == "__main__":
    main()
