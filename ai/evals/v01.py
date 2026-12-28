"""S3: the matching code of v0.1, taken from Git and run unchanged. Spec: section 16.2.

v0.1 needed Gemini twice: to turn each resume and JD into fields, and to embed them. Both cost
requests, so here they are replaced by what v1 has for free. That changes what S3 measures: it is
v0.1's scoring rules, not the whole v0.1 product.

- Fields come from our reader and from the approved checklist. The checklist is better than what
  v0.1 had, and skills marked as "learning" are left out, which v0.1 didn't do.
- Vectors come from our local model. v0.1's cutoffs (0.55, 0.75, 0.85) were set for Gemini, and
  similarities from another model lie elsewhere, so its "similar enough" steps may be off.
"""

import io
import json
import shutil
import subprocess
import tarfile
from pathlib import Path
from typing import Any

import numpy as np

from evals.datasets import CACHE, Dataset, Part
from evals.vectors import cached_embed
from prism.documents.skills import default_skills
from prism.models.checklist import Checklist, ChecklistItem
from prism.models.proof import ProofItem

COMMIT = "638a06d"
RUNNER = Path(__file__).with_name("v01_run.mjs")
_NEEDED = ("lib/matching", "lib/config", "lib/schemas")
_BASE = {"certifications": [], "achievements": [], "coursework": [], "education": []}


def v01_scores(data: Dataset) -> dict[str, dict[str, float]]:
    """A student without a resume for the job's role gets no score: v0.1 never looks at them."""
    jobs = [_job(job_id, checklist) for job_id, checklist in data.checklists.items()]
    students = _students(data, jobs)
    node = shutil.which("node")
    if node is None:
        raise SystemExit("S3 runs the old TypeScript code and needs Node 24")
    done = subprocess.run(  # noqa: S603 - fixed program and arguments
        [node, "--no-warnings", str(RUNNER), str(_old_code())],
        input=json.dumps({"jobs": jobs, "students": students}),
        capture_output=True,
        text=True,
        check=False,
    )
    if done.returncode != 0:
        raise SystemExit(f"v0.1 stopped: {done.stderr.strip()[-500:]}")
    return json.loads(done.stdout)


def _old_code() -> Path:
    folder = CACHE / f"v01-{COMMIT}"
    if not folder.exists():
        root = Path(__file__).parents[2]
        command = ["git", "-C", str(root), "archive", COMMIT, *_NEEDED]
        archive = subprocess.run(command, capture_output=True, check=True)  # noqa: S603
        with tarfile.open(fileobj=io.BytesIO(archive.stdout)) as files:
            files.extractall(folder, filter="data")
    return folder


def _job(job_id: str, checklist: Checklist) -> dict[str, Any]:
    must = [_needs(item, "MANDATORY") for item in checklist.items if item.kind == "MUST"]
    nice = [_needs(item, "MEDIUM") for item in checklist.items if item.kind == "NICE"]
    reading = [
        {"description": item.text, "importance": "HIGH" if item.kind == "MUST" else "MEDIUM"}
        for item in checklist.items
        if item.check == "NEEDS_READING"
    ]
    # In our form the duties are the first box, one per line.
    duties = [line for line in checklist.jd_text.split("\n\n")[0].split("\n") if line.strip()]
    profile = {
        "requiredSkills": [need for needs in must for need in needs],
        "preferredSkills": [need for needs in nice for need in needs],
        "responsibilities": duties if checklist.role_tags else [],
        "semanticRequirements": reading,
        "constraints": [],
    }
    return {
        "id": job_id,
        "role": checklist.role_tags[0] if checklist.role_tags else None,
        "profile": profile,
        "keys": [key for key, _ in _job_features(profile)],
    }


def _needs(item: ChecklistItem, importance: str) -> list[dict[str, str]]:
    """v0.1 has no "any one of": each option becomes a requirement of its own."""
    return [
        {
            "name": default_skills().by_name[skill].label,
            "canonicalName": skill,
            "category": "OTHER",
            "importance": importance,
        }
        for skill in item.skills
    ]


