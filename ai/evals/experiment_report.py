"""Runs the experiments, and writes one JSON file for each and one readable page for all."""

import json
from collections.abc import Mapping
from dataclasses import asdict
from typing import Any

from evals.datasets import Dataset
from evals.experiments import (
    EXPERIMENTS,
    TAG_RULES,
    Experiment,
    resumes_checked,
    with_general_resumes,
)
from evals.report import REPORTS, compare, current_commit, make_report

SHOWN = ("MAP", "Recall@24", "Recall@60", "Recall@120")
PAGE = REPORTS / "experiments.md"


def run_experiment(experiment: Experiment, sets: Mapping[str, Dataset]) -> dict[str, Any]:
    results = {name: _run_on(experiment, sets[name]) for name in experiment.sets}
    return {
        "id": experiment.id,
        "question": experiment.question,
        "rule": experiment.rule,
        "note": experiment.note,
        "decision": experiment.decision,
        "commit": current_commit(),
        "sets": results,
    }


def _run_on(experiment: Experiment, data: Dataset) -> dict[str, Any]:
    reports = {name: make_report(name, data, s) for name, s in experiment.run(data).items()}
    today = next(iter(reports.values()))
    trials = {
        name: {
            metric: {
                **asdict(report.metrics[metric].range),
                "perJob": report.metrics[metric].per_job,
                "gap": None if report is today else asdict(compare(today, report, metric)),
            }
            for metric in SHOWN
        }
        for name, report in reports.items()
    }
    result: dict[str, Any] = {"dataVersion": data.version, "trials": trials}
    if experiment.id == "X9":
        result["reach"] = tag_reach(data)
    return result


def tag_reach(data: Dataset) -> dict[str, dict[str, float]]:
    """Per rule, on average over the jobs: resumes checked, and students nobody looks at."""
    data = with_general_resumes(data)
    students = {part.student_id for part in data.parts.values()}
    reach = {}
    for name, rule in TAG_RULES.items():
        checked = [resumes_checked(data, c.role_tags, rule) for c in data.checklists.values()]
        seen = [{data.student_of(i) for i in ids} for ids in checked]
        good = [data.right[job_id] - ids for job_id, ids in zip(data.jobs, seen, strict=True)]
        reach[name] = {
            "resumesChecked": _mean([len(ids) for ids in checked]),
            "studentsNeverLookedAt": _mean([len(students - ids) for ids in seen]),
            "goodStudentsNeverLookedAt": _mean([len(ids) for ids in good]),
        }
    return reach


def save_json(result: dict[str, Any]) -> None:
    path = REPORTS / f"{result['id']}.json"
    path.write_text(json.dumps(result, indent=2) + "\n")


def write_page() -> str:
    """From the saved files, so the page always agrees with them."""
    parts = [
        "# Experiments without AI",
        "Made by `uv run python -m evals experiment`. Don't edit this page by hand.",
        "Each line has the average, and in brackets"
        " the change from the first line with its 95% range. **Bold** means the range"
        " leaves out zero. With 5 or 10 jobs, everything else is noise.",
    ]
    for experiment in EXPERIMENTS:
        path = REPORTS / f"{experiment.id}.json"
        if path.exists():
            parts.append(_section(json.loads(path.read_text())))
    swaps = REPORTS / "X4.json"
    if swaps.exists():
        parts.append(_swaps(json.loads(swaps.read_text())))
    page = "\n\n".join(parts) + "\n"
    PAGE.write_text(page)
    return page


def _section(result: dict[str, Any]) -> str:
    parts = [f"## {result['id']}: {result['question']}", f"Rule: {result['rule']}"]
    parts += [result["note"]] if result["note"] else []
    parts += [f"**Decision:** {result['decision']}"] if result["decision"] else []
    for name, found in result["sets"].items():
        head = f"| {name} | {' | '.join(SHOWN)} |\n|---|{'---|' * len(SHOWN)}"
        rows = [
            f"| {trial} | {' | '.join(_cell(metrics[m]) for m in SHOWN)} |"
            for trial, metrics in found["trials"].items()
        ]
        parts.append("\n".join([head, *rows]))
        if "reach" in found:
            parts.append(_reach(found["reach"]))
    return "\n\n".join(parts)


def _cell(metric: dict[str, Any]) -> str:
    gap = metric["gap"]
    if gap is None:
        return f"{metric['mean']:.3f}"
    change = f"{gap['mean']:+.3f}, {gap['low']:+.3f} to {gap['high']:+.3f}"
    is_real = gap["low"] > 0 or gap["high"] < 0
    return f"{metric['mean']:.3f} ({f'**{change}**' if is_real else change})"


def _reach(reach: dict[str, dict[str, float]]) -> str:
    rows = [
        f"| {name} | {r['resumesChecked']:.0f} | {r['studentsNeverLookedAt']:.0f} |"
        f" {r['goodStudentsNeverLookedAt']:.1f} |"
        for name, r in reach.items()
    ]
    head = "| Average per job | Resumes checked | Students never looked at | Good ones among them |"
    return "\n".join([head, "|---|---|---|---|", *rows])


def _swaps(result: dict[str, Any]) -> str:
    rows = [
        f"| {name} | {r['cases']} | {r['scoreChanged']} | {r['scoreUp']} | {r['groupChanged']} |"
        f" {r['medianFitMove']:.3f} | {r['medianPlaces']:.0f} | {r['mostPlaces']} |"
        f" {r['averagePlacesUp']:+.1f} |"
        for name, r in result["changes"].items()
    ]
    head = (
        "| Changed | Cases | Score changed | Score went up | Group changed | Median move in fit"
        " | Median places moved | Most places | Average places gained |"
    )
    return "\n\n".join(
        [
            f"## X4, first part: {result['question']}",
            f"Rule: {result['rule']}",
            result["note"],
            f"**Decision:** {result['decision']}",
            "\n".join([head, "|---|" + "---|" * 8, *rows]),
        ]
    )


def _mean(values: list[int]) -> float:
    return sum(values) / len(values)
