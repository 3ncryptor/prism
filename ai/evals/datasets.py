"""Load the test sets that rank resumes: E1 and E2. Spec: buildPlan.md section 16.1."""

import hashlib
import io
import json
import re
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

CACHE = Path(__file__).parent / ".cache"
MADE = Path(__file__).parent / "data" / "made"

E1_URL = "https://zenodo.org/api/records/19652670/files/TaskA.zip/content"
E1_SHA256 = "3437ef0437b0f603a15c5e3f8e62e3450ba24cb2bbbdbc5ad328829bbce0e179"
E1_FOLDER = "TaskA/development/en/"
E1_MAX_BYTES = 10_000_000

_CONTACT = re.compile(r"\S+@\S+|https?://\S+|\S*(?:linkedin|github)\.com\S*|\+?\d[\d ()-]{8,}\d")
_HEADER_LINES = 15  # the name and address block is never longer than this in E1


@dataclass(frozen=True)
class Dataset:
    name: str
    version: str
    jobs: dict[str, str]
    resumes: dict[str, str]
    right: dict[str, set[str]]  # job ID to the IDs of the resumes that fit it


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
    return Dataset("E1", E1_SHA256[:12], jobs, resumes, right)


def load_e2(split: Literal["tuning", "final"] = "tuning") -> Dataset:
    """The made-up campus set. The right resumes for a job are those of its good students that
    show enough themselves. Use "final" once per milestone, and write down each use.
    """
    texts = CACHE / "made" / "e2" / "resumes.json"
    if not texts.exists():
        raise SystemExit("E2 is not built yet. Run: uv run python -m evals make-data")
    answers = json.loads((MADE / "e2" / "answers.json").read_text())
    jobs = {job["id"]: job for job in json.loads((MADE / "e2" / "jobs.json").read_text())}
    chosen = [job_id for job_id, job in jobs.items() if job["split"] == split]
    return Dataset(
        name="E2" if split == "tuning" else "E2-final",
        version=json.loads((MADE / "manifest.json").read_text())["version"],
        jobs={job_id: jobs[job_id]["checklist"]["jdText"] for job_id in chosen},
        resumes={row["id"]: row["text"] for row in json.loads(texts.read_text())},
        right={job_id: set(answers["jobs"][job_id]["goodResumes"]) for job_id in chosen},
    )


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
