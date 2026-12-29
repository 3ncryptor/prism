"""The job "jd.draft": a JD's PDF becomes a draft checklist. Spec: buildPlan.md section 10.0.

Payload: {"jobId", "fileId", "version", "title", "usual"}. The last three may be left out.
`usual` is what the placement team usually asks for in this role, copied when the JD was uploaded.

Stage        What happens                                       What the screen can show
(none)       the PDF is read                                    "Reading the JD"
SCANNING     only for a PDF that is a picture: AI reads it      "Reading the JD"
SORTING      only for a JD that isn't on the form: AI sorts it  "Reading the JD"
DRAFTING     AI writes the requirements                         "Finding the requirements"
CHECKING     `checklists` holds the draft; AI looks for orders  the requirements, one by one
job DONE     the draft is complete
job FAILED   `checklists` holds an empty draft, and the job's error says why: write it by hand
"""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import Field

from prism.documents.added_skills import skills_with
from prism.documents.extract_text import UnreadablePdfError, extract_pages
from prism.documents.jd import read_jd
from prism.documents.jd_draft import ItemsDraft, draft_from_skills, tidy
from prism.documents.jd_rules import DraftRules, draft_rules
from prism.documents.usual import UsualCriteria, with_usual
from prism.gateway.errors import GatewayError, ModelBusy, ModelFailed, SettingMissing
from prism.gateway.service import Gateway, get_gateway
from prism.jobs.queue import MAX_ATTEMPTS, JobRecord
from prism.jobs.runner import JobError, PostponeJob, Step
from prism.judge.jd import check_jd, draft_checklist, read_scan, sort_text
from prism.models.base import Record
from prism.models.checklist import Checklist
from prism.models.jd import JdForm, JdReading
from prism.store.checklists import is_approved, save_check, save_draft
from prism.store.database import get_database
from prism.store.files import StoredFile, read_file
from prism.store.guidance import GuidanceStore
from prism.store.skills import read_added_skills

MAX_WAIT = timedelta(minutes=5)  # an officer is watching, so a busy model is not waited for longer

HIDDEN_NOTE = "This PDF has text that a reader can't see. It was removed and not used"
NO_AI_NOTE = "AI was not available. This draft lists only the skills the JD names"
NO_SORT_NOTE = (
    "This JD is not on the college form and AI was not available, so nothing is marked as a "
    "must-have and no rule was made"
)
NO_CHECK_NOTE = "The check for messages aimed at AI could not run. Please read the JD yourself"
SCAN_NOTE = (
    "This PDF is a picture, read by AI. Check every number. Its rules don't block anyone yet"
)
NO_TEXT = "This PDF is a picture and could not be read. Upload a PDF with real text"
NOTHING_FOUND = "No requirements were found in this JD. Add them by hand"

logger = logging.getLogger(__name__)


class Payload(Record):
    job_id: str = Field(min_length=1)
    file_id: str = Field(min_length=1)
    version: int = Field(default=1, ge=1)
    title: str = ""
    usual: UsualCriteria = UsualCriteria()


def draft_jd_step(job: JobRecord) -> Step:
    payload = Payload.model_validate(job.payload)
    if is_approved(get_database(), payload.job_id, payload.version):
        return Step.finish()  # a repeat after the officer was done
    if job.stage is None:
        return _read(job, payload)
    if job.stage == "SCANNING":
        return _next("DRAFTING", _read_picture(job, payload))
    reading = JdReading.model_validate(job.progress["reading"])
    if job.stage == "SORTING":
        return _sort(job, payload, reading)
    if job.stage == "DRAFTING":
        return _draft(job, payload, reading)
    return _check(job, payload, reading)


def _read(job: JobRecord, payload: Payload) -> Step:
    file = _open_file(job, payload)
    try:
        reading = read_jd(extract_pages(file.data, with_edges=True))
    except UnreadablePdfError as error:
        raise _give_up(job, payload, error.problem, str(error)) from error
    if reading is None:
        return Step.next("SCANNING", {})
    if reading.has_hidden_text:
        reading = _with_note(reading, HIDDEN_NOTE)
    return _next("DRAFTING" if reading.source == "FORM" else "SORTING", reading)


def _open_file(job: JobRecord, payload: Payload) -> StoredFile:
    file = read_file(get_database(), payload.file_id)
    if file is None or file.kind != "JD":
        raise _give_up(job, payload, "NO_FILE", "The JD's file was not found. Upload it again")
    return file


def _read_picture(job: JobRecord, payload: Payload) -> JdReading:
    file = _open_file(job, payload)
    reading = _ask(job, lambda gateway: read_scan(gateway, file, payload.job_id))
    if reading is None:
        raise _give_up(job, payload, "NO_TEXT", NO_TEXT)
    return _with_note(reading, SCAN_NOTE)


