"""Every question Prism asks an AI model about a JD. Spec: buildPlan.md section 10.0."""

import asyncio
import re
from dataclasses import dataclass
from functools import lru_cache

from prism.documents.jd import from_sorted, without_details
from prism.documents.jd_draft import problem_with
from prism.gateway.calls import Links
from prism.gateway.guardrails import YesNo
from prism.gateway.prompt_files import Prompt, load_prompt
from prism.gateway.service import Gateway
from prism.judge.roles import ROLE_SLOT, ROLES
from prism.models.jd import JdDraft, JdForm, JdReading, SortedJd
from prism.store.files import StoredFile

ORDER_FROM = 0.5
ROLE_FROM = 0.6
MAX_ROLES = 2


@dataclass(frozen=True)
class JdCheck:
    has_order: bool
    role_tags: tuple[str, ...]


def sort_text(gateway: Gateway, reading: JdReading, job_id: str) -> JdReading:
    """A JD that isn't on the form: AI copies its text into the form's boxes."""

    def problem(answer: SortedJd) -> str | None:
        form, left_out = from_sorted(answer, reading.text)
        if form.matching_text and not left_out:
            return None
        kept = sum(len(value.split("\n")) for value in form.model_dump().values() if value)
        if form.matching_text and left_out <= kept:
            return None
        return "The boxes must hold exact copies of the job description's own sentences."

    answer = gateway.extract(
        load_prompt("jd_sort.v1"),
        {"job_description": reading.text},
        SortedJd,
        names=[],
        links=Links(job_id=job_id),
        check=problem,
    ).value
    form, left_out = from_sorted(answer, reading.text)
    note = f"{left_out} lines were left out, because they were not in the JD"
    notes = (*reading.notes, note) if left_out else reading.notes
    return reading.model_copy(update={"form": form, "notes": notes})


def read_scan(gateway: Gateway, file: StoredFile, job_id: str) -> JdReading:
    """A JD that is only a picture: AI reads the PDF itself (D47)."""

    def problem(answer: SortedJd) -> str | None:
        has_text = from_sorted(answer, None)[0].matching_text
        return None if has_text else "The boxes are empty. Copy the text of the job description."

    answer = gateway.extract_jd_file(
        load_prompt("jd_sort.v1"),
        file,
        SortedJd,
        names=[],
        links=Links(job_id=job_id),
        check=problem,
    ).value
    form, _ = from_sorted(answer, None)
    text = "\n".join(value for value in answer.model_dump().values() if value)
    return JdReading(source="SCAN", form=form, text=without_details(text))


def draft_checklist(
    gateway: Gateway, form: JdForm, title: str, job_id: str, prompt: Prompt
) -> JdDraft:
    return asyncio.run(ask_for_draft(gateway, form, title, prompt, job_id))


async def ask_for_draft(
    gateway: Gateway, form: JdForm, title: str, prompt: Prompt, job_id: str | None = None
) -> JdDraft:
    done = await gateway.aextract(
        prompt,
        _model_input(form, title),
        JdDraft,
        names=[],
        links=Links(job_id=job_id),
        check=lambda draft: problem_with(draft, form),
    )
    return done.value


def check_jd(gateway: Gateway, reading: JdReading, title: str, job_id: str) -> JdCheck:
    """A separate model looks for orders, because a model can't report its own manipulation (D77).

    It sees the whole text of a JD that isn't on the form: the sorting step may have dropped one.
    """
    prompt, order, role = _check_questions()
    questions = {
        "order": YesNo(order),
        **{name: YesNo(role.replace(ROLE_SLOT, text)) for name, text in ROLES.items()},
    }
    data = (
        {"title": title, "job_description": reading.text}
        if reading.text
        else _model_input(reading.form, title)
    )
    # "upload": two small requests per JD may use the part of the day kept for new files.
    chances = gateway.decide(
        prompt, data, questions, names=[], links=Links(job_id=job_id), purpose="upload"
    ).yes
    likely = sorted(
        (name for name in ROLES if chances[name] >= ROLE_FROM), key=lambda n: -chances[n]
    )
    return JdCheck(chances["order"] >= ORDER_FROM, tuple(likely[:MAX_ROLES]))


def _model_input(form: JdForm, title: str) -> dict[str, str]:
    return {
        "title": title,
        "role_overview": form.role_overview,
        "looking_for": form.looking_for,
        "good_to_have": form.good_to_have,
    }


@lru_cache(maxsize=1)
def _check_questions() -> tuple[Prompt, str, str]:
    prompt = load_prompt("jd_check.v1")
    parts = re.split(r"^# (order|role)\n", prompt.text, flags=re.M)
    questions = dict(zip(parts[1::2], (part.strip() for part in parts[2::2]), strict=True))
    return prompt, questions["order"], questions["role"]
