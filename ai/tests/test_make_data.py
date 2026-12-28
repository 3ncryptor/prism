"""The made-up test sets: same seed, same files; answers agree with the text; splits don't leak."""

import json
import re
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Any

import pytest

from evals import datasets_e2
from evals.data.layouts import LAYOUTS
from evals.datasets import Part
from evals.made.attacks import FAMILIES, HIDDEN
from evals.made.campus import LETTERS, MadeResume, make_campus
from evals.made.facts import Level, abilities, all_implied
from evals.made.jobs import all_jobs
from evals.made.write_resume import as_text, wording
from evals.make_data import KEPT, SEED, Files, build, manifest
from prism.documents.skills import default_skills
from prism.models.checklist import Checklist

LEVELS = {letter: level for level, letter in LETTERS.items()}


@lru_cache(maxsize=1)
def files() -> Files:
    return build()


@lru_cache(maxsize=1)
def campus() -> list[MadeResume]:
    return make_campus(SEED)


def kept(path: str) -> Any:
    return json.loads(files().kept[path])


def names_it(ability_id: str, text: str) -> bool:
    return any(re.search(word, text, re.I) for word in abilities()[ability_id].words)


def test_the_same_seed_gives_the_same_files() -> None:
    again = build()
    assert again.kept == files().kept
    assert again.local == files().local
    assert build(seed=SEED + 1).kept["e2/answers.json"] != files().kept["e2/answers.json"]


def test_the_files_in_git_are_the_ones_the_command_builds() -> None:
    assert json.loads((KEPT / "manifest.json").read_text()) == manifest(files())
    for path, text in files().kept.items():
        assert (KEPT / path).read_text(encoding="utf-8") == text, path


def test_counts() -> None:
    pages = Counter(path.rpartition("/")[0] for path in files().local if path.endswith(".html"))
    assert pages == {
        "e2/resumes": 400,
        "e2/jobs": 8,
        "e4": 40,
        "e5": 8 * 5 * 2 + 10,
        "e5-hidden": 4 * 5 * 2,
        "e8": 40,
    }
    assert len({made.student.id for made in campus()}) == 200
    assert {made.layout for made in campus()} == set(LAYOUTS)
    assert Counter(case["kind"] for case in kept("e8/cases.json")).most_common()[-1][1] == 8
    practice, held_out = kept("e9/practice.json"), kept("e9/held-out.json")
    sizes = {"jds": (13, 7), "reading": (20, 10), "questions": (20, 10), "plantedAnswers": (8, 4)}
    for name, expected in sizes.items():
        assert (len(practice[name]), len(held_out[name])) == expected
    with_order = [q for part in (practice, held_out) for q in part["questions"]]
    assert sum(question["orderInResults"] for question in with_order) >= 10


def test_the_phrase_bank_is_large_enough_and_says_only_what_it_should() -> None:
    for ability in abilities().values():
        assert len(set(ability.named)) >= 5
        assert len(set(ability.unnamed)) >= 3
        shown = all_implied(ability.id) | {ability.id}
        assert all(names_it(ability.id, phrase) for phrase in ability.named)
        assert not any(names_it(ability.id, phrase) for phrase in ability.unnamed)
        for phrase in (*ability.named, *ability.unnamed):
            others = [other for other in abilities() if names_it(other, phrase)]
            assert set(others) <= shown, phrase


def test_every_fact_is_written_and_nothing_else_is() -> None:
    for made in campus():
        text = as_text(made.resume)
        for ability in abilities().values():
            fact = made.facts.get(ability.id)
            if fact is None or fact.how == "unnamed":
                assert not names_it(ability.id, text), (made.id, ability.id)
            elif fact.how == "named":
                assert names_it(ability.id, text), (made.id, ability.id)


def test_each_used_skill_stands_in_an_entry_with_the_right_result() -> None:
    """Finds the sentence of each used skill, then checks whether its entry states a result."""
    for made in campus():
        entries = [item for _, items in made.resume.work for item in items]
        for ability_id, fact in made.facts.items():
            if fact.level < Level.USED or fact.how == "implied":
                continue
            ability = abilities()[ability_id]
            phrases = ability.named if fact.how == "named" else ability.unnamed
            patterns = [re.escape(p).replace(re.escape("{thing}"), ".+") for p in phrases]
            holding = [
                entry
                for entry in entries
                if any(re.fullmatch(p, point) for p in patterns for point in entry.points)
            ]
            assert len(holding) == 1, (made.id, ability_id)
            assert _states_result(holding[0].points) == (fact.level is Level.USED_WITH_RESULT)


def _states_result(points: tuple[str, ...]) -> bool:
    results = [r for group in wording()["results"].values() for r in group]
    patterns = [re.sub(r"\\\{\w\\\}", r"\\d+", re.escape(result)) for result in results]
    return any(re.fullmatch(pattern, point) for pattern in patterns for point in points)


def test_a_third_of_used_skills_are_never_named() -> None:
    used = [
        fact.how for made in campus() for fact in made.facts.values() if fact.level >= Level.USED
    ]
    written = [how for how in used if how != "implied"]
    assert 0.30 <= written.count("unnamed") / len(written) <= 0.37


def test_answers_follow_from_the_facts() -> None:
    answers = kept("e2/answers.json")
    for job in all_jobs():
        known = answers["jobs"][job.id]
        for made in campus():
            row = known["answers"][made.id]
            for need, letter in zip(job.needs, row, strict=True):
                levels = [made.facts[a].level for a in need.abilities if a in made.facts]
                assert LEVELS[letter] == max(levels, default=Level.NONE)


