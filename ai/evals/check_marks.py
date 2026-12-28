"""What S4 gets wrong on the tuning jobs of E2, and at which step: the skill was never named, the
reader lost it, or the wrong group or resume was chosen. Spec: buildPlan.md sections 16.3 and 16.4.
"""

import json
from collections import Counter
from typing import Any

from evals.datasets import MADE, Dataset
from evals.datasets_e2 import LOCAL
from evals.engine_inputs import make_jobs, make_students
from evals.made.jobs import all_jobs
from evals.report import REPORTS, current_commit
from prism.engine.code_marks import code_mark
from prism.engine.match import StudentResult, code_marks, place_by_fit, rank_students
from prism.models.run import ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()
_USED = ("R", "U")  # letters in answers.json


def check_marks(data: Dataset) -> dict[str, Any]:
    answers = json.loads((MADE / "e2" / "answers.json").read_text())["jobs"]
    result = {
        "commit": current_commit(),
        "dataVersion": data.version,
        "marks": _compare_marks(data, answers),
        "groups": {},
        "bestResume": {},
    }
    lists = {order: _run(data, order) for order in ("FIT", "SCORE")}
    result["groups"] = {
        job_id: dict(Counter(r.group for r in found if r.student_id in data.right[job_id]))
        for job_id, found in lists["FIT"].items()
    }
    for order, found in lists.items():
        result["bestResume"][order] = _best_resume(found, answers)
    (REPORTS / "E2-S4-marks.json").write_text(json.dumps(result, indent=2) + "\n")
    return result


def _run(data: Dataset, order: Any) -> dict[str, tuple[StudentResult, ...]]:  # noqa: ANN401
    students = make_students(data)
    lists = {}
    for job_id, job in make_jobs(data).items():
        placed = place_by_fit(job, students, SETTINGS)
        marks = {
            resume.id: code_marks(job.checklist, resume, SETTINGS)
            for place in placed
            if place.fits
            for resume in place.student.resumes
        }
        lists[job_id] = rank_students(job.checklist, placed, marks, SETTINGS, order)
    return lists


def _compare_marks(data: Dataset, answers: dict[str, Any]) -> dict[str, Any]:
    """Only named-skill requirements: code doesn't answer the others."""
    facts = {row["id"]: row["facts"] for row in json.loads((LOCAL / "resumes.json").read_text())}
    needs = {need.id: need for job in all_jobs() for need in job.needs}
    seen: Counter[str] = Counter()
    for job_id, checklist in data.checklists.items():
        for resume_id, part in data.parts.items():
            letters = answers[job_id]["answers"][resume_id]
            for item, letter in zip(checklist.items, letters, strict=True):
                if item.check != "NAMED_SKILL":
                    continue
                said = _letter(code_mark(item, part.entries, SETTINGS))
                known = letter if letter in "RUL" else "N"
                seen["all"] += 1
                seen["right"] += said == known
                seen["wrongly used"] += said in _USED and known not in _USED
                if known not in _USED:
                    continue
                seen["really used"] += 1
                if said in _USED:
                    continue
                shown = [facts[resume_id].get(a) for a in needs[item.id].abilities]
                is_named = any(f and f["level"] in _USED and f["how"] == "named" for f in shown)
                seen["missed, though named"] += is_named
                seen["missed, tool never named"] += not is_named
    return dict(seen)


def _letter(mark: ItemMark) -> str:
    assert mark.chances is not None  # noqa: S101 - named-skill items always have chances
    return next(
        (letter for letter, key in zip("RUL", "abd", strict=True) if getattr(mark.chances, key)),
        "N",
    )


def _best_resume(
    lists: dict[str, tuple[StudentResult, ...]], answers: dict[str, Any]
) -> dict[str, int]:
    """Only students with more than one resume and something to show."""
    pairs = [
        (result.resume_id, answers[job_id]["bestResumes"][result.student_id])
        for job_id, results in lists.items()
        for result in results
        if result.resume_id and result.student_id in answers[job_id]["bestResumes"]
    ]
    return {"students": len(pairs), "right": sum(chosen in best for chosen, best in pairs)}
