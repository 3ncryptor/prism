"""The tools on a real MongoDB, after real runs. Spec: buildPlan.md sections 14.2 and 24.1."""

import json
import time
from collections.abc import Sequence
from typing import Any

import numpy as np
import pytest
from pymongo.database import Database

from prism.assistant.labels import Labels
from prism.assistant.session import Session
from prism.retrieval.backends.exact import ExactSearch
from prism.retrieval.embed import MODEL_NAME, VECTOR_SIZE
from prism.store.assistant import SavedRun, open_latest_run, read_people
from prism.store.resumes import to_binary
from tests.assistant import call
from tests.build import item
from tests.match_run import add_applicant, add_checklist, add_run, create_run_indexes, work
from tests.resumes import fake_embed

pytestmark = pytest.mark.integration
REACT, SQL = {"react": "USED"}, {"sql": "USED"}


@pytest.fixture(name="college")
def open_college(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    monkeypatch.setenv("AI_MODE", "off")
    monkeypatch.setattr("prism.jobs.match_run.embed_job", _embed_job)
    create_run_indexes(jobs_database)
    return jobs_database


def _embed_job(checklist: Any) -> Any:
    from prism.retrieval.match_vectors import embed_job

    return embed_job(checklist, lambda texts: _unit(fake_embed(texts)))


def _unit(rows: np.ndarray) -> np.ndarray:
    return rows / np.linalg.norm(rows, axis=1, keepdims=True)


def finish_run(database: Database, *skills: str, title: str = "Intern") -> str:
    """Returns the job ID."""
    job_id = add_checklist(database, [item(skill, "MUST", skill) for skill in skills])
    database["jobs"].insert_one({"_id": job_id, "title": title})
    add_run(database, job_id)
    work(database)
    return job_id


def open_run(database: Database, job_id: str) -> SavedRun:
    def engine(db: Database) -> ExactSearch:
        return ExactSearch(db, fake_embed)

    run = open_latest_run(database, job_id, engine)
    assert run is not None
    return run


def ask(database: Database, job_id: str, *known: str) -> Session:
    labels = Labels({f"S{n}": id_ for n, id_ in enumerate(known, start=1)})
    return Session(open_run(database, job_id), read_people(database), labels)


def publish_entries(database: Database) -> None:
    database["proofItems"].update_many({}, {"$set": {"isPublished": True}})


def test_a_saved_run_answers_all_four_tools(college: Database) -> None:
    asha = add_applicant(college, "Asha Verma", REACT, facts={"branch": "CSE", "batch": 2028})
    dev = add_applicant(college, "Dev Rao", SQL)
    publish_entries(college)
    session = ask(college, finish_run(college, "react", "sql"), asha, dev)

    result = call(session, "getResult", student="S1")
    found = call(session, "searchProof", query="react", branch="CSE")
    compared = call(session, "compareStudents", students=["S1", "S2"])
    preview = call(session, "previewChange", changes=[{"item_id": "r1", "to": "NICE"}])

    assert result["requirements"][0]["proof"]["text"] == "Built an app with react in two months"
    assert [s["student"] for s in found["students"]] == ["S1"]
    assert "without AI" in compared["order"][0]["because"]
    assert (preview["saved"], len(preview["first_students_after"])) == (False, 2)
    sent = json.dumps([result, found, compared, preview])
    for private in ("Asha", "Verma", "Rao", asha, dev):
        assert private not in sent


def test_no_tool_reaches_a_student_or_entry_of_another_run(college: Database) -> None:
    asha = add_applicant(college, "Asha Verma", REACT)
    publish_entries(college)
    first = finish_run(college, "react")
    zoya = add_applicant(college, "Zoya Khan", REACT)
    publish_entries(college)
    second = finish_run(college, "react")
    session = ask(college, first, asha)
    entry = college["proofItems"].find_one({"studentId": zoya})
    other_run = open_run(college, second)
    assert zoya in other_run.students()

    for wrong in (
        "S2",
        zoya[:20],
        "Zoya Khan",
        entry["_id"][:20],
        other_run.run_id[:20],
        second[:20],
    ):
        assert "not in this run" in call(session, "getResult", student=wrong)["error"]
        compared = call(session, "compareStudents", students=["S1", wrong])
        assert "not in this run" in compared["error"]
    found = call(session, "searchProof", query=f"react {second} {zoya}")

    assert [s["student"] for s in found["students"]] == ["S1"]
    assert found["students_searched"] == 1
    # Even code that asks for another run's resume gets nothing.
    version = entry["resumeVersionId"]
    assert session.run.entries([version]) == {}
    assert session.run.search("react", [version], only_work=False, limit=5) == []


def test_the_tools_write_nothing(college: Database) -> None:
    asha = add_applicant(college, "Asha Verma", REACT, SQL)
    publish_entries(college)
    session = ask(college, finish_run(college, "react", "sql"), asha)
    before = _everything(college)

    call(session, "searchProof", query="react")
    call(session, "getResult", student="S1")
    call(session, "previewChange", changes=[{"item_id": "r1", "to": "REMOVE"}])

    assert _everything(college) == before


def _everything(database: Database) -> dict[str, list[Any]]:
    names = sorted(database.list_collection_names())
    return {name: list(database[name].find().sort("_id")) for name in names}


def test_the_latest_finished_run_is_used(college: Database) -> None:
    add_applicant(college, "Asha Verma", REACT)
    job_id = finish_run(college, "react")
    finished = open_run(college, job_id).run_id
    add_run(college, job_id)  # still waiting

    assert open_run(college, job_id).run_id == finished
    assert open_latest_run(college, "no-such-job") is None


def test_five_hundred_students_are_searched_in_time(college: Database) -> None:
    """500 students with 2 resumes of 8 entries each: 8,000 entries."""
    students = [add_applicant(college, f"Student Number{n}", REACT, SQL) for n in range(500)]
    versions = [v["_id"] for v in college["resumeVersions"].find({}, {"_id": 1})]
    college["proofItems"].insert_many(_filler(versions))
    publish_entries(college)
    session = ask(college, finish_run(college, "react", "sql"), *students[:2])

    timings = {}
    for tool, given in (
        ("searchProof", {"query": "react"}),
        ("searchProof", {"query": "a mobile app for the hostel"}),
        ("getResult", {"student": "S1"}),
        ("previewChange", {"changes": [{"item_id": "r1", "to": "CORE"}]}),
    ):
        start = time.perf_counter()
        assert "error" not in call(session, tool, **given)
        timings = {**timings, f"{tool} {len(timings)}": round(time.perf_counter() - start, 2)}
    print(f"\n{len(versions) * 8} entries, seconds: {timings}")
    assert max(timings.values()) < 5


def _filler(versions: Sequence[str]) -> list[dict[str, Any]]:
    vectors = _unit(np.random.default_rng(1).normal(size=(len(versions) * 7, VECTOR_SIZE)))
    text = "Wrote the booking page of a hostel app and tested it with forty people. " * 6
    return [
        {
            "_id": f"{version}:more-{n}", "itemKey": f"more-{n}", "resumeVersionId": version,
            "studentId": "x", "resumeId": "x", "type": "PROJECT", "title": "Project",
            "text": text, "skills": [], "months": None, "hasOutcome": False, "position": n + 1,
            "vectorModel": MODEL_NAME, "moreVectors": [],
            "vector": to_binary(vectors[place * 7 + n].astype(np.float32)),
        }
        for place, version in enumerate(versions)
        for n in range(7)
    ]  # fmt: skip