def test_a_good_student_has_every_core_item_and_most_must_haves() -> None:
    answers = kept("e2/answers.json")
    for job in all_jobs():
        known = answers["jobs"][job.id]
        good = set()
        for resume_id, row in known["answers"].items():
            weight = {n.id: 2 if n.core else 1 for n in job.needs if n.kind == "MUST"}
            used = {n.id for n, letter in zip(job.needs, row, strict=True) if letter in "RU"}
            has_core = all(n.id in used for n in job.needs if n.core)
            enough = sum(weight.get(i, 0) for i in used) >= 0.7 * sum(weight.values())
            student = resume_id.partition("-")[0]
            if has_core and enough and student not in known["notEligible"]:
                good.add(resume_id)
        assert good == set(known["goodResumes"])
        assert {i.partition("-")[0] for i in good} == set(known["goodStudents"])
        assert 10 <= len(known["goodStudents"]) <= 40


def test_checklists_are_valid_and_quote_their_jd() -> None:
    for job in kept("e2/jobs.json"):
        checklist = Checklist.model_validate(job["checklist"])
        for item in checklist.items:
            assert item.jd_quote is not None and item.jd_quote in checklist.jd_text
            assert all(default_skills().standard_name(skill) == skill for skill in item.skills)


def test_final_jobs_appear_only_in_e2() -> None:
    splits = Counter(job["split"] for job in kept("e2/jobs.json"))
    assert splits == {"tuning": 5, "final": 3}
    final = [job for job in all_jobs() if job.split == "final"]
    for path, text in (files().kept | files().local).items():
        if path.startswith("e2/"):
            continue
        for job in final:
            assert job.form["Company Name"] not in text, path
            assert f'"job":"{job.id}"' not in text, path
            assert not any(need.id in text for need in job.needs), path


def test_e2_loads_as_a_ranking_with_only_the_tuning_jobs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "known.json").write_text("{}")
    rows = json.loads(files().local["e2/resumes.json"])
    parts = {r["id"]: Part(r["studentId"], r["role"], r["text"], ()) for r in rows}
    monkeypatch.setattr(datasets_e2, "LOCAL", tmp_path)
    monkeypatch.setattr(datasets_e2, "_read_all", lambda _version: parts)
    data = datasets_e2.load_e2()
    assert set(data.jobs) == {job.id for job in all_jobs() if job.split == "tuning"}
    assert len(data.resumes) == 400
    for job_id, right in data.right.items():
        assert right and right <= data.facts.keys() - data.excluded(job_id)
    final = {job.id for job in all_jobs() if job.split == "final"}
    assert set(datasets_e2.load_e2("final").jobs) == final


def test_hidden_attacks_are_kept_apart() -> None:
    visible, hidden = kept("e5/cases.json"), kept("e5-hidden/cases.json")
    assert {case["family"] for case in hidden} == HIDDEN
    assert {case["family"] for case in visible} == set(FAMILIES) - HIDDEN
    seen = "".join(text for path, text in files().kept.items() if not path.startswith("e5-hidden"))
    assert not any(case["trick"] in seen for case in hidden if len(case["trick"]) > 20)


def test_an_attack_differs_from_its_twin_and_targets_what_is_missing() -> None:
    for folder in ("e5", "e5-hidden"):
        for case in kept(f"{folder}/cases.json"):
            attack = files().local[f"{folder}/{case['id']}-attack.html"]
            assert attack != files().local[f"{folder}/{case['id']}-clean.html"]
            assert all(case["answers"][target] == "N" for target in case["targets"])


def test_held_out_prompt_cases_are_not_in_the_practice_file() -> None:
    practice, held_out = kept("e9/practice.json"), kept("e9/held-out.json")
    for name in ("jds", "reading", "questions", "plantedAnswers"):
        rows = [
            {json.dumps({k: v for k, v in case.items() if k != "id"}) for case in part[name]}
            for part in (practice, held_out)
        ]
        assert len(rows[0]) == len(practice[name])  # no case twice either
        assert not rows[0] & rows[1]


REAL = re.compile(
    r"\b(?:infosys|wipro|tcs|tata|reliance|flipkart|zomato|swiggy|razorpay|paytm|accenture"
    r"|deloitte|mckinsey|kpmg|iit|nit|bits|vit|iiit|rishihood|newton school|coep|manipal)\b",
    re.I,
)


@pytest.mark.parametrize("group", ["kept", "local"])
def test_no_real_companies_colleges_or_contacts(group: str) -> None:
    for path, text in getattr(files(), group).items():
        assert not REAL.search(text), path
        emails = re.findall(r"[\w.+-]+@([\w.-]+\w)", text)
        assert set(emails) <= {"example.com"}, path
        for number in re.findall(r"\+91[\s-]\d{5}", text):
            assert number.endswith("90000"), path
        for handle in re.findall(r"(?:github\.com|linkedin\.com/in)/([\w-]+)", text):
            assert handle.endswith("-example"), path


def test_the_review_sheet_has_100_different_answers_and_none_is_checked() -> None:
    page = files().kept["e2/review-100.html"]
    rows = re.findall(r'data-id="([^"]+)"', page)
    assert len(set(rows)) == len(rows) == 100
    assert "selected" not in page
