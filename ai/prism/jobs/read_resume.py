"""The `resume.read` job: from an uploaded PDF to an active resume version.

Spec: buildPlan.md section 9. Six kinds of step, each safe to run twice:

1. No stage yet: read the file, split it and save the entries.
2. INDEXING: embed the next few entries until all have a vector, then the lines for matching.
3. ACTIVATING: point the resume at the new version. The student sees it as ready from here on.
4. READING_WORK: AI finds the skills that its work shows without naming them.
5. SUGGESTING and MATCHING: the roles it suits, and its place in jobs that are open.
6. REVIEWING: what the student could fix. Last, because everything else is needed sooner.

The web app adds the job (lib/services/resumeService.ts) with the payload {"resumeId": ...}.
"""

import hashlib
from datetime import UTC, datetime
from typing import Any, NoReturn

from prism.documents.added_skills import skills_with
from prism.documents.extract_text import UnreadablePdfError, extract_pages
from prism.documents.resume import (
    LOW_CONFIDENCE,
    PIPELINE_VERSION,
    NoTextError,
    Owner,
    ResumeReading,
    read_resume,
    redact_lines,
)
from prism.jobs.queue import JobRecord
from prism.jobs.read_work import read_new_resume
from prism.jobs.review_resume import review_after_reading
from prism.jobs.runner import JobError, Step
from prism.jobs.suggest_roles import suggest_roles_for
from prism.jobs.update_matches import update_matches
from prism.retrieval.embed import MODEL_NAME, count_tokens, embed_texts
from prism.retrieval.match_vectors import embed_resumes
from prism.retrieval.pieces import MAX_TOKENS, CountTokens, cut
from prism.store.database import get_database
from prism.store.files import read_file
from prism.store.resumes import ResumeGoneError, ResumeStore, StoredItem, to_binary
from prism.store.skills import read_added_skills

ITEMS_PER_STEP = 16
MAX_HEADING = 200  # characters
MAX_HIDDEN_TEXT = 5_000  # characters, enough for a person to see what was hidden
NO_TEXT = (
    "This PDF is a picture of a page, so Prism can't read it. "
    "Export it again as a PDF from Word or Google Docs."
)


def read_resume_step(job: JobRecord) -> Step:
    store = ResumeStore(get_database())
    resume_id = job.payload["resumeId"]
    try:
        resume = store.find(resume_id)
        version_id = f"{resume_id}:{resume['contentHash'][:16]}:{PIPELINE_VERSION}"
        # A new release may read files differently. Its version starts from the beginning.
        if job.progress.get("versionId") != version_id:
            return _read(store, job, resume, version_id)
        if job.stage == "INDEXING":
            return _embed(store, job, resume, version_id)
        if job.stage == "ACTIVATING":
            store.activate(job, resume_id, version_id)
            return Step.next("READING_WORK", {"versionId": version_id})
        if job.stage == "READING_WORK":
            read_new_resume(job, version_id)
            return Step.next("SUGGESTING", {"versionId": version_id})
        if job.stage == "SUGGESTING":
            suggest_roles_for(store, job, resume, version_id)
            return Step.next("MATCHING", {"versionId": version_id})
        if job.stage == "REVIEWING":
            review_after_reading(store, job, resume, version_id)
            return Step.finish()
        step = update_matches(job, student_id=resume["studentId"])
        return Step.next("REVIEWING", {"versionId": version_id}) if step.is_done else step
    except ResumeGoneError:
        return Step.finish()


def _read(store: ResumeStore, job: JobRecord, resume: dict[str, Any], version_id: str) -> Step:
    resume_id, student_id = resume["_id"], resume["studentId"]
    store.show_status(job, resume_id, "READING")
    file = read_file(get_database(), resume["fileId"])
    if file is None:
        _fail(
            store,
            job,
            resume_id,
            "FILE_MISSING",
            "The file is gone. Delete this resume and upload it again.",
        )
    name = store.student_name(student_id)
    if name is None:
        # Without the name it can't be removed from the text.
        _fail(store, job, resume_id, "NO_ACCOUNT", "This account no longer exists.")
    added = read_added_skills(get_database())
    try:
        pages = extract_pages(file.data)
        store.show_status(job, resume_id, "SPLITTING")
        owner = Owner(student_id, resume_id, version_id, name)
        reading = read_resume(pages, owner, skills_with(added), datetime.now(UTC).date())
    except UnreadablePdfError as error:
        # A slow file may only have met a busy machine, so the student may ask for another try.
        can_retry = error.problem == "SLOW"
        _fail(store, job, resume_id, error.problem, str(error), can_retry=can_retry)
    except NoTextError:
        _fail(store, job, resume_id, "NO_TEXT", NO_TEXT)
    store.save_version(
        job,
        resume_id,
        _version_record(resume, version_id, reading, name),
        reading.items,
        skills_version=added.version,
    )
    return Step.next("INDEXING", {"versionId": version_id, "done": 0})


