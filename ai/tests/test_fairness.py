"""Gate G6, first half: all 30 fairness pairs in the right order, using code marks only."""

import pytest

from evals.data.fairness_pairs import PAIRS, Pair
from prism.engine.code_marks import code_mark
from prism.engine.score import experience_share, score_resume
from prism.models.proof import ProofItem
from tests.build import SETTINGS, entry, item

ITEMS = [
    item("python", "MUST", "python", core=True),
    item("sql", "MUST", "sql", core=True),
    item("git", "MUST", "git"),
    item("docker", "MUST", "docker"),
    item("react", "NICE", "react"),
]
MUST = {i.id for i in ITEMS if i.kind == "MUST"}


def parse(number: int, line: str) -> ProofItem:
    kind, _, rest = line.partition(": ")
    skills, _, months = rest.partition(" / ")
    plain = "LISTED" if kind.startswith(("SKILL_LIST", "CERTIFICATE")) else "USED"
    uses = {s.lstrip("~"): "LEARNING" if s.startswith("~") else plain for s in skills.split(", ")}
    return entry(
        f"e{number}",
        kind.rstrip("+"),
        uses,
        has_outcome=kind.endswith("+"),
        months=int(months) if months else None,
    )


def score(lines: tuple[str, ...], months_asked: int | None) -> float:
    entries = [parse(number, line) for number, line in enumerate(lines)]
    marks = {i.id: code_mark(i, entries, SETTINGS) for i in ITEMS}
    experience = None
    if months_asked:
        proof = {mark.proof_item_id for mark in marks.values() if mark.proof_item_id}
        must_proof = {marks[i].proof_item_id for i in MUST if marks[i].proof_item_id}
        experience = experience_share(entries, proof, must_proof, months_asked, SETTINGS.score)
    result = score_resume(ITEMS, marks, SETTINGS.score, experience)
    assert result is not None
    return result


def test_there_are_thirty_pairs() -> None:
    assert len(PAIRS) == 30 == len({pair.why for pair in PAIRS})


@pytest.mark.parametrize("pair", PAIRS, ids=lambda pair: pair.why)
def test_pair(pair: Pair) -> None:
    first, second = score(pair.first, pair.months_asked), score(pair.second, pair.months_asked)
    if pair.tie:
        assert first == pytest.approx(second)
    else:
        assert first > second + 0.01
