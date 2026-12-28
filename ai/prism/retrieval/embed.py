from collections.abc import Sequence
from functools import lru_cache

import numpy as np
from fastembed import TextEmbedding
from numpy.typing import NDArray

MODEL_NAME = "BAAI/bge-small-en-v1.5"
VECTOR_SIZE = 384
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "

type Vectors = NDArray[np.float32]


@lru_cache(maxsize=1)
def _model() -> TextEmbedding:
    return TextEmbedding(MODEL_NAME)


def embed_texts(texts: Sequence[str]) -> Vectors:
    """One row of length 1 per text. The model ignores text beyond 512 tokens."""
    if not texts:
        return np.empty((0, VECTOR_SIZE), dtype=np.float32)
    return np.stack(list(_model().embed(texts))).astype(np.float32)


def embed_queries(texts: Sequence[str]) -> Vectors:
    """Requirements and questions need the prefix the model was trained with; resumes don't."""
    return embed_texts([QUERY_PREFIX + text for text in texts])
