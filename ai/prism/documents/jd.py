"""From a JD's pages to its reading, with no database or network. Spec: section 10.0."""

import re
from collections.abc import Sequence

from prism.documents.details import find_details, hide_details
from prism.documents.hidden_text import remove_hidden_text
from prism.documents.jd_form import join_lines, read_form
from prism.documents.lines import to_lines
from prism.documents.quotes import find_quote
from prism.models.document import Page
from prism.models.jd import JdForm, JdReading, SortedJd

MIN_CHARACTERS = 200  # less than this and the PDF is most likely a picture of a page
# Sent to AI, quoted, or turned into rules. The other boxes stay as the company wrote them.
CLEANED = ("designation", "eligibility", "role_overview", "looking_for", "good_to_have")
_LINK = re.compile(r"(?:\b[a-z][a-z0-9+.-]{0,20}://|\bwww\.)\S+", re.I)


def read_jd(pages: Sequence[Page]) -> JdReading | None:
    """None when the PDF has no text of its own. A JD that isn't on the form has all its text in
    `text`, and an empty form until AI sorts it."""
    document = remove_hidden_text(pages)
    lines = to_lines(document.pages)
    if sum(len(line.text) for line in lines) < MIN_CHARACTERS:
        return None
    hidden = document.is_suspicious
    form = read_form(document.pages)
    if form:
        return JdReading(source="FORM", form=clean_form(form), has_hidden_text=hidden)
    text = join_lines((line, line.column_right) for line in lines)
    return JdReading(
        source="TEXT", form=JdForm(), text=without_details(text), has_hidden_text=hidden
    )


def clean_form(form: JdForm) -> JdForm:
    return form.model_copy(update={name: without_details(getattr(form, name)) for name in CLEANED})


def without_details(text: str) -> str:
    """No email, phone or link left, because the gateway refuses to send one."""
    text = hide_details(_LINK.sub("[LINK]", text))
    if not find_details(text, []):
        return text
    # Something no pattern could cut out cleanly. The rest of the JD still counts.
    lines = [line for line in text.split("\n") if not find_details(line, [])]
    cleaned = "\n".join(lines)
    return "" if find_details(cleaned, []) else cleaned


def from_sorted(sorted_jd: SortedJd, source_text: str | None) -> tuple[JdForm, int]:
    """The boxes a model filled, and how many lines were left out because the JD doesn't have them.

    `source_text` is None for a scan: there is no text to compare with.
    """
    boxes = sorted_jd.model_dump(exclude={"other"})
    left_out = 0
    for name, value in boxes.items():
        lines = [line.strip() for line in value.split("\n") if line.strip()]
        kept = [line for line in lines if source_text is None or find_quote(line, source_text)]
        left_out += len(lines) - len(kept)
        boxes[name] = "\n".join(kept)
    return clean_form(JdForm(**boxes)), left_out
