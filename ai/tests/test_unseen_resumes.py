"""The reader on resumes unlike the made-up sets. A lower limit, so a change can't make it worse."""

import pytest

from evals.check_reader import check_file
from tests.unseen import FILES, known

MIN_RIGHT_ENTRY = 0.8  # of the lines of one resume


@pytest.mark.parametrize("name", FILES)
def test_nothing_is_lost_or_left(name: str) -> None:
    answers = known(name)
    result = check_file(name, FILES[name].with_suffix(".pdf"), answers)
    assert result.lost == []
    assert result.merged == []
    assert result.details_left == []
    assert not result.false_hidden
    misplaced = len(result.wrong_section) + len(result.wrong_entry)
    assert misplaced <= (1 - MIN_RIGHT_ENTRY) * len(answers["lines"])
