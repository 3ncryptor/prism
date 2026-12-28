"""E2 as Prism sees it: the 400 made-up PDFs, read by the real resume reader.

The right answers come from the hidden facts, never from Prism. Reading takes about a minute, so
the result is kept in evals/.cache until the reader or the PDFs change.
"""

import hashlib
import json
from datetime import date
from pathlib import Path
from typing import Literal

from pydantic import TypeAdapter

from evals.datasets import CACHE, MADE, Dataset, Part
from prism.documents.pdf_words import read_pages
from prism.documents.resume import NoTextError, Owner, read_resume
from prism.documents.skills import SKILL_FILE, default_skills
from prism.engine.eligibility import StudentFacts
from prism.models.checklist import Checklist

LOCAL = CACHE / "made" / "e2"
READER = Path(__file__).parents[1] / "prism" / "documents"
TODAY = date(2027, 12, 1)  # fixed, or "Present" would give new months every day

_PARTS = TypeAdapter(dict[str, Part])


def load_e2(split: Literal["tuning", "final"] = "tuning") -> Dataset:
    """The unit is a student, who counts with their best resume. Use "final" once per milestone,
    and write down each use.
    """
    if not (LOCAL / "known.json").exists():
        raise SystemExit("E2 is not built yet. Run: uv run python -m evals make-data")
    answers = json.loads((MADE / "e2" / "answers.json").read_text())
    jobs = {job["id"]: job for job in json.loads((MADE / "e2" / "jobs.json").read_text())}
    chosen = [job_id for job_id, job in jobs.items() if job["split"] == split]
    version = _version()
    checklists = {i: Checklist.model_validate(jobs[i]["checklist"]) for i in chosen}
    parts = _read_all(version)
    return Dataset(
        name="E2" if split == "tuning" else "E2-final",
        version=version,
        jobs={job_id: checklist.jd_text for job_id, checklist in checklists.items()},
        resumes={resume_id: part.text for resume_id, part in parts.items()},
        right={job_id: set(answers["jobs"][job_id]["goodStudents"]) for job_id in chosen},
        titles={job_id: jobs[job_id]["form"]["Designation"] for job_id in chosen},
        checklists=checklists,
        parts=parts,
        facts={
            row["id"]: StudentFacts(cgpa=row["cgpa"], branch=row["branch"], batch=row["batch"])
            for row in answers["students"]
        },
    )


def _read_all(version: str) -> dict[str, Part]:
    saved = CACHE / f"e2-read-{version}.json"
    if saved.exists():
        return _PARTS.validate_json(saved.read_bytes())
    print("Reading the 400 PDFs of E2, once. This takes about a minute")
    known = json.loads((LOCAL / "known.json").read_text())
    roles = {row["id"]: row for row in json.loads((LOCAL / "resumes.json").read_text())}
    folder = LOCAL / "resumes"
    parts = {
        id_: read_part(
            folder / f"{id_}.pdf", row["name"], roles[id_]["studentId"], roles[id_]["role"]
        )
        for id_, row in known.items()
    }
    saved.write_bytes(_PARTS.dump_json(parts))
    return parts


def read_part(pdf: Path, name: str, student_id: str, role: str) -> Part:
    owner = Owner(student_id, pdf.stem, pdf.stem, name)
    try:
        pages = read_pages(pdf.read_bytes(), max_pages=10, max_characters=200_000)
        reading = read_resume(pages, owner, default_skills(), TODAY)
    except NoTextError:
        return Part(student_id, role, text="", entries=())
    return Part(student_id, role, reading.text, reading.items, reading.has_hidden_text)


def _version() -> str:
    """Changes with the test data, the reader or the skill list, so old results are not mixed."""
    made = json.loads((MADE / "manifest.json").read_text())["version"]
    code = b"".join(path.read_bytes() for path in [*sorted(READER.glob("*.py")), SKILL_FILE])
    return f"{made}-{hashlib.sha256(code).hexdigest()[:8]}"
