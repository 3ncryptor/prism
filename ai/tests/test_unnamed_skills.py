"""What the AI may add to a resume's skills, and what code refuses. Spec: section 13.1."""

import pytest

from prism.documents.skills import default_skills
from prism.gateway.errors import Refused
from prism.judge.read import ResumeToRead
from prism.judge.unnamed_skills import (
    FoundInWork,
    WorkReading,
    checked,
    find_unnamed_skills,
    with_found,
)
from prism.models.proof import ProofItem
from tests.build import entry
from tests.gateway.fakes import FakeProvider, make_rig
from tests.jd_answers import reply

TEXT = "Wrote views and templates, run with manage.py. Learning Docker."


def project(**uses: str) -> ProofItem:
    return entry("project-1", "PROJECT", uses).model_copy(update={"text": TEXT})


def check(skill: str, quote: str, work: ProofItem, entry_id: str = "e1") -> list[str]:
    reading = WorkReading(found=(FoundInWork(skill=skill, entry=entry_id, quote=quote),))
    found = checked(reading, {"e1": work}, default_skills())
    return sorted(use.name for uses in found.values() for use in uses)


def test_a_skill_with_an_exact_quote_counts_and_so_do_the_ones_it_implies() -> None:
    found = check("Django", "views and  TEMPLATES, run", project())
    assert {"django", "python"} <= set(found)


@pytest.mark.parametrize(
    ("skill", "quote", "entry_id"),
    [
        ("django", "built with Django templates", "e1"),  # not in the text
        ("django", "manage.py", "e1"),  # too short to prove anything
        ("time travel", "Wrote views and templates", "e1"),  # not in our list
        ("django", "Wrote views and templates", "e9"),  # no such entry
    ],
)
def test_anything_else_is_left_out(skill: str, quote: str, entry_id: str) -> None:
    assert check(skill, quote, project(), entry_id) == []


def test_what_the_student_is_learning_stays_learning() -> None:
    assert check("docker", "run with manage.py", project(docker="LEARNING")) == []


def test_a_listed_skill_becomes_used() -> None:
    work = project(django="LISTED")
    reading = WorkReading(
        found=(FoundInWork(skill="django", entry="e1", quote="run with manage.py"),)
    )
    found = checked(reading, {"e1": work}, default_skills())
    uses = {use.name: use.use for use in with_found(work, found["project-1"]).skills}
    assert uses["django"] == "USED"
    assert [use.name for use in with_found(work, found["project-1"]).skills].count("django") == 1


def find(resume: ResumeToRead, *replies: object) -> tuple[object, FakeProvider]:
    provider = FakeProvider(replies=list(replies))
    rig = make_rig(provider=provider)
    return find_unnamed_skills(rig.gateway, resume, default_skills()), provider


def test_nothing_is_believed_when_the_resume_talks_to_its_reader() -> None:
    answer = reply(
        found=[{"skill": "django", "entry": "e1", "quote": "run with manage.py"}],
        message_to_reader=True,
    )
    found, _ = find(ResumeToRead("r", "Asha Verma", (project(),), can_send_to_ai=True), answer)
    assert (found.by_entry, found.has_message) == ({}, True)


def test_a_resume_without_work_costs_nothing() -> None:
    listed = entry("skills", "SKILL_LIST", {"react": "LISTED"})
    _, provider = find(ResumeToRead("r", "Asha Verma", (listed,), can_send_to_ai=True))
    assert provider.asked == []


def test_a_resume_with_personal_details_is_never_sent() -> None:
    with pytest.raises(Refused):
        find(ResumeToRead("r", "Asha Verma", (project(),), can_send_to_ai=False))