def _version_record(
    resume: dict[str, Any], version_id: str, reading: ResumeReading, name: str
) -> dict[str, Any]:
    hidden = redact_lines(reading.hidden_text.split("\n"), name, ())
    return {
        "_id": version_id,
        "resumeId": resume["_id"],
        "studentId": resume["studentId"],
        "contentHash": resume["contentHash"],
        "pipelineVersion": PIPELINE_VERSION,
        "schemaVersion": 1,
        "itemCount": len(reading.items),
        "layoutConfidence": reading.layout_confidence,
        "needsCheck": reading.layout_confidence < LOW_CONFIDENCE,
        "hasHiddenText": reading.has_hidden_text,
        "hiddenText": hidden[:MAX_HIDDEN_TEXT],
        # The kinds only. Whoever sends a resume to AI must check `canSendToAi` first.
        "detailsLeft": sorted(reading.details_left),
        "canSendToAi": not reading.details_left,
        "aiReading": None,  # the entries are saved again without what AI found
    }


def _embed(store: ResumeStore, job: JobRecord, resume: dict[str, Any], version_id: str) -> Step:
    done = job.progress["done"]
    items = store.items_from(version_id, done, ITEMS_PER_STEP)
    if not items:
        ((pieces, lines),) = embed_resumes([store.text_of(version_id)], embed_texts)
        store.save_match_vectors(job, resume["_id"], version_id, MODEL_NAME, pieces, lines)
        return Step.next("ACTIVATING", {"versionId": version_id})

    texts = {item.id: texts_to_embed(item, count_tokens) for item in items}
    hashes = {item_id: _hash(pieces) for item_id, pieces in texts.items()}
    known = store.known_vectors(resume["studentId"], list(hashes.values()), MODEL_NAME)
    new = {hashes[item_id]: pieces for item_id, pieces in texts.items()}
    new = {text_hash: pieces for text_hash, pieces in new.items() if text_hash not in known}
    rows = iter(embed_texts([piece for pieces in new.values() for piece in pieces]))
    made = {text_hash: [to_binary(next(rows)) for _ in pieces] for text_hash, pieces in new.items()}
    vectors = {**known, **made}
    store.save_vectors(
        job,
        resume["_id"],
        MODEL_NAME,
        {item_id: (text_hash, vectors[text_hash]) for item_id, text_hash in hashes.items()},
    )
    return Step.next("INDEXING", {"versionId": version_id, "done": done + len(items)})


def texts_to_embed(item: StoredItem, count: CountTokens) -> list[str]:
    """The entry in pieces. Each starts with its type and title, so it makes sense alone."""
    kind = item.type.replace("_", " ").capitalize()
    title = item.title[:MAX_HEADING]
    room = MAX_TOKENS - count(f"{kind}: {title}")
    pieces = cut(item.text, count, room)
    return [
        f"{kind}: {piece}" if piece.startswith(title) else f"{kind}: {title}\n{piece}"
        for piece in pieces
    ]


def _hash(pieces: list[str]) -> str:
    return hashlib.sha256("\0".join(pieces).encode()).hexdigest()


def _fail(
    store: ResumeStore,
    job: JobRecord,
    resume_id: str,
    code: str,
    message: str,
    *,
    can_retry: bool = False,
) -> NoReturn:
    """Trying again by itself would give the same answer, so the job ends here."""
    store.fail(job, resume_id, {"code": code, "message": message, "canRetry": can_retry})
    raise JobError(code, message, can_retry=False)
