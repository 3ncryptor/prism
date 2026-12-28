"""The vectors that one matching run needs. Spec: buildPlan.md section 11.0."""

from collections.abc import Callable, Sequence

import numpy as np

from prism.engine.match import Job
from prism.models.checklist import Checklist
from prism.retrieval.embed import QUERY_PREFIX, Vectors, count_tokens, embed_texts
from prism.retrieval.pieces import cut

type Embed = Callable[[Sequence[str]], Vectors]


def embed_job(checklist: Checklist, embed: Embed = embed_texts) -> Job:
    """Requirements are short questions, so they get the prefix the model was trained with."""
    return Job(
        checklist=checklist,
        text_vectors=embed(cut(checklist.jd_text, count_tokens)),
        item_vectors=embed([QUERY_PREFIX + item.text for item in checklist.items]),
    )


def embed_groups(groups: Sequence[Sequence[str]], embed: Embed = embed_texts) -> list[Vectors]:
    """One array per group of texts. All texts are embedded together, which is faster."""
    vectors = embed([text for group in groups for text in group])
    ends = np.cumsum([len(group) for group in groups])
    return np.split(vectors, ends[:-1]) if groups else []


def embed_resumes(
    texts: Sequence[str], embed: Embed = embed_texts
) -> list[tuple[Vectors, Vectors]]:
    """For each resume, its pieces and its lines.

    Pieces are compared with the whole JD, lines with one requirement. One vector per entry for
    both would be simpler, but ordered worse on both test sets (evals/reports/vectors.json).
    """
    pieces = embed_groups([cut(text, count_tokens) for text in texts], embed)
    lines = embed_groups([_lines(text) for text in texts], embed)
    return list(zip(pieces, lines, strict=True))


def _lines(text: str) -> list[str]:
    return [line for line in text.split("\n") if line.strip()]
