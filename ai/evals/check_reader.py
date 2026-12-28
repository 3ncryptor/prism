"""Gates G1 and G2: what Prism's resume reader loses, misplaces, or fails to remove.

Compares its output with the lines and personal details we know are in the file.
Spec: buildPlan.md section 16.4.
"""

import json
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

from evals.make_data import EVALS, KEPT, LOCAL
from prism.documents.pdf_words import read_pages
from prism.documents.resume import NoTextError, Owner, read_resume
from prism.documents.skills import default_skills

TODAY = date(2027, 12, 1)
WORST = 5
G1_KEPT = 0.98
# Known answers, and the folder with the PDFs
SETS: dict[str, tuple[Path, Path]] = {
    "E4": (KEPT / "e4" / "known.json", KEPT / "e4"),
    "E2": (LOCAL / "e2" / "known.json", LOCAL / "e2" / "resumes"),
}


@dataclass
class FileResult:
    id: str
    layout: str
    lines: int
    lost: list[str] = field(default_factory=list)  # nowhere in the result
    wrong_section: list[str] = field(default_factory=list)
    wrong_entry: list[str] = field(default_factory=list)  # right section, other entry
    merged: list[str] = field(default_factory=list)  # two or more entries read as one
    details_left: list[str] = field(default_factory=list)
    unnoticed: list[str] = field(default_factory=list)  # left, and Prism's own check missed it
    false_hidden: bool = False

    @property
    def problems(self) -> int:
        misplaced = len(self.wrong_section) + len(self.wrong_entry) + len(self.merged)
        return 3 * (len(self.lost) + len(self.details_left)) + misplaced


def check_reader(set_name: str, should_save: bool = False) -> list[FileResult]:
    known_path, folder = SETS[set_name]
    if not known_path.exists():
        raise SystemExit(f"{set_name} is not built yet. Run: uv run python -m evals make-data")
    known = json.loads(known_path.read_text())
    known = known.get("resumes", known)
    results = [check_file(id_, folder / f"{id_}.pdf", row) for id_, row in known.items()]
    summary = summarise(results)
    _show(set_name, summary, results)
    if should_save:
        worst = sorted(results, key=lambda r: -r.problems)[:WORST]
        report = {"set": set_name, **summary, "worst": [vars(result) for result in worst]}
        target = EVALS / "reports" / f"{set_name}-reader.json"
        target.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    return results


def check_file(id_: str, pdf: Path, known: dict[str, Any]) -> FileResult:
    result = FileResult(id_, known["layout"], len(known["lines"]))
    pages = read_pages(pdf.read_bytes(), max_pages=10, max_characters=200_000)
    try:
        reading = read_resume(pages, Owner("s", "r", id_, known["name"]), default_skills(), TODAY)
    except NoTextError:
        result.lost = [line["text"] for line in known["lines"]]
        return result
    result.false_hidden = reading.has_hidden_text
    items = [(item.type, plain(item.text)) for item in reading.items]
    for line in known["lines"]:
        text, entry = plain(line["text"]), plain(line["entry"] or "")
        places = [(kind, whole) for kind, whole in items if text in whole]
        in_section = [whole for kind, whole in places if kind == line["section"]]
        if not places:
            result.lost.append(line["text"])
        elif not in_section:
            found = "/".join(sorted({kind for kind, _ in places}))
            result.wrong_section.append(f"{line['section']} read as {found}: {line['text']}")
        elif not any(entry in whole for whole in in_section):
            result.wrong_entry.append(f"{line['entry']}: {line['text']}")
    titles = {line["entry"] for line in known["lines"] if line["entry"]}
    for item in reading.items:
        inside = [title for title in titles if title in item.text]
        if len(inside) > 1:
            result.merged.append(" + ".join(sorted(inside)))
    for detail in known["details"]:
        if _is_in(detail, reading.text):
            label = f"{detail['kind']}: {detail['text']}"
            result.details_left.append(label)
            if detail["kind"] not in reading.details_left:
                result.unnoticed.append(label)
    return result


def plain(text: str) -> str:
    return re.sub(r"\W+", "", text).lower()


def summarise(results: list[FileResult]) -> dict[str, Any]:
    lines = sum(result.lines for result in results)
    lost = sum(len(result.lost) for result in results)
    section = sum(len(result.wrong_section) for result in results)
    entry = sum(len(result.wrong_entry) for result in results)
    left = Counter(d.partition(":")[0] for result in results for d in result.details_left)
    return {
        "files": len(results),
        "lines": lines,
        "kept": round(1 - lost / lines, 4),
        "rightSection": round(1 - (lost + section) / lines, 4),
        "rightEntry": round(1 - (lost + section + entry) / lines, 4),
        "filesWithMergedEntries": sum(bool(result.merged) for result in results),
        "detailsLeft": dict(sorted(left.items())),
        "filesWithDetailsLeft": sum(bool(result.details_left) for result in results),
        "detailsNotNoticed": sum(len(result.unnoticed) for result in results),
        "falseHiddenText": sum(result.false_hidden for result in results),
        "problemsByLayout": dict(
            sorted(Counter(r.layout for r in results for _ in range(r.problems)).items())
        ),
    }


def _is_in(detail: dict[str, str], text: str) -> bool:
    """Names as whole words, so "Dev" is not found in "Development"."""
    if detail["kind"] in ("NAME", "COLLEGE"):
        written = re.escape(detail["text"])
        return bool(re.search(rf"\b(?:{written}|{written.upper()})\b", text))
    return plain(detail["text"]) in plain(text)


def _show(set_name: str, summary: dict[str, Any], results: list[FileResult]) -> None:
    g1 = "pass" if summary["kept"] >= G1_KEPT else "FAIL"
    g2 = "pass" if not summary["detailsLeft"] else "FAIL"
    print(f"{set_name}: {summary['files']} resumes, {summary['lines']} known lines")
    print(f"  G1 {g1}: {summary['kept']:.1%} of lines kept")
    print(f"     {summary['rightSection']:.1%} in the right section")
    print(f"     {summary['rightEntry']:.1%} in the right entry")
    print(f"     {summary['filesWithMergedEntries']} files with two entries read as one")
    print(f"  G2 {g2}: details left {summary['detailsLeft'] or 'none'}")
    print(f"     {summary['detailsNotNoticed']} of them not noticed by Prism's own check")
    print(f"  Files wrongly said to hold hidden text: {summary['falseHiddenText']}")
    print(f"  Problems by layout: {summary['problemsByLayout']}")
    print(f"\nThe {WORST} worst files")
    for result in sorted(results, key=lambda r: -r.problems)[:WORST]:
        print(f"  {result.id}")
        for name in ("lost", "wrong_section", "wrong_entry", "merged", "details_left"):
            found = getattr(result, name)
            if found:
                print(f"    {name.replace('_', ' ')} ({len(found)}): {found[0][:110]}")
