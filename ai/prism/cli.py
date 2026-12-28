"""Commands: `uv run python -m prism.cli <command>`."""

import argparse
import json
import logging
import sys
from pathlib import Path


def print_openapi(_options: argparse.Namespace) -> None:
    """The API description that `npm run types:ai` turns into TypeScript types."""
    from main import create_app

    json.dump(create_app().openapi(), sys.stdout)


def start_worker(_options: argparse.Namespace) -> None:
    from prism.jobs.worker import run_worker

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    run_worker()


def match(options: argparse.Namespace) -> None:
    from prism.match_files import CannotMatchError, match_files
    from prism.match_text import to_text

    def show_progress(text: str) -> None:
        # On the error stream, so the list can be saved to a file without it.
        print(f"\r{text:<30}", end="", file=sys.stderr, flush=True)

    try:
        report = match_files(
            options.jd, options.resumes, options.checklist, show_progress=show_progress
        )
    except CannotMatchError as error:
        sys.exit(f"\n{error}")
    print(file=sys.stderr)
    print(to_text(report, options.top))


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="prism")
    commands = parser.add_subparsers(required=True)

    openapi = commands.add_parser("openapi", help="print the API description")
    openapi.set_defaults(run=print_openapi)

    worker = commands.add_parser("worker", help="run waiting jobs with no time limit")
    worker.set_defaults(run=start_worker)

    matching = commands.add_parser("match", help="rank a folder of resumes for one JD, without AI")
    matching.add_argument("jd", type=Path, help="the JD, as a PDF")
    matching.add_argument("resumes", type=Path, help="a folder of resume PDFs")
    matching.add_argument("--checklist", type=Path, help="requirements, as JSON. Default: drafted")
    matching.add_argument("--top", type=_positive, default=20, help="students to show")
    matching.set_defaults(run=match)

    options = parser.parse_args(arguments)
    options.run(options)


def _positive(text: str) -> int:
    number = int(text)
    if number < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return number


if __name__ == "__main__":
    main()
