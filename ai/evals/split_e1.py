"""E1 has only plain text. This cuts it into the requirements and entries our matching needs.

Used for E1 alone. The rules were written from the layout of the files, before any score was seen.
"""

import re
from collections import Counter
from collections.abc import Iterator

from prism.documents.signals import has_outcome, skill_uses
from prism.documents.skills import default_skills
from prism.models.checklist import MAX_ITEMS, Checklist, ChecklistItem
from prism.models.proof import ProofItem

_BULLET = re.compile(r"^\s*[-•*]\s+")
# What a list under this heading holds. The first match wins; other lists are not requirements.
_JOB_LISTS = (
    ("NICE", re.compile(r"prefer|nice to have", re.I)),
    ("MUST", re.compile(r"required|qualification|competenc|skills", re.I)),
    ("DUTY", re.compile(r"responsib|will do|about the role", re.I)),
)
_ENTRY_TYPES = (
    ("SKILL_LIST", re.compile(r"skill|competenc|proficienc", re.I)),
    ("JOB", re.compile(r"experience|employment|work history", re.I)),
    ("PROJECT", re.compile(r"project", re.I)),
    ("CERTIFICATE", re.compile(r"certifi|licen", re.I)),
    ("ACHIEVEMENT", re.compile(r"achievement|accomplish|award", re.I)),
)
_USUAL_HEADING = re.compile(
    r"(?:(?:professional|work|career|technical|academic|additional|other|key) )?"
    r"(?:summary|objective|experience|history|education|background|skills|certifications?"
    r"|certificates|languages|hobbies|information|achievements|projects|references):?",
    re.I,
)
_RULE = "---"
SHORT_WORDS = 20  # a paragraph this short is a job title and place, not a description


def split_job(job_id: str, text: str) -> Checklist:
    """Required skills first, then duties, up to the 12 items a checklist can hold."""
    found: dict[str, list[str]] = {"MUST": [], "DUTY": [], "NICE": []}
    for heading, line in _bullets(text):
        kind = next((kind for kind, words in _JOB_LISTS if words.search(heading)), None)
        if kind and line not in found[kind]:
            found[kind].append(line)
    chosen = [("MUST", line) for line in (*found["MUST"], *found["DUTY"])]
    chosen = [*chosen[: MAX_ITEMS - len(found["NICE"])], *(("NICE", n) for n in found["NICE"])]
    items = [_item(f"i{n}", kind, line) for n, (kind, line) in enumerate(chosen[:MAX_ITEMS], 1)]
    return Checklist(job_id=job_id, version=1, status="APPROVED", items=tuple(items), jd_text=text)


def split_resume(resume_id: str, text: str) -> tuple[ProofItem, ...]:
    """One entry per job, and one per other section."""
    items: list[ProofItem] = []
    seen: Counter[str] = Counter()
    for kind, entry in _entries(text):
        seen[kind] += 1
        key = f"{kind.lower()}-{seen[kind]}"
        items.append(
            ProofItem(
                id=f"{resume_id}:{key}",
                item_key=key,
                student_id=resume_id,
                resume_id=resume_id,
                resume_version_id=resume_id,
                type=kind,
                title=entry.split("\n")[0].strip(),
                text=entry,
                skills=skill_uses(entry, kind, default_skills()),
                has_outcome=kind != "SKILL_LIST" and has_outcome(entry),
            )
        )
    return tuple(items)


def _bullets(text: str) -> Iterator[tuple[str, str]]:
    heading = ""
    for line in filter(str.strip, text.splitlines()):
        if _BULLET.match(line):
            yield heading, _BULLET.sub("", line).strip()
        else:
            heading = line.strip()


def _item(item_id: str, kind: str, line: str) -> ChecklistItem:
    skill = default_skills().standard_name(line)
    return ChecklistItem(
        id=item_id,
        kind=kind,
        text=line,
        skills=(skill,) if skill else (),
        check="NAMED_SKILL" if skill else "NEEDS_READING",
    )


def _entries(text: str) -> Iterator[tuple[str, str]]:
    kind, waiting, after_rule = "OTHER", "", False
    for block in filter(None, (part.strip() for part in re.split(r"\n\s*\n", text))):
        if block == _RULE:
            after_rule = True
            continue
        if _is_heading(block.split("\n")[0], after_rule):
            if waiting:
                yield kind, waiting
            heading, _, block = block.partition("\n")
            kind = next((k for k, words in _ENTRY_TYPES if words.search(heading)), "OTHER")
            waiting = ""
        after_rule = False
        # A job is one paragraph, or a short one with its title and then the text about it.
        is_next = len(waiting.split()) > SHORT_WORDS or len(block.split()) <= SHORT_WORDS
        if kind in ("JOB", "PROJECT") and waiting and block and is_next:
            yield kind, waiting
            waiting = ""
        waiting = f"{waiting}\n{block}".strip()
    if waiting:
        yield kind, waiting


def _is_heading(line: str, after_rule: bool) -> bool:
    """In capitals, or any short line after a "---", or one of the usual names."""
    if after_rule:
        return len(line.split()) <= 5
    return (line.isupper() and 4 < len(line) < 50) or bool(_USUAL_HEADING.fullmatch(line))
