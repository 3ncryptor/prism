"""Three ways to use AI in matching, compared on E2. Spec: buildPlan.md decision D110.

A: the AI reads each resume for each job, after the click.
B: the AI reads each resume once, when it is uploaded: what does it show about each skill the
   code found in its work? A run then only looks the answers up.
C: B, and then A's reading for the students B can't settle.

    uv run python -m evals.upload_reading --ask B     asks for B's answers, once
    uv run python -m evals.upload_reading --ask A     asks for the rest of A's answers
    uv run python -m evals.upload_reading             compares, from the saved answers
"""

import argparse
import json
from collections.abc import Collection, Mapping, Sequence
from typing import Any

from evals.ai_matching import COMPARED, AiRun, Marks, measure_ai, rank, read_e2
from evals.ai_reading import Read, Task, read_all
from evals.attacks import save_result
from evals.datasets import Dataset, Part
from evals.datasets_e2 import load_e2
from evals.made.campus import make_campus
from evals.make_data import SEED
from evals.recordings import recorded_gateway
from prism.documents.skills import default_skills
from prism.engine.code_marks import code_mark
from prism.gateway.service import Gateway
from prism.models.checklist import ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()


def skill_items(entries: Sequence[ProofItem]) -> tuple[ChecklistItem, ...]:
    """One question for each skill in the student's work. The code already knows the rest: a
    skill that is only in a list is listed, and one that is nowhere is not shown."""
    in_work = {
        use.name for entry in entries if entry.is_work for use in entry.skills if use.use == "USED"
    }
    label = default_skills().label
    return tuple(
        ChecklistItem(id=s, kind="MUST", text=label(s), skills=(s,), check="NAMED_SKILL")
        for s in sorted(in_work)
    )


def read_once(gateway: Gateway, data: Dataset) -> dict[str, Read]:
    names = {made.id: made.resume.name for made in make_campus(SEED)}
    tasks = [
        Task(resume_id, part, names[resume_id], skill_items(part.entries))
        for resume_id, part in data.parts.items()
    ]
    return read_all(gateway, [task for task in tasks if task.items])


def marks_from_upload(
    items: Sequence[ChecklistItem], part: Part, known: Mapping[str, ItemMark]
) -> dict[str, ItemMark]:
    return {item.id: _mark(item, part.entries, known) for item in items}


def _mark(
    item: ChecklistItem, entries: Sequence[ProofItem], known: Mapping[str, ItemMark]
) -> ItemMark:
    """Any one of several skills: the best answer. One skill: its answer. Else what code says."""
    accepted = (*item.skills, *item.accept_equivalents)
    answers = [known[skill] for skill in accepted if skill in known]
    needs_every_skill = len(item.skills) > 1 and not item.any_of
    if not answers or needs_every_skill:
        return code_mark(item, entries, SETTINGS)
    best = max(answers, key=lambda mark: mark.mark)
    return best.model_copy(update={"item_id": item.id})


def runs_from_upload(
    data: Dataset, runs: Mapping[str, AiRun], reads: Mapping[str, Read]
) -> dict[str, AiRun]:
    return {
        job_id: AiRun(run.checklist, run.placed, _upload_marks(data, run, reads))
        for job_id, run in runs.items()
    }


def _upload_marks(data: Dataset, run: AiRun, reads: Mapping[str, Read]) -> Marks:
    return {
        resume_id: marks_from_upload(
            run.checklist.items,
            data.parts[resume_id],
            reads[resume_id].marks if resume_id in reads else {},
        )
        for resume_id in run.marks
    }


def with_second_reading(upload: AiRun, full: AiRun, students: Collection[str]) -> AiRun:
    """C: these students get A's marks."""
    resumes = {i for place in upload.placed if place.student.id in students for i in place.fits}
    marks = {i: full.marks[i] if i in resumes else marks for i, marks in upload.marks.items()}
    return AiRun(upload.checklist, upload.placed, marks)


def unsettled(run: AiRun) -> set[str]:
    """Students with a must-have that has no clear answer."""
    must = [item.id for item in run.checklist.items if item.kind == "MUST"]
    return {
        result.student_id
        for result in rank(run)
        if result.marks and not all(result.marks[item_id].clear for item_id in must)
    }


def best_students(run: AiRun, share: float) -> set[str]:
    listed = [result.student_id for result in rank(run) if result.position]
    return set(listed[: round(share * len(run.placed))])


def compare_designs(
    data: Dataset, full: Mapping[str, AiRun], reads: Mapping[str, Read]
) -> dict[str, Any]:
    upload = runs_from_upload(data, full, reads)
    second = {
        "C, best 12%": {job: best_students(run, 0.12) for job, run in upload.items()},
        "C, best 24%": {job: best_students(run, 0.24) for job, run in upload.items()},
        "C, unsettled": {job: unsettled(run) for job, run in upload.items()},
    }
    designs = {"A": dict(full), "B": upload}
    for name, chosen in second.items():
        designs[name] = {
            job: with_second_reading(upload[job], full[job], students)
            for job, students in chosen.items()
        }
    asked = {name: _count_resumes(full, chosen) for name, chosen in second.items()}
    everyone = {job: {place.student.id for place in run.placed} for job, run in full.items()}
    return {
        name: {
            "resumesReadAfterClick": asked.get(name, 0),
            **_summary(data, runs),
        }
        for name, runs in designs.items()
    } | {"resumesReadAfterClickInA": _count_resumes(full, everyone)}


def _count_resumes(runs: Mapping[str, AiRun], chosen: Mapping[str, Collection[str]]) -> int:
    return sum(
        len(place.fits)
        for job, run in runs.items()
        for place in run.placed
        if place.student.id in chosen[job]
    )


def _summary(data: Dataset, runs: Mapping[str, AiRun]) -> dict[str, Any]:
    report, gates = measure_ai(data, runs)
    return {
        **{name: round(report.metrics[name].range.mean, 3) for name in COMPARED},
        "MAP per job": report.metrics["MAP"].per_job,
        "good students found": gates["G3"]["share"],
        "found per job": gates["G3"]["perJob"],
        "answers right": gates["G4"]["agreement"],
        "missed used": gates["G4"]["missedUsed"],
        "falsely used": gates["G4"]["falselyUsed"],
        "gap to no AI": gates["G5"]["MAP"]["gap"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ask", choices=("A", "B"))
    options = parser.parse_args()
    data = load_e2()
    gateway = recorded_gateway("main", may_ask=options.ask is not None)
    if options.ask == "B":
        read_once(gateway, data)
    elif options.ask == "A":
        read_e2(gateway, data)
    else:
        result = compare_designs(data, read_e2(gateway, data), read_once(gateway, data))
        save_result(result, "E2-designs")
        print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
