"""The E4 PDFs in Git, the printer, the reader check, and the two seasons."""

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from evals.check_reader import check_file, plain, summarise
from evals.make_data import KEPT, PRINTER, build
from prism.documents.pdf_words import read_pages

E4 = json.loads((KEPT / "e4" / "known.json").read_text())
SEASONS = {
    year: json.loads((KEPT / f"seasons/season-{year}.json").read_text()) for year in (2027, 2028)
}


def words_in(pdf: Path) -> str:
    pages = read_pages(pdf.read_bytes(), max_pages=10, max_characters=200_000)
    return "".join(plain(word.text) for page in pages for word in page.words)


@pytest.mark.parametrize("name", E4["resumes"])
def test_a_resume_pdf_holds_every_known_word(name: str) -> None:
    text = words_in(KEPT / "e4" / f"{name}.pdf")
    known = E4["resumes"][name]
    words = {plain(word) for line in known["lines"] for word in line["text"].split()}
    assert [word for word in sorted(words) if word not in text] == []


@pytest.mark.parametrize("name", E4["jds"])
def test_a_jd_pdf_holds_every_known_field(name: str) -> None:
    text = words_in(KEPT / "e4" / f"{name}.pdf")
    fields = E4["jds"][name]["fields"]
    assert len(fields) == 19
    words = {plain(word) for pair in fields.items() for part in pair for word in part.split()}
    assert [word for word in sorted(words) if word not in text] == []


def test_printing_twice_gives_the_same_bytes(tmp_path: Path) -> None:
    node = shutil.which("node")
    pages = [(p, t) for p, t in build(only=["E4"]).local.items() if p.endswith(".html")][:2]
    printed = []
    for folder in (tmp_path / "a", tmp_path / "b"):
        folder.mkdir()
        for path, html in pages:
            (folder / Path(path).name).write_text(html, encoding="utf-8")
        if node is None or not (PRINTER.parents[1] / "node_modules/@playwright/test").exists():
            pytest.skip("Node or Playwright is not installed")
        result = subprocess.run(  # noqa: S603
            [node, str(PRINTER), str(folder)], capture_output=True, text=True, check=False
        )
        if "Executable doesn't exist" in result.stderr:
            pytest.skip("Playwright's browser is not installed")
        assert result.returncode == 0, result.stderr
        printed.append([pdf.read_bytes() for pdf in sorted(folder.glob("*.pdf"))])
    assert len(printed[0]) == 2
    assert printed[0] == printed[1]


def test_the_reader_check_counts_what_was_lost_and_left() -> None:
    name = next(iter(E4["resumes"]))
    known: dict[str, Any] = E4["resumes"][name]
    changed = {
        **known,
        "lines": [*known["lines"], {"section": "PROJECT", "entry": "X", "text": "never written"}],
        "details": [{"kind": "NAME", "text": known["lines"][0]["text"].split()[0]}],
    }
    result = check_file(name, KEPT / "e4" / f"{name}.pdf", changed)
    assert "never written" in result.lost
    assert len(result.details_left) == 1
    summary = summarise([result])
    assert summary["kept"] < 1
    assert summary["detailsLeft"] == {"NAME": 1}


@pytest.mark.parametrize("season", SEASONS.values(), ids=map(str, SEASONS))
def test_season_totals_add_up(season: dict[str, Any]) -> None:
    totals, students = season["totals"], {s["id"]: s for s in season["students"]}
    funnel, sent = totals["funnel"], season["shortlists"]
    steps = list(funnel.values())
    assert steps == sorted(steps, reverse=True)
    for step, count in funnel.items():
        assert sum(branch[step] for branch in totals["byBranch"].values()) == count
    assert funnel["students"] == len(students)
    assert funnel["shortlisted"] == len({row["studentId"] for row in sent})
    assert sum(totals["leftBehind"].values()) == funnel["students"] - funnel["shortlisted"]
    stopped = sum(totals["stoppedBy"].values()) + totals["reasonMissing"]
    assert totals["sent"] == len(sent) == totals["offers"] + stopped
    assert all(row["studentId"] in students for row in sent)


def test_nobody_is_sent_out_after_accepting_an_offer() -> None:
    for season in SEASONS.values():
        placed: set[str] = set()
        for row in season["shortlists"]:
            assert row["studentId"] not in placed
            if row["stage"] == "ACCEPTED":
                placed.add(row["studentId"])


def test_the_planted_causes_can_be_seen_in_the_rows() -> None:
    last, this = SEASONS[2027], SEASONS[2028]
    assert stopped_by_test(this, branch="ECE") - stopped_by_test(last, branch="ECE") > 0.25
    for branch in ("CSE", "IT"):
        change = stopped_by_test(this, branch=branch) - stopped_by_test(last, branch=branch)
        assert abs(change) < 0.12
    for season in (last, this):
        gap = stopped_by_test(season, has_proof=False) - stopped_by_test(season, has_proof=True)
        assert gap > 0.25
    shares = [
        (s["totals"]["byBranch"]["CSE"]["students"] + s["totals"]["byBranch"]["IT"]["students"])
        / s["totals"]["funnel"]["students"]
        for s in (last, this)
    ]
    assert shares[0] - shares[1] > 0.1
    never = [s["totals"]["leftBehind"]["NO_CUTOFF_MET"] for s in (last, this)]
    assert never[1] > 2 * never[0]
    assert len(json.loads((KEPT / "seasons/causes.json").read_text())["planted"]) == 4


def stopped_by_test(
    season: dict[str, Any], branch: str | None = None, has_proof: bool | None = None
) -> float:
    students = {s["id"]: s for s in season["students"]}
    core = {job["id"]: job["coreSkills"] for job in season["jobs"]}
    rows = []
    for row in season["shortlists"]:
        student = students[row["studentId"]]
        proof = all(student["skills"].get(s) == "USED" for s in core[row["jobId"]])
        if branch in (None, student["branch"]) and has_proof in (None, proof):
            rows.append(row["stoppedBy"] == "TEST")
    return sum(rows) / len(rows)
