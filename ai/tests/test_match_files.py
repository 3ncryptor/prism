"""The `match` command on the made-up PDFs of E4, without the embedding model."""

import shutil
from pathlib import Path

import pytest

from evals.make_data import KEPT
from prism import cli, match_files, match_text
from prism.match_files import CannotMatchError
from prism.retrieval import match_vectors
from tests.pdf import make_pdf
from tests.resumes import count_words, fake_embed

E4 = KEPT / "e4"
JD = E4 / "jd-01-fullstack-ai.pdf"


@pytest.fixture(autouse=True)
def no_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    resumes = tmp_path / "resumes"
    resumes.mkdir()
    for name in ("resume-15-table", "resume-23-long"):
        shutil.copy(E4 / f"{name}.pdf", resumes)
    return resumes


def printed(jd: Path, folder: Path, checklist: Path | None = None, top: int = 20) -> str:
    return match_text.to_text(match_files.match_files(jd, folder, checklist, fake_embed), top)


def test_the_list_shows_proof_and_says_what_was_not_checked(folder: Path) -> None:
    text = printed(JD, folder)
    assert "NOT CHECKED BY AI" in text
    assert "Graduation year 2028" in text
    assert "2 resumes compared, 0 could not be read" in text
    assert '"Used Git branches for every feature" (Club Finder)' in text


def test_every_file_that_cannot_be_read_is_listed_with_its_reason(folder: Path) -> None:
    (folder / "broken.pdf").write_bytes(b"%PDF-broken")
    (folder / "notes.txt").write_text("hello")
    (folder / "scan.pdf").write_bytes(make_pdf("Hi"))
    text = printed(JD, folder)
    assert "3 could not be read" in text
    assert "broken.pdf: The file could not be read" in text
    assert "notes.txt: This file is not a PDF" in text
    assert "scan.pdf: it is a picture" in text


def test_top_limits_the_list_and_says_so(folder: Path) -> None:
    assert "and 1 more" in printed(JD, folder, top=1)


def test_requirements_from_a_file_are_used(folder: Path, tmp_path: Path) -> None:
    file = tmp_path / "list.json"
    file.write_text(
        '{"jobId": "j", "version": 1, "status": "APPROVED", "jdText": "Git", "items": ['
        '{"id": "a", "kind": "MUST", "text": "Uses Git", "skills": ["git"],'
        ' "check": "NAMED_SKILL"},'
        '{"id": "b", "kind": "MUST", "text": "Explains well", "check": "NEEDS_READING"}]}'
    )
    text = printed(JD, folder, file)
    assert "1 of 2 requirements need reading" in text
    assert "Uses Git: " in text and "Explains well: not checked" in text


def test_a_wrong_requirements_file_names_the_problem(folder: Path, tmp_path: Path) -> None:
    file = tmp_path / "list.json"
    file.write_text('{"jobId": "j"}')
    with pytest.raises(CannotMatchError, match="list.json: version"):
        printed(JD, folder, file)


def test_a_folder_without_a_readable_resume_is_an_error(tmp_path: Path) -> None:
    with pytest.raises(CannotMatchError, match="could be read"):
        printed(JD, tmp_path)
    with pytest.raises(CannotMatchError, match="not a folder"):
        printed(JD, tmp_path / "missing")


def test_control_characters_do_not_reach_the_terminal() -> None:
    assert match_text._clean("a\x1b[2Jb") == "a [2Jb"


def test_the_command_ends_with_the_reason(tmp_path: Path) -> None:
    with pytest.raises(SystemExit, match="missing.pdf"):
        cli.main(["match", str(tmp_path / "missing.pdf"), str(tmp_path)])
