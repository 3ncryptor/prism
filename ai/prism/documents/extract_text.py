"""Read a PDF in a separate process, so a hostile or broken file can't take the service down.

Spec: buildPlan.md section 9, steps 1 to 3, and section 24.2.
"""

import logging
import os
import resource
import subprocess
import sys
from pathlib import Path
from typing import Literal, get_args

from pydantic import TypeAdapter

from prism.models.document import Page

SERVICE_FOLDER = Path(__file__).parents[2]
TIMEOUT_SECONDS = 20.0
MAX_CPU_SECONDS = 20
MAX_BYTES = 4 * 1024 * 1024  # the same as MAX_FILE_BYTES in lib/files/store.ts
MAX_PAGES = 10
MAX_CHARACTERS = 200_000
EDGES_FLAG = "--edges"

type Problem = Literal[
    "NOT_PDF", "TOO_BIG", "TOO_MANY_PAGES", "TOO_LONG", "LOCKED", "SLOW", "BROKEN"
]

MESSAGES: dict[Problem, str] = {
    "NOT_PDF": "This file is not a PDF. Export your document as a PDF and upload that.",
    "TOO_BIG": "The file is larger than 4 MB. Export it again with smaller images.",
    "TOO_MANY_PAGES": f"The file has more than {MAX_PAGES} pages.",
    "TOO_LONG": "The file has too much text.",
    "LOCKED": "The PDF is locked with a password. Upload a copy without one.",
    "SLOW": "The file took too long to read. Export it again as a simple PDF.",
    "BROKEN": "The file could not be read. Export it again as a PDF.",
}

_PAGES = TypeAdapter(tuple[Page, ...])

logger = logging.getLogger(__name__)


class UnreadablePdfError(Exception):
    """The message can be shown to the person who uploaded the file."""

    def __init__(self, problem: Problem) -> None:
        super().__init__(MESSAGES[problem])
        self.problem = problem


def extract_pages(
    pdf: bytes, timeout_seconds: float = TIMEOUT_SECONDS, *, with_edges: bool = False
) -> tuple[Page, ...]:
    """`with_edges` also returns the drawn lines, which show the boxes of a form."""
    if not pdf.startswith(b"%PDF"):
        raise UnreadablePdfError("NOT_PDF")
    if len(pdf) > MAX_BYTES:
        raise UnreadablePdfError("TOO_BIG")
    try:
        result = subprocess.run(
            [
                *(sys.executable, "-m", "prism.documents.extract_text"),
                *([EDGES_FLAG] if with_edges else []),
            ],
            input=pdf,
            capture_output=True,
            timeout=timeout_seconds,
            cwd=SERVICE_FOLDER,
            # On Vercel only the running service knows where its packages are.
            env={**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, sys.path))},
            check=True,
        )
    except subprocess.TimeoutExpired as error:
        raise UnreadablePdfError("SLOW") from error
    except subprocess.CalledProcessError as error:
        last_line = error.stderr.decode(errors="replace").strip().rpartition("\n")[2]
        if last_line in get_args(Problem.__value__):
            raise UnreadablePdfError(last_line) from error
        # Only the kind of error: the rest of the line can hold text of the resume.
        logger.error("Reading a PDF crashed: %s", last_line.partition(":")[0])
        raise UnreadablePdfError("BROKEN") from error
    return _PAGES.validate_json(result.stdout)


if __name__ == "__main__":
    # The PDF libraries are loaded only here, in the child process.
    from prism.documents.pdf_words import PdfProblemError, read_pages

    resource.setrlimit(resource.RLIMIT_CPU, (MAX_CPU_SECONDS, MAX_CPU_SECONDS))
    try:
        with_edges = EDGES_FLAG in sys.argv[1:]
        pdf_bytes = sys.stdin.buffer.read()
        pages = read_pages(pdf_bytes, MAX_PAGES, MAX_CHARACTERS, with_edges=with_edges)
    except PdfProblemError as problem:
        sys.exit(str(problem))
    sys.stdout.buffer.write(_PAGES.dump_json(pages))
