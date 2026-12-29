"""Question, tools, answer, checks. Spec: buildPlan.md sections 14.2 and 15.1.

At most 6 steps, 60 seconds and a number of tokens. Whatever goes wrong after a tool has worked,
the officer sees that tool's own table and never an unchecked answer.
"""

import asyncio
import logging
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from prism.assistant.checks import NOTHING_PROVEN, check_answer
from prism.assistant.context import build_context
from prism.assistant.grade import failed, grade
from prism.assistant.labels import CITED, STUDENT, Proof
from prism.assistant.session import SameCallFailedError, Session, ToolCall
from prism.assistant.tools import TOOLS
from prism.gateway.calls import Links
from prism.gateway.conversation import MAX_STEPS
from prism.gateway.errors import BadAnswer, GatewayError, Refused
from prism.gateway.guardrails import build_input
from prism.gateway.prompt_files import Prompt, load_prompt
from prism.gateway.service import Gateway
from prism.models.assistant import AssistantTurn, Outcome, ProofRef, StudentRef, Table

# isort: split
from pydantic_ai.exceptions import UnexpectedModelBehavior, UsageLimitExceeded
from pydantic_ai.usage import UsageLimits

PROMPT = "assist.v1"
MAX_SECONDS = 60
LIMITS = UsageLimits(request_limit=MAX_STEPS, tool_calls_limit=12, total_tokens_limit=60_000)

NOT_CHECKED = "Prism could not confirm its answer, so here is what it found."
NOT_FINISHED = "Prism did not finish this answer. Here is what it found so far."
NOTHING_FOUND = "Prism did not finish this answer. Try a shorter or more exact question."
CANNOT_SHOW = (
    "Prism can't answer that. It can show who has proof of a skill, explain one student's result, "
    "compare students, or show what a change to the checklist would do."
)
_STOPPED = (
    TimeoutError,
    UsageLimitExceeded,
    UnexpectedModelBehavior,
    SameCallFailedError,
    Refused,
    BadAnswer,
)

logger = logging.getLogger(__name__)


async def answer_question(
    gateway: Gateway,
    session: Session,
    question: str,
    turns: Sequence[AssistantTurn] = (),
    prompt: Prompt | None = None,
) -> AssistantTurn:
    """`question` has no names any more. Raises one of gateway/errors.py when the model can't be
    asked at all: off, busy, or out of quota."""
    prompt = prompt or load_prompt(PROMPT)
    session.prompt = prompt.name
    links = Links(run_id=session.run.run_id, job_id=session.run.job_id)
    try:
        async with asyncio.timeout(MAX_SECONDS):
            context = await asyncio.to_thread(build_context, session, question, turns)
            agent = gateway.assist_agent(
                prompt,
                names=[],  # people.py has taken the names out already, and says why
                tools=TOOLS,
                deps_type=Session,
                links=links,
            )
            message = build_input(context.message)
            reply = await agent.run(message, deps=session, usage_limits=LIMITS)
            checked = check_answer(reply.output, session.labels)
            if not checked.is_proven:
                return _turn(session, question, NOTHING_PROVEN, "NO_PROOF")
            tools = [*_earlier(context.earlier), *map(_for_grader, session.calls)]
            session.problems = await _find_problems(gateway, question, tools, checked.text, links)
            if not session.problems:
                return _turn(session, question, checked.text, "ANSWERED")
            return _table(session, question, NOT_CHECKED, CANNOT_SHOW)
    except _STOPPED as error:
        # The type only: an error of the agent loop may hold text.
        session.problems = (type(error).__name__,)
        logger.warning("Run %s: a question stopped: %s", links.run_id, type(error).__name__)
        return _table(session, question, NOT_FINISHED, NOTHING_FOUND)


async def _find_problems(
    gateway: Gateway, question: str, tools: list[dict[str, Any]], answer: str, links: Links
) -> tuple[str, ...]:
    try:
        problems = failed(await grade(gateway, question, tools, answer, links=links))
    except GatewayError as error:
        # An answer nobody could check is treated like one that failed.
        problems = [type(error).__name__]
    if problems:
        logger.warning("Run %s: an answer was not shown: %s", links.run_id, ", ".join(problems))
    return tuple(problems)


def _for_grader(call: ToolCall) -> dict[str, Any]:
    return {"tool": call.tool, "input": call.given, "result": call.answer.result}


def _earlier(turns: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """Their answers passed the same checks, and a follow-up may rest on them."""
    return [
        {"tool": "earlier answer", "input": t["question"], "result": t["answer"]} for t in turns
    ]


def _table(session: Session, question: str, found: str, nothing: str) -> AssistantTurn:
    table = next((c.answer.table for c in reversed(session.calls) if c.answer.table), None)
    if table is None:
        return _turn(session, question, nothing, "STOPPED")
    return _turn(session, question, found, "TABLE", table)


def _turn(
    session: Session,
    question: str,
    answer: str,
    outcome: Outcome,
    table: Table | None = None,
) -> AssistantTurn:
    cells = [cell for row in ((table.columns, *table.rows) if table else ()) for cell in row]
    shown = "\n".join([question, answer, *cells])
    labels = session.labels
    students = {label: labels.student(label) for label in STUDENT.findall(shown)}
    proof = {label: labels.proof(label) for label in CITED.findall(shown)}
    done = [call.answer for call in session.calls if call.is_ok]
    searched = [a.students_searched for a in done if a.students_searched is not None]
    return AssistantTurn(
        run_id=session.run.run_id,
        question=question,
        answer=answer,
        outcome=outcome,
        students=tuple(StudentRef(label=n, student_id=id_) for n, id_ in students.items() if id_),
        proof=tuple(_proof_ref(label, p) for label, p in proof.items() if p),
        steps=tuple(call.tool for call in session.calls),
        table=table,
        changes=next((a.changes for a in reversed(done) if a.changes), ()),
        students_searched=searched[-1] if searched else None,
        prompt=session.prompt,
        asked_at=datetime.now(UTC),
    )


def _proof_ref(label: str, proof: Proof) -> ProofRef:
    return ProofRef(
        label=label,
        proof_item_id=proof.entry_id,
        student_id=proof.student_id,
        resume_id=proof.resume_id,
    )
