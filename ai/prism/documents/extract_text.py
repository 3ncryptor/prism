"""Read a PDF in a separate process, so a hostile or broken file can't take the service down.

Feature 2.3 adds size, colour and position for each word. Spec: buildPlan.md section 9.
"""

import io
import json
import resource
import subprocess
import sys
from pathlib import Path

SERVICE_FOLDER = Path(__file__).parents[2]
TIMEOUT_SECONDS = 20.0
MAX_CPU_SECONDS = 20


class UnreadablePdfError(Exception):
    pass


def extract_pages(pdf: bytes, timeout_seconds: float = TIMEOUT_SECONDS) -> list[str]:
    """The text of each page."""
    try:
        result = subprocess.run(
            [sys.executable, "-m", "prism.documents.extract_text"],
            input=pdf,
            capture_output=True,
            timeout=timeout_seconds,
            cwd=SERVICE_FOLDER,
            check=True,
        )
    except subprocess.TimeoutExpired as error:
        raise UnreadablePdfError("The file took too long to read") from error
    except subprocess.CalledProcessError as error:
        raise UnreadablePdfError("The file could not be read as a PDF") from error
    return json.loads(result.stdout)


def _read(pdf: bytes) -> list[str]:
    import pdfplumber  # loaded only in the child process

    with pdfplumber.open(io.BytesIO(pdf)) as document:
        return [page.extract_text() for page in document.pages]


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CPU, (MAX_CPU_SECONDS, MAX_CPU_SECONDS))
    json.dump(_read(sys.stdin.buffer.read()), sys.stdout)
