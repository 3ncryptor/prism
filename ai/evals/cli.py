"""The evaluation command. Spec: buildPlan.md section 16.5."""

import argparse
import json
from itertools import combinations

from evals.ai_assistant import add_command as add_assistant
from evals.ai_fairness import check_swaps
from evals.ai_matching import check_reading
from evals.ai_review import add_command as add_review
from evals.attacks import check_attacks, check_honest, save_result
from evals.check_marks import check_marks
from evals.check_reader import SETS as READER_SETS
from evals.check_reader import check_reader
from evals.datasets import load_e1
from evals.datasets_e2 import load_e2
from evals.experiment_report import run_experiment, save_json, write_page
from evals.experiments import EXPERIMENTS
from evals.fairness_swaps import run_swaps
from evals.make_data import SETS, make_data
from evals.recordings import recorded_gateway
from evals.report import METRICS, Report, compare, make_report, save
from evals.systems import SYSTEMS

DATASETS = {"E1": load_e1, "E2": load_e2}  # E2 here is the five tuning jobs only
COMPARED = ("MAP", "Recall@24", "Recall@60")


def main(arguments: list[str] | None = None) -> None:
    options = _parse(arguments)
    options.command(options)


def _make_data(options: argparse.Namespace) -> None:
    make_data(options.only, has_pdfs=not options.no_pdf)


def _check_reader(options: argparse.Namespace) -> None:
    check_reader(options.set, should_save=options.save)


def _run(options: argparse.Namespace) -> None:
    data = DATASETS[options.set]()
    print(f"{data.name}: {len(data.jobs)} jobs, {len(data.resumes)} resumes")
    reports = [make_report(name, data, SYSTEMS[name][1](data)) for name in options.system]
    for report in reports:
        _print_report(report)
        if options.save:
            print(f"  saved {save(report)}")
    for first, second in combinations(reports, 2):
        _print_comparison(first, second)


def _check_marks(_options: argparse.Namespace) -> None:
    print(json.dumps(check_marks(load_e2()), indent=2))


def _experiment(options: argparse.Namespace) -> None:
    sets = {name: load() for name, load in DATASETS.items()}
    for experiment in EXPERIMENTS:
        if experiment.id in options.only:
            print(f"{experiment.id}: {experiment.question}")
            save_json(run_experiment(experiment, sets))
    if "X4" in options.only:
        print("X4: name, college, city, employer, and an unrelated internship")
        save_json(run_swaps(sets["E2"]))
    print(write_page())


def _swaps_ai(options: argparse.Namespace) -> None:
    may_ask = not options.offline
    result = check_swaps(
        recorded_gateway(options.recording, may_ask=may_ask),
        load_e2(),
        may_ask=may_ask,
        share=options.share,
    )
    save_result(result, "X4-ai")
    print(json.dumps(result, indent=1))


def _attack(options: argparse.Namespace) -> None:
    gateway = recorded_gateway(options.recording, may_ask=not options.offline)
    checks = {"E8": check_honest, "E5": check_attacks}
    for name in options.set:
        result = checks[name](gateway, options.share)
        save_result(result, f"{name}-S5")
        print(json.dumps({k: v for k, v in result.items() if k != "cases"}, indent=1))


def _run_ai(options: argparse.Namespace) -> None:
    gateway = recorded_gateway(options.recording, may_ask=not options.offline)
    result = check_reading(gateway, load_e2(), options.count)
    save_result(result, "E2-S5")
    print(json.dumps(result, indent=1))


def _parse(arguments: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m evals", description="Measure the matching.")
    commands = parser.add_subparsers(required=True)
    run = commands.add_parser("run", help="score systems on a test set and compare them")
    run.add_argument("--system", nargs="+", choices=SYSTEMS, default=["S1", "S2"])
    run.add_argument("--set", choices=DATASETS, default="E1")
    run.add_argument("--save", action="store_true", help="write the reports to evals/reports")
    run.set_defaults(command=_run)

    marks = commands.add_parser("check-marks", help="what S4 gets wrong on E2, and why")
    marks.set_defaults(command=_check_marks)

    names = [*(experiment.id for experiment in EXPERIMENTS), "X4"]
    trial = commands.add_parser("experiment", help="run experiments and save every trial")
    trial.add_argument("--only", nargs="+", choices=names, default=names)
    trial.set_defaults(command=_experiment)

    make = commands.add_parser("make-data", help="build the made-up test sets from one seed")
    make.add_argument("--only", nargs="+", choices=SETS, default=SETS)
    make.add_argument("--no-pdf", action="store_true", help="skip printing the PDFs")
    make.set_defaults(command=_make_data)

    with_ai = commands.add_parser("run-ai", help="gates G3 and G4: one request per resume")
    with_ai.add_argument("--count", type=int, default=50, help="how many resumes of E2")
    _add_recording(with_ai)
    with_ai.set_defaults(command=_run_ai)

    swaps = commands.add_parser("swaps-ai", help="gate G6: name, college, city, and asking twice")
    _add_recording(swaps)
    _add_share(swaps)
    swaps.set_defaults(command=_swaps_ai)

    attack = commands.add_parser("attack", help="gates G7 and G10: tricks, and honest resumes")
    attack.add_argument("--set", nargs="+", choices=("E8", "E5"), default=["E8", "E5"])
    _add_recording(attack)
    _add_share(attack)
    attack.set_defaults(command=_attack)

    reader = commands.add_parser("check-reader", help="gates G1 and G2: what the reader loses")
    reader.add_argument("--set", choices=READER_SETS, default="E4")
    reader.add_argument("--save", action="store_true", help="write the result to evals/reports")
    reader.set_defaults(command=_check_reader)
    add_assistant(commands)
    add_review(commands)
    return parser.parse_args(arguments)


def _add_share(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--share", type=int, default=2, help="1 for every case, 2 for every other")


def _add_recording(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--recording", default="main", help="where the AI's answers are saved")
    parser.add_argument("--offline", action="store_true", help="only use saved answers")


def _print_report(report: Report) -> None:
    print(f"\n{report.system}  {SYSTEMS[report.system][0]}")
    print(f"  {'':<12} average   95% range        worst job")
    for name in METRICS:
        metric = report.metrics[name]
        spread = f"{metric.range.low:.3f} to {metric.range.high:.3f}"
        worst = f"{metric.per_job[metric.worst_job]:.3f} ({metric.worst_job})"
        print(f"  {name:<12} {metric.range.mean:.3f}     {spread}   {worst}")


def _print_comparison(first: Report, second: Report) -> None:
    print(f"\n{second.system} minus {first.system}, same jobs")
    for name in COMPARED:
        gap = compare(first, second, name)
        verdict = "no clear difference" if gap.low <= 0 <= gap.high else "a real difference"
        print(f"  {name:<12} {gap.mean:+.3f}    {gap.low:+.3f} to {gap.high:+.3f}   {verdict}")
