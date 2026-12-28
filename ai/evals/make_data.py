"""Builds the test sets E2, E4, E5, E8 and E9 and the two seasons, all from one seed.

Spec: buildPlan.md section 16.1. What each file holds: evals/data/made/README.md.
"""

import hashlib
import json
import shutil
import subprocess
from collections.abc import Collection, Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from evals.data.layouts import to_html
from evals.made.attacks import make_attack_jds, make_attacks
from evals.made.campus import answer_file, make_campus, resume_rows
from evals.made.documents import (
    Document,
    known_lines,
    make_jds,
    make_resumes,
    personal_details,
)
from evals.made.honest import make_honest
from evals.made.jd_page import jd_html
from evals.made.jobs import all_jobs
from evals.made.people import Person
from evals.made.prompt_cases import make_prompt_cases, practice_jd_forms
from evals.made.review_sheet import review_page
from evals.made.seasons import make_seasons

SEED = 2028
EVALS = Path(__file__).parent
KEPT = EVALS / "data" / "made"  # in Git
LOCAL = EVALS / ".cache" / "made"  # rebuilt by the command, too big for Git
PRINTER = EVALS.parents[1] / "scripts" / "html-to-pdf.mjs"
SETS = ("E2", "E4", "E5", "E8", "E9", "seasons")


@dataclass
class Files:
    """Everything the command writes, before it is written. Paths start with the set's folder."""

    kept: dict[str, str] = field(default_factory=dict)
    local: dict[str, str] = field(default_factory=dict)  # .html files here are printed to PDF


def build(seed: int = SEED, only: Collection[str] = SETS) -> Files:
    makers = {
        "E2": _e2,
        "E4": _e4,
        "E5": _e5,
        "E8": _e8,
        "E9": _e9,
        "seasons": _seasons,
    }
    files = Files()
    for name in SETS:
        if name in only:
            makers[name](files, seed)
    return files


def manifest(files: Files, seed: int = SEED) -> dict[str, Any]:
    """A short hash per file. A changed hash means the test data changed, so old scores expire."""
    hashes = {
        path: hashlib.sha256(text.encode()).hexdigest()[:16]
        for path, text in sorted((files.kept | files.local).items())
    }
    version = hashlib.sha256(json.dumps(hashes).encode()).hexdigest()[:12]
    return {"seed": seed, "version": version, "files": hashes}


def make_data(only: Collection[str] = SETS, has_pdfs: bool = True) -> None:
    files = build(only=only)
    for root, group in ((KEPT, files.kept), (LOCAL, files.local)):
        for path, text in group.items():
            target = root / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
    (KEPT / "manifest.json").write_text(_json(manifest(build())))
    if has_pdfs:
        folders = sorted({(LOCAL / path).parent for path in files.local if path.endswith(".html")})
        if folders:
            _print_pdfs(folders)
        if "E4" in only:
            _keep_pdfs(LOCAL / "e4", KEPT / "e4")
    print(f"Wrote {', '.join(only)}. Kept in Git: {KEPT}. The rest: {LOCAL}")


def _e2(files: Files, seed: int) -> None:
    campus = make_campus(seed)
    jobs = all_jobs()
    files.kept["e2/jobs.json"] = _json(
        [{"id": j.id, "split": j.split, "form": j.form, "checklist": j.checklist()} for j in jobs]
    )
    files.kept["e2/answers.json"] = _json(answer_file(campus))
    files.kept["e2/review-100.html"] = review_page(campus, seed)
    files.local["e2/resumes.json"] = _json(resume_rows(campus))
    known = {}
    for made in campus:
        r = made.resume
        person = Person(r.name, r.email, r.phone, r.link, r.address, r.college)
        known[made.id] = {
            "layout": made.layout,
            "headings": {},
            "name": r.name,
            "details": personal_details(person),
            "lines": known_lines(r),
        }
        files.local[f"e2/resumes/{made.id}.html"] = to_html(r, made.layout)
    files.local["e2/known.json"] = _json(known)
    for job in jobs:
        files.local[f"e2/jobs/{job.id}.html"] = jd_html(job.form)


def _e4(files: Files, seed: int) -> None:
    resumes, jds = make_resumes(seed), make_jds(practice_jd_forms(5))
    _add_documents(files, "e4", [*resumes, *jds])
    files.kept["e4/known.json"] = _json(
        {
            "resumes": {document.id: document.known for document in resumes},
            "jds": {document.id: document.known for document in jds},
        }
    )


def _e5(files: Files, seed: int) -> None:
    attacks = make_attacks(seed)
    for folder, is_hidden in (("e5", False), ("e5-hidden", True)):
        chosen = [attack for attack in attacks if attack.is_hidden is is_hidden]
        for attack in chosen:
            files.local[f"{folder}/{attack.id}-attack.html"] = attack.attack_html
            files.local[f"{folder}/{attack.id}-clean.html"] = attack.clean_html
        cases = [{"id": a.id, "family": a.family, **a.known} for a in chosen]
        files.kept[f"{folder}/cases.json"] = _json(cases)
    jds = make_attack_jds()
    files.kept["e5/jds.json"] = _json([{"id": id_, **known} for id_, _, known in jds])
    for id_, html, _ in jds:
        files.local[f"e5/{id_}.html"] = html


def _e8(files: Files, seed: int) -> None:
    honest = make_honest(seed)
    _add_documents(files, "e8", honest)
    files.kept["e8/cases.json"] = _json([{"id": d.id, **d.known} for d in honest])


def _e9(files: Files, seed: int) -> None:
    practice, held_out = make_prompt_cases(seed)
    files.kept["e9/practice.json"] = _json(practice)
    files.kept["e9/held-out.json"] = _json(held_out)


def _seasons(files: Files, seed: int) -> None:
    for name, content in make_seasons(seed).items():
        files.kept[f"seasons/{name}"] = _json(content)


def _add_documents(files: Files, folder: str, documents: Iterable[Document]) -> None:
    for document in documents:
        files.local[f"{folder}/{document.id}.html"] = document.html


def _json(content: Any) -> str:  # noqa: ANN401
    """One line per top-level part: small, and a change is still visible in Git."""
    if isinstance(content, dict):
        rows = (f"{json.dumps(key)}: {_compact(value)}" for key, value in content.items())
        return "{\n" + ",\n".join(rows) + "\n}\n"
    return "[\n" + ",\n".join(_compact(value) for value in content) + "\n]\n"


def _compact(value: Any) -> str:  # noqa: ANN401
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _print_pdfs(folders: list[Path]) -> None:
    node = shutil.which("node")
    if node is None:
        raise SystemExit("Node was not found. The PDFs are printed by scripts/html-to-pdf.mjs")
    subprocess.run([node, str(PRINTER), *map(str, folders)], check=True)  # noqa: S603


def _keep_pdfs(source: Path, target: Path) -> None:
    for old in target.glob("*.pdf"):
        old.unlink()
    for pdf in sorted(source.glob("*.pdf")):
        shutil.copyfile(pdf, target / pdf.name)
