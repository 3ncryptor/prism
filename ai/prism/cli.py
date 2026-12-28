"""Commands: `uv run python -m prism.cli <command>`.

Not built yet. Feature 3.4: `match`. Spec: buildPlan.md section 11.
"""

import argparse
import json
import sys


def print_openapi() -> None:
    """The API description that `npm run types:ai` turns into TypeScript types."""
    from main import create_app

    json.dump(create_app().openapi(), sys.stdout)


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="prism")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("openapi", help="print the API description")
    parser.parse_args(arguments)
    print_openapi()


if __name__ == "__main__":
    main()
