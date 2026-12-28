"""The AI evaluation, without a model. Spec: buildPlan.md section 16."""

from pathlib import Path

import pytest

from evals.ai_matching import is_right, top_answer
from evals.recordings import FileStore
from prism.models.run import Chances
from prism.store.usage import DayCaps

CAPS = DayCaps(requests=3, tokens=None, share_requests=2, share_tokens=None)


def store(folder: Path, name: str = "one", clock: list[float] | None = None) -> FileStore:
    time = clock or [0.0]
    return FileStore(folder / f"{name}.sqlite", folder / "days.sqlite", clock=lambda: time[0])


def test_a_saved_answer_is_still_there_after_a_restart(tmp_path: Path) -> None:
    store(tmp_path).save_answer("key", {"value": {"r1": 1}})

    assert store(tmp_path).find_answer("key") == {"r1": 1}
    assert store(tmp_path).find_answer("other") is None


def test_the_first_saved_answer_stays(tmp_path: Path) -> None:
    saved = store(tmp_path)
    saved.save_answer("key", {"value": 1})
    saved.save_answer("key", {"value": 2})

    assert saved.find_answer("key") == 1


def test_the_daily_limit_counts_all_recordings_together(tmp_path: Path) -> None:
    first, second = store(tmp_path, "one"), store(tmp_path, "two")

    assert first.reserve_day("m", "day", "run", 10, CAPS)
    assert second.reserve_day("m", "day", "run", 10, CAPS)
    assert not first.reserve_day("m", "day", "run", 10, CAPS)
    assert first.reserve_day("m", "day", "upload", 10, CAPS)
    assert first.reserve_day("m", "next day", "run", 10, CAPS)


def test_requests_are_spaced_and_a_pause_stops_them(tmp_path: Path) -> None:
    clock = [100.0]
    saved = store(tmp_path, clock=clock)

    assert saved.take_slot("m", 3_000, 10_000).wait_s == 0
    assert saved.take_slot("m", 3_000, 10_000).wait_s == 3
    saved.pause("m", 60)
    late = saved.take_slot("m", 3_000, 10_000)
    assert (late.taken, late.wait_s) == (False, 60)
    clock[0] = 161.0
    assert saved.paused_for("m") == 0
    assert saved.take_slot("m", 3_000, 10_000).taken


@pytest.mark.parametrize(
    ("chances", "said"),
    [
        (Chances(a=0.3, b=0.3, d=0.4), "used"),
        (Chances(c=0.6, e=0.4), "related"),
        (Chances(d=0.9, e=0.1), "listed"),
        (Chances(e=1), "not shown"),
    ],
)
def test_both_kinds_of_use_count_together(chances: Chances, said: str) -> None:
    assert top_answer(chances) == said


@pytest.mark.parametrize(
    ("said", "letter", "has_related", "right"),
    [
        ("used", "R", False, True),
        ("listed", "U", False, False),
        ("listed", "L", False, True),
        ("used", "L", False, False),
        ("not shown", "G", False, True),
        ("listed", "G", False, False),
        ("related", "N", True, True),
        ("related", "N", False, False),
        ("not shown", "N", True, True),
        ("related", "U", True, False),
    ],
)
def test_an_answer_is_compared_with_the_known_fact(
    said: str, letter: str, has_related: bool, right: bool
) -> None:
    assert is_right(said, letter, has_related=has_related) is right
