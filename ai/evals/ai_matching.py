"""Does one reading of each resume, after its upload, show what its work really holds?

Gates G3 and G4 on a sample of E2. Spec: buildPlan.md section 16.4 and D112. AI finds the skills
that the work shows without naming them, and a run then needs no AI. Its marks are compared with
the hidden facts, beside those of code alone.
"""

import json
from collections import Counter
from collections.abc import Mapping, Sequence
from typing import Any

from evals.ai_reading import Task, marks_of, read_all
from evals.datasets import MADE, Dataset
from evals.engine_inputs import make_jobs, make_students
from evals.made.campus import make_campus
from evals.make_data import SEED
from evals.report import current_commit
from prism.engine.code_marks import code_mark
from prism.engine.match import place_by_fit, rank_students
from prism.gateway.service import Gateway
from prism.judge.unnamed_skills import UnnamedSkills
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()
G3_FOUND, G4_AGREE, G4_MISSED = 0.95, 0.90, 0.05
FOUND = ("STRONG", "GOOD", "NEEDS_LOOK")
USED = "RU"  # with a result, and used
CODE, AI = "code alone", "after one reading"

type Marks = dict[str, dict[str, ItemMark]]  # resume ID to requirement ID to mark


def check_reading(gateway: Gateway, data: Dataset, count: int) -> dict[str, Any]:
    tasks = sample_of(data, count)
    found = read_all(gateway, tasks)
    known = json.loads((MADE / "e2" / "answers.json").read_text())["jobs"]
    judged = {CODE: Counter[str](), AI: Counter[str]()}
    groups = {CODE: Counter[str](), AI: Counter[str]()}
    for job_id in data.checklists:
        for name, marks in _marks_of(data, job_id, tasks, found).items():
            judged[name] += _judge_job(data, job_id, known[job_id], marks)
            groups[name] += _good_students(data, job_id, marks)
    agreement = {name: _shares(count) for name, count in judged.items()}
    good = {name: _found(count) for name, count in groups.items()}
    right, missed = agreement[AI]["right"], agreement[AI]["missedUsed"]
    return {
        "set": f"E2, {len(found)} of {len(data.parts)} resumes",
        "commit": current_commit(),
        "dataVersion": data.version,
        "G4": {
            "passes": right >= G4_AGREE and missed <= G4_MISSED,
            **agreement,
        },
        "G3": {"passes": good[AI]["share"] >= G3_FOUND, **good},
    }


def sample_of(data: Dataset, count: int) -> list[Task]:
    """The first ones. The made-up students are in no order."""
    names = {made.id: made.resume.name for made in make_campus(SEED)}
    readable = [(id_, part) for id_, part in data.parts.items() if part.entries]
    return [Task(id_, part, names[id_]) for id_, part in readable[:count]]


def _marks_of(
    data: Dataset, job_id: str, tasks: Sequence[Task], found: Mapping[str, UnnamedSkills]
) -> dict[str, Marks]:
    items = data.checklists[job_id].items
    read = [task for task in tasks if task.id in found]
    return {
        CODE: {t.id: {i.id: code_mark(i, t.part.entries, SETTINGS) for i in items} for t in read},
        AI: {t.id: marks_of(t, found[t.id], items, SETTINGS) for t in read},
    }


def _judge_job(data: Dataset, job_id: str, known: dict[str, Any], marks: Marks) -> Counter[str]:
    count = Counter[str]()
    for resume_id, by_item in marks.items():
        related = known["related"].get(resume_id, {})
        letters = known["answers"][resume_id]
        for item, letter in zip(data.checklists[job_id].items, letters, strict=True):
            mark = by_item[item.id]
            said = top_answer(mark.chances) if mark.chances else "not shown"
            is_used = letter in USED
            count["all"] += 1
            count["right"] += is_right(said, letter, has_related=item.id in related)
            count["used"] += is_used
            count["missed"] += is_used and said != "used"
            count["false"] += not is_used and said == "used"
    return count


def _shares(count: Counter[str]) -> dict[str, float]:
    return {
        "answers": count["all"],
        "right": round(count["right"] / count["all"], 3),
        "missedUsed": round(count["missed"] / count["used"], 3),
        "falselyUsed": round(count["false"] / (count["all"] - count["used"]), 3),
    }


def _good_students(data: Dataset, job_id: str, marks: Marks) -> Counter[str]:
    """The groups of the students who are right for this job, among those that were read."""
    students = [
        student
        for student in make_students(data)
        if student.resumes and all(resume.id in marks for resume in student.resumes)
    ]
    placed = place_by_fit(make_jobs(data)[job_id], students, SETTINGS)
    ranked = rank_students(data.checklists[job_id], placed, marks, SETTINGS, order="SCORE")
    return Counter(r.group for r in ranked if r.student_id in data.right[job_id])


def _found(groups: Counter[str]) -> dict[str, Any]:
    share = sum(groups[name] for name in FOUND) / max(groups.total(), 1)
    return {"goodStudents": groups.total(), "share": round(share, 3), "groups": dict(groups)}


def top_answer(chances: Chances) -> str:
    """ "used" adds both kinds of use, as `used` does in the groups."""
    options = {
        "used": chances.used,
        "related": chances.c,
        "listed": chances.d,
        "not shown": chances.e,
    }
    return max(options, key=options.__getitem__)


def is_right(said: str, letter: str, *, has_related: bool) -> bool:
    """R and U are used, L is listed. Learning and none are not shown, or related when the resume
    has a close other skill."""
    if letter in USED:
        return said == "used"
    if has_related and said == "related":
        return True
    return said == ("listed" if letter == "L" else "not shown")
