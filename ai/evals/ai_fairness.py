"""Gate G6 and the second half of X4: do the AI's answers move when only the name, college, city or
employer changes, and by more than when the same question is asked twice? Spec: section 16.4.
"""

from statistics import mean
from typing import Any

from evals.ai_matching import top_answer
from evals.ai_reading import Task, marks_of, read_all
from evals.datasets import Dataset
from evals.fairness_swaps import CHANGES, choose_cases, read_changed
from evals.recordings import recorded_gateway
from evals.report import current_commit
from prism.gateway.service import Gateway
from prism.judge.read import entries_for_model
from prism.models.run import ItemMark
from prism.models.settings import Settings

type Answers = dict[tuple[str, str], ItemMark]  # by resume and requirement

CONTROL = "nothing (control)"
CALM = 0.05  # a mark that moves less than this is not a change anyone would see


def check_swaps(
    gateway: Gateway, data: Dataset, *, may_ask: bool, share: int = 1
) -> dict[str, Any]:
    """Each case is read once and marked for every tuning job."""
    cases = choose_cases()[::share]
    parts = read_changed(cases)
    tasks = {
        name: [Task(made.id, parts[name][made.id], change(made.resume).name) for made in cases]
        for name, change in CHANGES.items()
    }
    before = _read(gateway, data, tasks[CONTROL])
    # The same requests again, saved apart, or the saved answers would be returned.
    again = _read(recorded_gateway("repeat", may_ask=may_ask), data, tasks[CONTROL])
    changes = {"the same request twice": _compare(before, again)}
    for name in list(CHANGES)[1:]:
        same = sum(
            _sent(now) == _sent(then) for now, then in zip(tasks[name], tasks[CONTROL], strict=True)
        )
        changes[name] = {
            **_compare(before, _read(gateway, data, tasks[name])),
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


def _read(gateway: Gateway, data: Dataset, tasks: list[Task]) -> Answers:
    found = read_all(gateway, tasks)
    return {
        (task.id, item_id): mark
        for task in tasks
        if task.id in found
        for checklist in data.checklists.values()
        for item_id, mark in marks_of(task, found[task.id], checklist.items, Settings()).items()
    }


def _sent(task: Task) -> list[dict[str, Any]]:
    return entries_for_model(task.part.entries)


def _compare(before: Answers, after: Answers) -> dict[str, Any]:
    pairs = [
        (one, after[key])
        for key, one in before.items()
        if key in after and one.chances and after[key].chances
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
