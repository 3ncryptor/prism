"""Embed once, then reuse. The file name holds a hash of the model and the texts."""

import hashlib
import json
from collections.abc import Callable, Sequence
from pathlib import Path

import numpy as np

from evals.datasets import CACHE
from prism.retrieval.embed import MODEL_NAME, Vectors, embed_texts


def cached_embed(
    texts: Sequence[str],
    embed: Callable[[Sequence[str]], Vectors] = embed_texts,
    folder: Path = CACHE,
) -> Vectors:
    key = hashlib.sha256(json.dumps([MODEL_NAME, *texts]).encode()).hexdigest()
    saved = folder / f"vectors-{key[:24]}.npy"
    if saved.exists():
        return np.load(saved, allow_pickle=False)
    vectors = embed(texts)
    folder.mkdir(exist_ok=True)
    np.save(saved, vectors, allow_pickle=False)
    return vectors
