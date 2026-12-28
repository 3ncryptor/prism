"""The shape of a test set that ranks resumes, and the public set E1. E2 is in datasets_e2.py.

Spec: buildPlan.md section 16.1.
"""

import hashlib
import io
import re
import urllib.request
import zipfile
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from evals.split_e1 import split_job, split_resume
from prism.engine.eligibility import StudentFacts, check_rules, eligibility
from prism.models.checklist import Checklist
from prism.models.proof import ProofItem

CACHE = Path(__file__).parent / ".cache"
MADE = Path(__file__).parent / "data" / "made"

E1_URL = "https://zenodo.org/api/records/19652670/files/TaskA.zip/content"
E1_SHA256 = "3437ef0437b0f603a15c5e3f8e62e3450ba24cb2bbbdbc5ad328829bbce0e179"
E1_FOLDER = "TaskA/development/en/"
E1_MAX_BYTES = 10_000_000

_CONTACT = re.compile(r"\S+@\S+|https?://\S+|\S*(?:linkedin|github)\.com\S*|\+?\d[\d ()-]{8,}\d")
_HEADER_LINES = 15  # the name and address block is never longer than this in E1


@dataclass(frozen=True)
class Part:
    """A resume with its entries."""

    student_id: str
    role: str | None
    text: str
    entries: tuple[ProofItem, ...]
    has_hidden_text: bool = False


@dataclass(frozen=True)
class Dataset:
    """S1 and S2 need only the texts. S3 and S4 also need the parts and the checklists."""

    name: str
    version: str
    jobs: dict[str, str]
    resumes: dict[str, str]
    right: dict[str, set[str]]  # job ID to the students that fit it. In E1 a resume is a student
    titles: Mapping[str, str] = field(default_factory=dict)  # job ID to job title
    checklists: Mapping[str, Checklist] = field(default_factory=dict)
    parts: Mapping[str, Part] = field(default_factory=dict)
    facts: Mapping[str, StudentFacts] = field(default_factory=dict)  # by student. None in E1

    def student_of(self, resume_id: str) -> str:
        return self.parts[resume_id].student_id if self.parts else resume_id

    def excluded(self, job_id: str) -> set[str]:
        """Students a rule of the job excludes. They are left out for every system alike, so that
        no system looks better only because it checks the graduation year."""
        rules = self.checklists[job_id].rules if self.facts else ()
        return {
            student_id
            for student_id, facts in self.facts.items()
            if eligibility(check_rules(rules, facts)) == "NOT_ELIGIBLE"
        }


def load_e1() -> Dataset:
    """TalentCLEF 2026 Task A, English, CC BY 4.0. Downloaded once, 3.7 MB, into evals/.cache."""
    saved = CACHE / "talentclef-2026-task-a.zip"
    if not saved.exists():
        data = _download(E1_URL, E1_MAX_BYTES)
        _check_hash(data)
        CACHE.mkdir(exist_ok=True)
        saved.write_bytes(data)
    data = saved.read_bytes()
    _check_hash(data)
    return parse_e1(data)


def parse_e1(archive: bytes) -> Dataset:
    jobs: dict[str, str] = {}
    resumes: dict[str, str] = {}
    right: dict[str, set[str]] = {}
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        for name in files.namelist():
            if not name.startswith(E1_FOLDER) or name.endswith("/"):
                continue
            folder, _, item = name.removeprefix(E1_FOLDER).rpartition("/")
            text = files.read(name).decode("utf-8", errors="replace")
            if folder == "queries":
                jobs[item] = text
            elif folder == "corpus":
                resumes[item] = without_personal_details(text)
            elif item == "qrels.tsv":
                right = _parse_answers(text)
    if set(right) != set(jobs) or not all(ids <= resumes.keys() for ids in right.values()):
        raise ValueError("E1 answers name a job or resume that is not in the files")
    return Dataset(
        name="E1",
        version=E1_SHA256[:12],
        jobs=jobs,
        resumes=resumes,
        right=right,
        titles={job_id: _title(text) for job_id, text in jobs.items()},
        checklists={job_id: split_job(job_id, text) for job_id, text in jobs.items()},
        parts={i: Part(i, None, text, split_resume(i, text)) for i, text in resumes.items()},
    )


def _title(job: str) -> str:
    """The first line, except in the one job that starts with "We are seeking a ... to join"."""
    first = job.strip().split("\n")[0]
    named = re.match(r"We are seeking an? (.+?) to join", first)
    return named[1] if named else first


def without_personal_details(text: str) -> str:
    """For E1's plain layout only: drops the header, name and contacts. Real use: redact.py."""
    lines = text.splitlines()
    name = lines[0].strip() if lines else ""
    headings = (n for n, line in enumerate(lines[:_HEADER_LINES]) if n and _is_heading(line))
    body = _CONTACT.sub("", "\n".join(lines[next(headings, 1) :]))
    for part in name.split():
        if len(part) > 2:
            body = re.sub(rf"\b{re.escape(part)}\b", "", body, flags=re.IGNORECASE)
    return body


def _is_heading(line: str) -> bool:
    return line.strip().isupper() and 4 < len(line.strip()) < 50


def _parse_answers(text: str) -> dict[str, set[str]]:
    right: dict[str, set[str]] = {}
    for line in text.splitlines():
        job, _, resume, relevance = line.split("\t")
        if int(relevance) > 0:
            right.setdefault(job, set()).add(resume)
    return right


def _download(url: str, max_bytes: int) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as response:  # noqa: S310 - fixed https address
        data = response.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError("download is larger than expected")
    return data


def _check_hash(data: bytes) -> None:
    if hashlib.sha256(data).hexdigest() != E1_SHA256:
        raise ValueError("E1 file has changed or is damaged. Delete evals/.cache and try again")
