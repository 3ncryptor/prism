from collections.abc import Sequence
from pathlib import Path

import numpy as np

from evals.vectors import cached_embed


def test_the_same_texts_are_embedded_once_and_changed_texts_again(tmp_path: Path) -> None:
    calls: list[Sequence[str]] = []

    def embed(texts: Sequence[str]) -> np.ndarray:
        calls.append(texts)
        return np.array([[len(text)] for text in texts], dtype=np.float32)

    first = cached_embed(["a", "bb"], embed, tmp_path)
    again = cached_embed(["a", "bb"], embed, tmp_path)
    other = cached_embed(["bb", "a"], embed, tmp_path)
    assert first.tolist() == again.tolist() == [[1], [2]]
    assert other.tolist() == [[2], [1]]
    assert len(calls) == 2
