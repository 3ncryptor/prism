"""The evaluation command. Spec: buildPlan.md section 16.5."""

import argparse

from evals.check_reader import SETS as READER_SETS
from evals.check_reader import check_reader
from evals.datasets import load_e1, load_e2
from evals.make_data import SETS, make_data
from evals.report import METRICS, Report, compare, make_report, save
from evals.systems import SYSTEMS

DATASETS = {"E1": load_e1, "E2": load_e2}  # E2 here is the five tuning jobs only
COMPARED = ("MAP", "Found at 2x")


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
    for later in reports[1:]:
        _print_comparison(reports[0], later)


def _parse(arguments: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m evals", description="Measure the matching.")
    commands = parser.add_subparsers(required=True)
    run = commands.add_parser("run", help="score systems on a test set and compare them")
    run.add_argument("--system", nargs="+", choices=SYSTEMS, default=["S1", "S2"])
    run.add_argument("--set", choices=DATASETS, default="E1")
    run.add_argument("--save", action="store_true", help="write the reports to evals/reports")
    run.set_defaults(command=_run)

    make = commands.add_parser("make-data", help="build the made-up test sets from one seed")
    make.add_argument("--only", nargs="+", choices=SETS, default=SETS)
    make.add_argument("--no-pdf", action="store_true", help="skip printing the PDFs")
    make.set_defaults(command=_make_data)

    reader = commands.add_parser("check-reader", help="gates G1 and G2: what the reader loses")
    reader.add_argument("--set", choices=READER_SETS, default="E4")
    reader.add_argument("--save", action="store_true", help="write the result to evals/reports")
    reader.set_defaults(command=_check_reader)
    return parser.parse_args(arguments)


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