def _job_features(profile: dict[str, Any]) -> list[tuple[str, str]]:
    """The key and text of everything v0.1 looks up by similarity (its embeddingService.ts)."""
    skills = [*profile["requiredSkills"], *profile["preferredSkills"]]
    return [
        *((f"SKILL:{need['canonicalName']}", need["name"]) for need in skills),
        *((f"RESPONSIBILITY:{n}", text) for n, text in enumerate(profile["responsibilities"])),
        *(
            (f"SEMANTIC_REQUIREMENT:{n}", need["description"])
            for n, need in enumerate(profile["semanticRequirements"])
        ),
    ]


def _students(data: Dataset, jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    resumes: dict[str, list[tuple[str, Part]]] = {}
    for resume_id, part in data.parts.items():
        resumes.setdefault(part.student_id, []).append((resume_id, part))
    # v0.1 searches everything a student uploaded, not only the resume it scores.
    features = {s: [f for _, part in own for f in _features(part)] for s, own in resumes.items()}
    rows = iter(cached_embed([text for own in features.values() for _, text in own]))
    vectors = {s: np.array([next(rows) for _ in own]) for s, own in features.items()}
    asked = {
        job["id"]: cached_embed([text for _, text in _job_features(job["profile"])]) for job in jobs
    }
    return [
        {
            "resumes": [
                {"id": i, "jobRole": part.role, "profile": _profile(part)} for i, part in own
            ],
            "found": {
                job_id: _two_best(wanted, vectors[student], [kind for kind, _ in features[student]])
                for job_id, wanted in asked.items()
            },
        }
        for student, own in resumes.items()
    ]


def _features(part: Part) -> list[tuple[str, str]]:
    skills = [("SKILL", default_skills().by_name[name].label) for name in _skills(part)]
    kinds = {"PROJECT": "PROJECT", "CLUB": "PROJECT", "JOB": "EXPERIENCE"}
    return [*skills, *((kinds[e.type], e.text) for e in part.entries if e.type in kinds)]


def _two_best(wanted: np.ndarray, own: np.ndarray, kinds: list[str]) -> list[list[Any]]:
    if len(own) == 0:
        return [[0.0, 0.0, "SKILL"] for _ in wanted]
    similar = wanted @ own.T
    order = np.argsort(-similar, axis=1, kind="stable")
    return [
        [float(row[best[0]]), float(row[best[1]]) if len(best) > 1 else 0.0, kinds[best[0]]]
        for row, best in zip(similar, order, strict=True)
    ]


def _profile(part: Part) -> dict[str, Any]:
    work: dict[str, list[dict[str, Any]]] = {"PROJECT": [], "JOB": []}
    for entry in part.entries:
        if entry.type in ("PROJECT", "JOB", "CLUB"):
            work["JOB" if entry.type == "JOB" else "PROJECT"].append(_work(entry))
    listed = {"CERTIFICATE": "name", "ACHIEVEMENT": "title"}
    lines = {
        kind: [{key: line} for e in part.entries if e.type == kind for line in e.text.split("\n")]
        for kind, key in listed.items()
    }
    return {
        **_BASE,
        "skills": [{"name": n, "canonicalName": n, "evidence": [n]} for n in _skills(part)],
        "projects": work["PROJECT"],
        "experience": work["JOB"],
        "certifications": lines["CERTIFICATE"],
        "achievements": lines["ACHIEVEMENT"],
    }


def _work(entry: ProofItem) -> dict[str, Any]:
    return {"role": entry.title, "description": entry.text, "months": entry.months}


def _skills(part: Part) -> list[str]:
    uses = (use for entry in part.entries for use in entry.skills if use.use != "LEARNING")
    return sorted({use.name for use in uses})
