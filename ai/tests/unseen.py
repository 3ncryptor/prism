"""Resumes written by hand, with other wording, headings and layouts than the made-up sets.

`unseen` was written before the reader was fixed, and its mistakes were then used to improve it.
`unseen-2` was written after that, so its first score is the fairest one we have.

In the HTML, <x s=SECTION e="entry title"> marks a line that must survive, and the first comment
holds the personal details. Print them again with
`node ../scripts/html-to-pdf.mjs tests/fixtures/unseen`.
"""

import json
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

FIXTURES = Path(__file__).parent / "fixtures"
FILES = {
    path.stem: path
    for folder in ("unseen", "unseen-2")
    for path in sorted((FIXTURES / folder).glob("*.html"))
}


class _KnownLines(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.lines: list[dict[str, str | None]] = []
        self.mark: dict[str, str | None] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "x":
            self.mark = dict(attrs)

    def handle_data(self, data: str) -> None:
        if self.mark:
            line = {"section": self.mark["s"], "entry": self.mark.get("e"), "text": data}
            self.lines.append(line)
            self.mark = None


def known(name: str) -> dict[str, Any]:
    html = FILES[name].read_text()
    comment = re.search(r"<!--(\{.*?\})-->", html)
    assert comment
    person = json.loads(comment[1])
    parser = _KnownLines()
    parser.feed(html)
    details = [{"kind": kind, "text": text} for kind, text in person["details"]]
    return {"layout": name, "name": person["name"], "details": details, "lines": parser.lines}