def _sort(job: JobRecord, payload: Payload, reading: JdReading) -> Step:
    done = _ask(job, lambda gateway: sort_text(gateway, reading, payload.job_id))
    if done is None:
        # Among the duties nothing becomes a must-have. Better than a wrong one.
        form = JdForm(role_overview=reading.text)
        done = _with_note(reading.model_copy(update={"form": form}), NO_SORT_NOTE)
    return _next("DRAFTING", done)


def _draft(job: JobRecord, payload: Payload, reading: JdReading) -> Step:
    form, skills = reading.form, skills_with(read_added_skills(get_database()))
    title = payload.title or form.designation
    prompt = GuidanceStore(get_database()).prompt("jd_extract")
    answer = _ask(
        job, lambda gateway: draft_checklist(gateway, form, title, payload.job_id, prompt)
    )
    items = tidy(answer, form, skills) if answer else draft_from_skills(form, skills)
    notes = [*reading.notes, *([] if answer else [NO_AI_NOTE]), *items.notes]
    if not items.items:
        notes.append(NOTHING_FOUND)
    rules = draft_rules(form.graduation_year, form.eligibility)
    if reading.source == "SCAN":
        rules = _not_blocking(rules)
    items, rules = with_usual(items, rules, payload.usual)
    draft = _checklist(payload, reading, items, rules, notes, "AI" if answer else "SKILL_LIST")
    if answer:
        draft = draft.model_copy(update={"draft_prompt": prompt.name})
    save_draft(get_database(), draft, job)
    return Step.next("CHECKING", {"reading": _dump(reading), "notes": list(draft.notes)})


def _check(job: JobRecord, payload: Payload, reading: JdReading) -> Step:
    title = payload.title or reading.form.designation
    check = _ask(job, lambda gateway: check_jd(gateway, reading, title, payload.job_id))
    changes: dict[str, Any] = (
        {"hasOrder": check.has_order, "roleTags": list(check.role_tags)}
        if check
        else {"notes": [*job.progress["notes"], NO_CHECK_NOTE]}
    )
    save_check(get_database(), payload.job_id, payload.version, changes, job)
    return Step.finish()


def _ask[T](job: JobRecord, ask: Callable[[Gateway], T]) -> T | None:
    """The answer, or None when AI can't give one soon. The draft then goes on without it."""
    try:
        return ask(get_gateway())
    except ModelBusy as error:
        now = datetime.now(UTC)
        if error.retry_at <= _started(job, now) + MAX_WAIT:
            raise PostponeJob(max(1.0, (error.retry_at - now).total_seconds()), "BUSY") from None
        reason = "busy"
    except ModelFailed as error:
        if job.attempts < MAX_ATTEMPTS:
            raise JobError("AI_FAILED", "The AI model did not answer") from None
        reason = error.reason
    except SettingMissing as error:
        reason = str(error)  # names the setting, never its value
    except GatewayError as error:  # off, daily limit, refused, or a wrong answer twice
        reason = type(error).__name__
    logger.warning("Job %s: going on without AI: %s", job.id, reason)
    return None


def _started(job: JobRecord, now: datetime) -> datetime:
    # MongoDB gives times without a zone. They are in UTC.
    return job.created_at.replace(tzinfo=UTC) if job.created_at else now


def _give_up(job: JobRecord, payload: Payload, code: str, message: str) -> JobError:
    """An empty draft, so that the officer has something to write in."""
    reading = JdReading(source="SCAN" if code == "NO_TEXT" else "TEXT", form=JdForm())
    items, rules = with_usual(ItemsDraft(), DraftRules(), payload.usual)
    draft = _checklist(payload, reading, items, rules, [message], "NOBODY")
    save_draft(get_database(), draft, job)
    return JobError(code, message, can_retry=False)


def _checklist(
    payload: Payload,
    reading: JdReading,
    items: ItemsDraft,
    rules: DraftRules,
    notes: list[str],
    drafted_by: str,
) -> Checklist:
    return Checklist(
        job_id=payload.job_id,
        version=payload.version,
        status="DRAFT",
        items=items.items,
        rules=rules.rules,
        not_checkable=items.not_checkable,
        unfair=items.unfair,
        has_order=None,  # until the check has looked
        jd_text=reading.form.matching_text,
        source=reading.source,
        drafted_by=drafted_by,
        notes=(*notes, *rules.notes),
        form=reading.form,
    )


def _not_blocking(rules: DraftRules) -> DraftRules:
    """A number misread from a picture must not remove anyone before the officer has seen it."""
    loose = tuple(rule.model_copy(update={"blocking": False}) for rule in rules.rules)
    return DraftRules(loose, rules.notes)


def _with_note(reading: JdReading, note: str) -> JdReading:
    return reading.model_copy(update={"notes": (*reading.notes, note)})


def _next(stage: str, reading: JdReading) -> Step:
    return Step.next(stage, {"reading": _dump(reading)})


def _dump(reading: JdReading) -> dict[str, Any]:
    return reading.model_dump(mode="json", by_alias=True)
