"""Search over resume entries. Spec: buildPlan.md section 12.1."""

import uuid
from collections.abc import Sequence
from typing import Any

import numpy as np
import pytest
from pymongo.database import Database

from prism.retrieval.backends.exact import ExactSearch
from prism.retrieval.embed import MODEL_NAME, Vectors
from prism.retrieval.fuse import fuse
from prism.store.resumes import to_binary

AXES = {"containers": 0, "cooking": 1}


def test_an_entry_high_in_both_lists_wins() -> None:
    assert fuse([["a", "b", "c"], ["d", "b", "e"]])[0] == "b"


def test_a_list_can_count_for_more() -> None:
    assert fuse([["a"], ["b"]], weights=[1, 2]) == ["b", "a"]


def test_equal_places_have_a_fixed_order() -> None:
    assert fuse([["b"], ["a"]]) == ["a", "b"]
    assert fuse([]) == []


def meaning(texts: Sequence[str]) -> Vectors:
    """Three directions stand for three meanings."""
    rows = np.zeros((len(texts), 3), dtype=np.float32)
    for row, text in zip(rows, texts, strict=True):
        row[AXES.get(text, 2)] = 1
    return rows


def add(database: Database, version: str, text: str, about: str = "", **more: Any) -> str:
    entry_id = uuid.uuid4().hex
    record = {
        "_id": entry_id,
        "resumeVersionId": version,
        "itemKey": entry_id,
        "type": "PROJECT",
        "text": text,
        "isPublished": True,
        "vectorModel": MODEL_NAME,
        "vector": to_binary(meaning([about])[0]),
        "moreVectors": [],
    }
    database["proofItems"].insert_one({**record, **more})
    return entry_id


def ids(database: Database, query: str, versions: Sequence[str], **more: Any) -> list[str]:
    options = {"only_work": False, "limit": 10, **more}
    return [f.entry_id for f in ExactSearch(database, meaning).search(query, versions, **options)]


@pytest.mark.integration
def test_words_and_meaning_are_both_found(database: Database) -> None:
    named = add(database, "v1", "Put the service in containers", "containers")
    same_meaning = add(database, "v2", "Packed the app with Docker", "containers")
    other = add(database, "v3", "Ran the mess committee", "cooking")

    found = ExactSearch(database, meaning).search(
        "containers", ["v1", "v2", "v3"], only_work=False, limit=2
    )

    assert [(f.entry_id, f.has_words) for f in found] == [(named, True), (same_meaning, False)]
    assert other not in {f.entry_id for f in found}


@pytest.mark.integration
def test_only_published_entries_of_the_given_versions_are_found(database: Database) -> None:
    mine = add(database, "v1", "Used containers")
    add(database, "other-run", "Used containers")
    add(database, "v1", "Used containers", isPublished=False)

    assert ids(database, "containers", ["v1"]) == [mine]
    assert ids(database, "containers", []) == []


@pytest.mark.integration
def test_a_skill_list_can_be_left_out(database: Database) -> None:
    project = add(database, "v1", "Used containers")
    add(database, "v1", "containers, React", type="SKILL_LIST")

    assert ids(database, "containers", ["v1"], only_work=True) == [project]


@pytest.mark.integration
def test_a_later_piece_counts_and_other_models_do_not(database: Database) -> None:
    near = to_binary(meaning(["containers"])[0])
    late = add(database, "v1", "A long entry", "cooking", moreVectors=[near])
    wrong = add(database, "v1", "Other", "containers", vectorModel="another-model")
    unread = add(database, "v1", "Words: containers", vector=None)

    found = ids(database, "containers", ["v1"])

    assert set(found) == {late, unread}
    assert wrong not in found
