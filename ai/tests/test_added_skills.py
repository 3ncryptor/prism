"""Skills that officers add on top of the shipped list."""

from typing import Any

import pytest
from pymongo.database import Database

import prism.jobs.match_run as match_run
import prism.jobs.read_work as read_work
import prism.retrieval.match_vectors as match_vectors
from prism.documents.added_skills import AddedAlias, AddedSkill, AddedSkills, skills_with
from prism.documents.skills import default_skills
from prism.gateway.errors import AiOff
from tests.build import item
from tests.jobs import add_job
from tests.match_run import (
    add_applicant,
    add_checklist,
    add_run,
    create_run_indexes,
    results,
    work,
)
from tests.resumes import count_words, fake_embed

ZIG = AddedSkill(name="zigbee mesh", label="Zigbee Mesh", aliases=("zbm",), implies=("iot",))


def found(added: AddedSkills, text: str, is_list: bool = False) -> list[str]:
    return [skill.name for skill in skills_with(added).find(text, is_list)]


def test_an_added_alias_and_skill_are_found() -> None:
    alias = AddedAlias(skill="kubernetes", alias="kube cluster")
    added = AddedSkills(version=1, skills=(ZIG,), aliases=(alias,))
    assert found(added, "Ran a Kube-Cluster and a Zigbee Mesh.") == ["kubernetes", "zigbee mesh"]
    assert skills_with(added).label("zigbee mesh") == "Zigbee Mesh"


def test_a_short_added_word_needs_a_technical_context() -> None:
    added = AddedSkills(version=1, skills=(ZIG,))
    assert found(added, "we saw a zbm there") == []
    assert found(added, "zbm, python", is_list=True) == ["zigbee mesh", "python"]


def test_nothing_added_is_the_shipped_list() -> None:
    assert skills_with(AddedSkills()) is default_skills()


def test_the_shipped_list_wins_when_a_release_takes_a_name() -> None:
    added = AddedSkills(
        version=1,
        skills=(
            AddedSkill(name="python", label="My Python", aliases=("serpent",)),
            AddedSkill(name="zed", label="Zed", aliases=("k8s", "zed editor"), implies=("gone",)),
        ),
        aliases=(
            AddedAlias(skill="react", alias="py"),
            AddedAlias(skill="gone", alias="nothing"),
        ),
    )
    skills = skills_with(added)
    assert skills.label("python") == "Python"
    assert skills.standard_name("k8s") == "kubernetes"
    assert skills.standard_name("py") == "python"
    assert skills.standard_name("zed editor") == "zed"
    assert skills.with_implied(["zed"]) == {"zed"}


# With a real database


def add_list(db: Database, version: int, alias: str) -> None:
    record = {
        "version": version,
        "skills": [],
        "aliases": [{"skill": "kubernetes", "alias": alias}],
    }
    db["skills"].replace_one({"_id": "added"}, record, upsert=True)


@pytest.fixture
def db(jobs_database: Database, monkeypatch: pytest.MonkeyPatch) -> Database:
    def off() -> None:
        raise AiOff

    embed = match_vectors.embed_job
    monkeypatch.setattr(match_run, "embed_job", lambda checklist: embed(checklist, fake_embed))
    monkeypatch.setattr(match_vectors, "count_tokens", count_words)
    monkeypatch.setattr(read_work, "get_gateway", off)
    create_run_indexes(jobs_database)
    return jobs_database


@pytest.mark.integration
def test_a_new_alias_works_on_the_next_run_for_resumes_already_read(db: Database) -> None:
    job_id = add_checklist(db, [item("k8s", "MUST", "kubernetes")])
    # The helper stores the skill "kube cluster", as nothing the shipped list knows.
    add_applicant(db, "Asha", {"kube cluster": "USED"})
    first = add_run(db, job_id)
    work(db)

    add_list(db, 1, "kube cluster")
    second = add_run(db, job_id)
    work(db)

    assert results(db, first)["Asha"]["group"] == "FEW"
    assert results(db, second)["Asha"]["group"] == "STRONG"
    run = db["runs"].find_one({"_id": second})
    assert run and run["addedSkills"]["version"] == 1


@pytest.mark.integration
def test_a_run_keeps_the_list_it_started_with(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    add_applicant(db, "Asha", {"kube cluster": "USED"})
    add_list(db, 1, "kube cluster")
    place = match_run._place

    def change_the_list_first(*arguments: Any) -> Any:
        add_list(db, 2, "other words")
        return place(*arguments)

    monkeypatch.setattr(match_run, "_place", change_the_list_first)
    run_id = add_run(db, add_checklist(db, [item("k8s", "MUST", "kubernetes")]))
    work(db)

    assert results(db, run_id)["Asha"]["group"] == "STRONG"


@pytest.mark.integration
def test_stored_skills_are_put_right(db: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("prism.jobs.refresh_skills.ENTRIES_PER_STEP", 2)
    for name in ("Asha", "Bela", "Chad"):
        add_applicant(db, name, {"kube cluster": "USED"}, {"next.js": "USED"})
    add_list(db, 1, "kube cluster")
    add_job(db, "skills.refresh", version=1)
    assert work(db) == 1

    entries = list(db["proofItems"].find())
    assert {entry["skillsVersion"] for entry in entries} == {1}
    named = [use["name"] for entry in entries for use in entry["skills"]]
    assert named.count("kubernetes") == 3
    assert named.count("javascript") == 3, "skills it implies are added again"
    assert not db["proofItems"].count_documents({"text": None}), "nothing was created"

    db["proofItems"].update_many({}, {"$set": {"skillsVersion": 5}})
    add_list(db, 2, "other words")
    add_job(db, "skills.refresh", version=2)
    work(db)
    assert db["proofItems"].count_documents({"skillsVersion": 5}) == 6, "newer ones stay"
