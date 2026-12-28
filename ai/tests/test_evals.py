import io
import zipfile

import numpy as np
import pytest

from evals import cli, report
from evals.datasets import Dataset, parse_e1, without_personal_details
from evals.systems import keywords, whole_resume_cosine

DATA = Dataset(
    "E1",
    "test",
    jobs={"j1": "python docker", "j2": "java"},
    resumes={"r1": "python docker", "r2": "java", "r3": "cooking"},
    right={"j1": {"r1"}, "j2": {"r2"}},
)


def archive(answers: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as files:
        files.writestr("TaskA/development/en/queries/j1", "Python developer")
        files.writestr("TaskA/development/en/corpus/r1", "Asha Rao\nPROJECTS\nPython by Asha")
        files.writestr("TaskA/development/en/qrels.tsv", answers)
        files.writestr("TaskA/development/es/queries/j9", "ignored")
    return buffer.getvalue()


def test_e1_is_read_from_the_archive() -> None:
    data = parse_e1(archive("j1\t0\tr1\t1\n"))
    assert data.jobs == {"j1": "Python developer"}
    assert data.right == {"j1": {"r1"}}
    assert "Asha" not in data.resumes["r1"]


def test_e1_answers_must_match_the_files() -> None:
    with pytest.raises(ValueError, match="not in the files"):
        parse_e1(archive("j1\t0\tr7\t1\n"))


def test_personal_details_are_removed_and_work_is_kept() -> None:
    text = "Asha Rao\n12 Lake Road\na@x.com\n\nEXPERIENCE\nAsha built it. Call +91 98765 43210"
    cleaned = without_personal_details(text)
    assert "built it" in cleaned
    assert not any(word in cleaned for word in ("Asha", "Lake", "@", "98765"))


def test_keywords_put_the_matching_resume_first() -> None:
    scores = keywords(DATA)
    assert max(scores["j1"], key=scores["j1"].get) == "r1"
    assert max(scores["j2"], key=scores["j2"].get) == "r2"


def test_cosine_keeps_each_score_with_its_resume() -> None:
    directions = {"python docker": [1, 0], "java": [0, 1], "cooking": [0.6, 0.8]}
    scores = whole_resume_cosine(
        DATA, lambda texts: np.array([directions[text] for text in texts], dtype=np.float32)
    )
    assert scores["j1"] == pytest.approx({"r1": 1, "r2": 0, "r3": 0.6})


def test_report_has_ranges_and_the_worst_job() -> None:
    scores = {"j1": {"r1": 3.0, "r2": 2.0, "r3": 1.0}, "j2": {"r1": 3.0, "r2": 2.0, "r3": 1.0}}
    result = report.make_report("S1", DATA, scores).metrics["MAP"]
    assert result.range.mean == pytest.approx(0.75)
    assert (result.worst_job, result.per_job["j2"]) == ("j2", 0.5)


def test_a_system_that_skips_a_job_is_refused() -> None:
    with pytest.raises(ValueError, match="every job"):
        report.make_report("S1", DATA, {"j1": {"r1": 1.0}})


def test_command_prints_both_systems_and_their_difference(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setitem(cli.DATASETS, "E1", lambda: DATA)
    monkeypatch.setitem(cli.SYSTEMS, "S2", ("Same", keywords))
    cli.main(["run", "--system", "S1", "S2"])
    printed = capsys.readouterr().out
    assert "S1  Keywords only" in printed
    assert "S2 minus S1" in printed and "no clear difference" in printed
