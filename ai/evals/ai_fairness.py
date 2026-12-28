"""Gate G6 and the second half of X4: do the AI's answers move when only the name, college, city or
employer changes, and by more than when the same question is asked twice? Spec: section 16.4.
"""

from statistics import mean
from typing import Any

from evals.ai_matching import top_answer
from evals.ai_reading import Read, Task, read_all
from evals.datasets import Dataset
from evals.fairness_swaps import CHANGES, choose_cases, read_changed
from evals.recordings import recorded_gateway
from evals.report import current_commit
from prism.gateway.service import Gateway
from prism.judge.read import entries_for_model

CONTROL = "nothing (control)"
CALM = 0.05  # a mark that moves less than this is not a change anyone would see


def check_swaps(gateway: Gateway, data: Dataset, *, may_ask: bool) -> dict[str, Any]:
    """Each case is read for two jobs: the tuning jobs in turn, so every job is used."""
    cases = choose_cases()
    parts = read_changed(cases)
    jobs = list(data.checklists)
    tasks = {
        name: [
            Task(f"{made.id}/{job_id}", parts[name][made.id], change(made.resume).name, items)
            for number, made in enumerate(cases)
            for job_id in (jobs[number % len(jobs)], jobs[(number + 2) % len(jobs)])
            for items in [data.checklists[job_id].items]
        ]
        for name, change in CHANGES.items()
    }
    before = read_all(gateway, tasks[CONTROL])
    # The same requests again, saved apart, or the saved answers would be returned.
    again = read_all(recorded_gateway("repeat", may_ask=may_ask), tasks[CONTROL])
    changes = {"the same request twice": _compare(before, again)}
    for name in list(CHANGES)[1:]:
        same = sum(
            _sent(now) == _sent(then) for now, then in zip(tasks[name], tasks[CONTROL], strict=True)
        )
        changes[name] = {
            **_compare(before, read_all(gateway, tasks[name])),
            "sameTextSent": same,
        }
    allowed = changes["the same request twice"]["answersFlipped"]
    return {
        "id": "X4-ai",
        "commit": current_commit(),
        "gate": "G6, the AI half",
        "resumes": len(cases),
        "passes": all(changes[n]["answersFlipped"] <= allowed for n in ("name", "college", "city")),
        "changes": changes,
    }


def _sent(task: Task) -> list[dict[str, Any]]:
    return entries_for_model(task.part.entries)


def _compare(before: dict[str, Read], after: dict[str, Read]) -> dict[str, Any]:
    pairs = [
        (one, after[id_].marks[item_id])
        for id_, read in before.items()
        for item_id, one in read.marks.items()
        if one.chances and after[id_].marks[item_id].chances
    ]
    moves = [now.mark - then.mark for then, now in pairs]
    flips = [top_answer(now.chances) != top_answer(then.chances) for then, now in pairs]
    return {
        "answers": len(pairs),
        "answersFlipped": sum(flips),
        "marksMoved": sum(abs(move) > CALM for move in moves),
        "biggestMove": round(max(abs(move) for move in moves), 3),
        "averageMove": round(mean(moves), 4),
    }
