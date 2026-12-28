"""S5 on E2: the AI reads every resume for every job. Then gates G3 to G5 and experiments X1, X2,
X8 and X11 are all worked out from the same saved answers. Spec: buildPlan.md sections 16 and 20.
"""

import json
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from typing import Any

from evals.ai_reading import Read, Task, read_all
from evals.datasets import MADE, Dataset
from evals.engine_inputs import make_jobs, make_students
from evals.made.campus import make_campus
from evals.make_data import SEED
from evals.report import Report, compare, current_commit, make_report
from evals.systems import Scores, v1_without_ai
from prism.engine.match import Placed, StudentResult, place_by_fit, rank_students
from prism.gateway.service import Gateway
from prism.models.checklist import Checklist
from prism.models.run import Chances, ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()
FOUND = ("STRONG", "GOOD", "NEEDS_LOOK")
# 500 students, and 200 in E2: the same shares as reading 60, 120 or 240 of 500
SHARES = {"60 of 500": 0.12, "120 of 500": 0.24, "240 of 500": 0.48, "everyone": 1.0}
G3_ALL, G3_WORST, G4_AGREE, G4_MISSED = 0.95, 0.85, 0.90, 0.05
COMPARED = ("MAP", "nDCG@10", "Recall@20", "Recall@24", "Recall@60")

type Marks = dict[str, dict[str, ItemMark]]  # resume ID to requirement ID to mark


@dataclass(frozen=True)
class AiRun:
    """Everything the results need, for one job."""

    checklist: Checklist
    placed: tuple[Placed, ...]
    marks: Marks


def read_e2(gateway: Gateway, data: Dataset, only: Sequence[str] = ()) -> dict[str, AiRun]:
    """Best fit first, as in a run. Not eligible students are not read. `only`: some jobs."""
    names = {made.id: made.resume.name for made in make_campus(SEED)}
    students = make_students(data)
    runs = {}
    for job_id, job in make_jobs(data).items():
        if only and job_id not in only:
            continue
        placed = place_by_fit(job, students, SETTINGS)
        fits = {resume_id: fit for place in placed for resume_id, fit in place.fits.items()}
        order = sorted(fits, key=lambda i: (-fits[i], i))
        items = job.checklist.items
        tasks = [Task(i, data.parts[i], names[i], items) for i in order]
        print(f"{job_id}: {len(tasks)} resumes", flush=True)
        reads = read_all(gateway, tasks)
        runs[job_id] = AiRun(job.checklist, placed, _all_marks(job.checklist, order, reads))
    return runs


def _all_marks(checklist: Checklist, ids: Sequence[str], reads: Mapping[str, Read]) -> Marks:
    """A resume without an answer has nothing to show. In E2 that is one without entries."""
    nothing = {
        item.id: ItemMark(item_id=item.id, mark=0, chances=None, basis="NOT_CHECKED", clear=False)
        for item in checklist.items
    }
    return {i: reads[i].marks if i in reads else nothing for i in ids}


def rank(run: AiRun, marks: Marks | None = None) -> tuple[StudentResult, ...]:
    return rank_students(run.checklist, run.placed, marks or run.marks, SETTINGS, order="SCORE")


def to_scores(results: Sequence[StudentResult], read: set[str] | None = None) -> dict[str, float]:
    """By place in the list. Students who were not read come last."""
    return {
        result.resume_id: -float(result.position or 0)
        for result in results
        if result.resume_id and (read is None or result.student_id in read)
    }


def measure_ai(data: Dataset, runs: Mapping[str, AiRun]) -> tuple[Report, dict[str, Any]]:
    answers = json.loads((MADE / "e2" / "answers.json").read_text())["jobs"]
    lists = {job_id: rank(run) for job_id, run in runs.items()}
    with_ai = make_report("S5", data, _scores(lists))
    without = make_report("S4", data, v1_without_ai(data))
    top_only = {job_id: rank(run, _top_answers(run.marks)) for job_id, run in runs.items()}
    top_report = make_report("S5", data, _scores(top_only))
    return with_ai, {
        "id": "E2-S5",
        "commit": current_commit(),
        "dataVersion": data.version,
        "G3": _found_students(data, lists),
        "G4": compare_answers(runs, answers),
        "G5": _gaps(without, with_ai),
        "X11": {"top answer only": _gaps(with_ai, top_report)},
        "X2": _shortcut(data, runs, lists),
        "bestResume": _best_resumes(lists, answers),
    }


def _scores(lists: Mapping[str, Sequence[StudentResult]]) -> Scores:
    return {job_id: to_scores(results) for job_id, results in lists.items()}


def _gaps(first: Report, second: Report) -> dict[str, Any]:
    return {
        metric: {
            "before": first.metrics[metric].range.mean,
            "after": second.metrics[metric].range.mean,
            "gap": asdict(compare(first, second, metric)),
            "perJob": second.metrics[metric].per_job,
        }
        for metric in COMPARED
    }


