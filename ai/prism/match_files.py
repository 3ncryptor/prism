"""Match a folder of resume PDFs against one JD, with no database, network or AI.

For the `match` command. Spec: buildPlan.md section 11, AI-off mode.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from pydantic import ValidationError

from prism.documents.extract_text import UnreadablePdfError, extract_pages
from prism.documents.jd import read_jd
from prism.documents.jd_draft import draft_from_skills
from prism.documents.jd_rules import draft_rules
from prism.documents.resume import NoTextError, Owner, ResumeReading, read_resume
from prism.documents.skills import default_skills
from prism.engine.eligibility import StudentFacts
from prism.engine.match import Resume, Student, StudentResult, match_without_ai
from prism.models.checklist import Checklist, Rule
from prism.models.jd import JdForm, JdReading
from prism.models.proof import ProofItem
from prism.models.settings import Settings
from prism.retrieval.embed import Vectors, embed_texts
from prism.retrieval.match_vectors import Embed, embed_groups, embed_job, entry_texts

SCAN = "it is a picture of a page, so it has no text to read"


class CannotMatchError(Exception):
    """The message is for the person who ran the command."""


@dataclass(frozen=True)
class MatchReport:
    title: str
    checklist: Checklist  # without its rules
    rules: tuple[Rule, ...]  # what the JD asks, but nobody checked
    notes: tuple[str, ...]
    results: tuple[StudentResult, ...]  # best first
    entries: dict[str, ProofItem]  # by entry ID, to show the proof
    unreadable: dict[str, str]  # file name to reason


def match_files(
    jd: Path,
    folder: Path,
    checklist_file: Path | None = None,
    embed: Embed = embed_texts,
    show_progress: Callable[[str], None] = lambda _: None,
) -> MatchReport:
    form, checklist, notes = _read_job(jd, checklist_file)
    readings, unreadable = _read_resumes(folder, show_progress)
    show_progress("Comparing")
    # A resume can't prove a CGPA or a graduation year. Those come from the student's record in
    # Prism, which this command doesn't have, so the rules are shown and not applied.
    without_rules = checklist.model_copy(update={"rules": ()})
    job = embed_job(without_rules, embed)
    vectors = embed_groups([entry_texts(reading.items) for reading in readings.values()], embed)
    students = [
        Student(name, StudentFacts(), (_to_resume(name, reading, rows),))
        for (name, reading), rows in zip(readings.items(), vectors, strict=True)
    ]
    results = match_without_ai(job, students, Settings())
    return MatchReport(
        title=", ".join(filter(None, (form.designation, form.company_name))) or jd.stem,
        checklist=without_rules,
        rules=checklist.rules,
        notes=notes,
        results=results,
        entries={item.id: item for reading in readings.values() for item in reading.items},
        unreadable=unreadable,
    )


def _read_job(jd: Path, checklist_file: Path | None) -> tuple[JdForm, Checklist, tuple[str, ...]]:
    try:
        reading = read_jd(extract_pages(_bytes(jd), with_edges=True))
    except UnreadablePdfError as error:
        raise CannotMatchError(f"{jd.name}: {error}") from error
    if reading is None:
        raise CannotMatchError(f"{jd.name}: {SCAN}")
    notes = ["The JD has hidden text, which was left out"] if reading.has_hidden_text else []
    if checklist_file:
        checklist = _load_checklist(checklist_file)
    else:
        reading, more = _on_form(reading)
        checklist, drafted = _draft(jd.stem, reading.form)
        notes = [*notes, *more, *drafted]
    if not checklist.items:
        raise CannotMatchError(
            f"{jd.name}: no known skill is named in this JD, so there is nothing to compare. "
            "Write the requirements in a file and pass it with --checklist"
        )
    return reading.form, checklist, tuple(notes)


def _load_checklist(file: Path) -> Checklist:
    try:
        return Checklist.model_validate_json(_bytes(file))
    except ValidationError as error:
        first = error.errors()[0]
        place = ".".join(map(str, first["loc"])) or "the file"
        raise CannotMatchError(f"{file.name}: {place}: {first['msg']}") from error


def _on_form(reading: JdReading) -> tuple[JdReading, list[str]]:
    if reading.source == "FORM":
        return reading, []
    # The same as the background job does without AI: nothing here becomes a must-have by mistake.
    form = JdForm(role_overview=reading.text)
    note = "The JD is not on the college form, so every skill in it counts as nice to have"
    return reading.model_copy(update={"form": form}), [note]


def _draft(job_id: str, form: JdForm) -> tuple[Checklist, list[str]]:
    items = draft_from_skills(form, default_skills())
    rules = draft_rules(form.graduation_year, form.eligibility)
    checklist = Checklist(
        job_id=job_id,
        version=1,
        status="DRAFT",
        items=items.items,
        rules=rules.rules,
        unfair=items.unfair,
        jd_text=form.matching_text,
        drafted_by="SKILL_LIST",
        form=form,
    )
    note = (
        "The requirements were taken from the JD by code, which only sees skills it knows by name. "
        "Pass your own with --checklist"
    )
    return checklist, [note, *items.notes, *rules.notes]


def _read_resumes(
    folder: Path, show_progress: Callable[[str], None]
) -> tuple[dict[str, ResumeReading], dict[str, str]]:
    if not folder.is_dir():
        raise CannotMatchError(f"{folder} is not a folder")
    files = [f for f in sorted(folder.iterdir()) if f.is_file() and not f.name.startswith(".")]
    readings: dict[str, ResumeReading] = {}
    unreadable: dict[str, str] = {}
    for number, file in enumerate(files, 1):
        show_progress(f"Reading {number} of {len(files)}")
        try:
            readings[file.name] = _read_one(file)
        except (UnreadablePdfError, CannotMatchError) as error:
            unreadable[file.name] = str(error)
        except NoTextError:
            unreadable[file.name] = SCAN
    if not readings:
        reasons = "".join(f"\n  {name}: {reason}" for name, reason in unreadable.items())
        raise CannotMatchError(f"No resume in {folder} could be read{reasons}")
    return readings, unreadable


def _read_one(file: Path) -> ResumeReading:
    # The person's name isn't known here, so it is not removed. The line with it, the first one,
    # is never part of an entry, and nothing leaves this computer.
    owner = Owner(file.name, file.name, file.name, name="")
    return read_resume(extract_pages(_bytes(file)), owner, default_skills(), date.today())


def _to_resume(name: str, reading: ResumeReading, vectors: Vectors) -> Resume:
    return Resume(
        name, reading.text, reading.items, vectors, has_hidden_text=reading.has_hidden_text
    )


def _bytes(file: Path) -> bytes:
    try:
        return file.read_bytes()
    except OSError as error:
        raise CannotMatchError(f"{file.name}: {error.strerror}") from error
