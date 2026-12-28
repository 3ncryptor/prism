"""Commands: `uv run python -m prism.cli <command>`.

Not built yet. Feature 3.4: `match`. Spec: buildPlan.md section 11.
"""

import argparse
import json
import logging
import sys


def print_openapi() -> None:
    """The API description that `npm run types:ai` turns into TypeScript types."""
    from main import create_app

    json.dump(create_app().openapi(), sys.stdout)


def start_worker() -> None:
    from prism.jobs.worker import run_worker

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    run_worker()


COMMANDS = {
    "openapi": (print_openapi, "print the API description"),
    "worker": (start_worker, "run waiting jobs with no time limit"),
}


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="prism")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, (_, description) in COMMANDS.items():
        commands.add_parser(name, help=description)
    run_command, _ = COMMANDS[parser.parse_args(arguments).command]
    run_command()


if __name__ == "__main__":
    main()