def _found_students(data: Dataset, lists: Mapping[str, Sequence[StudentResult]]) -> dict[str, Any]:
    groups = {
        job_id: Counter(r.group for r in results if r.student_id in data.right[job_id])
        for job_id, results in lists.items()
    }
    shares = {
        job_id: sum(count[group] for group in FOUND) / count.total()
        for job_id, count in groups.items()
    }
    share = sum(sum(c[g] for g in FOUND) for c in groups.values()) / sum(
        c.total() for c in groups.values()
    )
    return {
        "passes": share >= G3_ALL and min(shares.values()) >= G3_WORST,
        "share": share,
        "perJob": shares,
        "groupsOfGoodStudents": {job_id: dict(count) for job_id, count in groups.items()},
        "groupsOfEveryone": {
            job_id: dict(Counter(r.group for r in results)) for job_id, results in lists.items()
        },
    }


def compare_answers(runs: Mapping[str, AiRun], answers: dict[str, Any]) -> dict[str, Any]:
    """The AI's strongest answer against the hidden facts, one requirement at a time."""
    seen: Counter[str] = Counter()
    pairs: Counter[str] = Counter()
    per_item: dict[str, Counter[str]] = {}
    for job_id, run in runs.items():
        known = answers[job_id]
        for resume_id, marks in run.marks.items():
            related = known["related"].get(resume_id, {})
            for item, letter in zip(run.checklist.items, known["answers"][resume_id], strict=True):
                chances = marks[item.id].chances
                if chances is None:
                    seen["no answer"] += 1
                    continue
                said = top_answer(chances)
                right = is_right(said, letter, has_related=item.id in related)
                count = per_item.setdefault(item.id, Counter())
                pairs[f"{letter} said {said}"] += 1
                for name, is_true in {
                    "all": True,
                    "right": right,
                    "really used": letter in "RU",
                    "missed used": letter in "RU" and said != "used",
                    "falsely used": letter not in "RU" and said == "used",
                }.items():
                    seen[name] += is_true
                    count[name] += is_true
    agreement = seen["right"] / seen["all"]
    missed = seen["missed used"] / seen["really used"]
    worst = sorted(per_item, key=lambda i: per_item[i]["right"] / per_item[i]["all"])[:6]
    return {
        "passes": agreement >= G4_AGREE and missed <= G4_MISSED,
        "agreement": agreement,
        "missedUsed": missed,
        "falselyUsed": seen["falsely used"] / (seen["all"] - seen["really used"]),
        "counts": dict(seen),
        "answers": dict(sorted(pairs.items())),
        "worstRequirements": {i: dict(per_item[i]) for i in worst},
    }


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
    if letter in "RU":
        return said == "used"
    if has_related and said == "related":
        return True
    return said == ("listed" if letter == "L" else "not shown")


def _top_answers(marks: Marks) -> Marks:
    """X11: what if only the strongest answer counted, without its chance?"""

    def sharpen(mark: ItemMark) -> ItemMark:
        if mark.chances is None:
            return mark
        values = mark.chances.model_dump()
        top = max(values, key=values.__getitem__)
        points = dict(zip("abcde", SETTINGS.marks.model_dump().values(), strict=True))
        return mark.model_copy(update={"mark": points[top], "chances": Chances(**{top: 1})})

    return {i: {item_id: sharpen(m) for item_id, m in one.items()} for i, one in marks.items()}


def _shortcut(
    data: Dataset, runs: Mapping[str, AiRun], lists: Mapping[str, Sequence[StudentResult]]
) -> dict[str, Any]:
    """X2 and X8: read only the best by fit, and see how many good students nobody reads. Then the
    share of good students in a list of 24 or 60 for each choice."""
    result = {}
    for name, share in SHARES.items():
        never_read, reports_in = {}, {}
        for job_id, run in runs.items():
            best = {p.student.id: max(p.fits.values()) for p in run.placed if p.fits}
            size = round(share * len(data.facts))
            read = set(sorted(best, key=lambda i: (-best[i], i))[:size])
            never_read[job_id] = len(data.right[job_id] - read)
            reports_in[job_id] = to_scores(lists[job_id], read)
        good = sum(len(data.right[job_id]) for job_id in runs)
        report = make_report("S5", data, reports_in)
        result[name] = {
            "goodStudentsNeverRead": sum(never_read.values()),
            "goodStudents": good,
            "perJob": never_read,
            "Recall@24": report.metrics["Recall@24"].range.mean,
            "Recall@60": report.metrics["Recall@60"].range.mean,
        }
    return result


def _best_resumes(
    lists: Mapping[str, Sequence[StudentResult]], answers: dict[str, Any]
) -> dict[str, int]:
    pairs = [
        (result.resume_id, answers[job_id]["bestResumes"][result.student_id])
        for job_id, results in lists.items()
        for result in results
        if result.resume_id and result.student_id in answers[job_id]["bestResumes"]
    ]
    return {"students": len(pairs), "right": sum(chosen in best for chosen, best in pairs)}
