import numpy as np
import pytest

from prism.retrieval.embed import VECTOR_SIZE, embed_queries, embed_texts


@pytest.mark.model
def test_related_text_is_closer_than_unrelated_text() -> None:
    query = embed_queries(["Kubernetes"])[0]
    related, unrelated = embed_texts(
        ["Deployed services on a Kubernetes cluster", "Won the college debate final"]
    )

    assert query.shape == (VECTOR_SIZE,)
    assert query.dtype == np.float32
    assert np.linalg.norm(query) == pytest.approx(1, abs=1e-5)
    assert query @ related > query @ unrelated
