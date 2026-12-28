"""One interface for every search engine of the assistant. Spec: buildPlan.md sections 12.1, 12.3.

exact.py works on any MongoDB. Atlas and Pinecone (features 7.4 and 6.3) return the same shape.
"""

from collections.abc import Collection
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Found:
    """One resume entry. Its text is read from MongoDB by whoever shows it."""

    entry_id: str
    version_id: str
    has_words: bool  # False when only the meaning is close


class EntrySearch(Protocol):
    def search(
        self, query: str, version_ids: Collection[str], *, only_work: bool, limit: int
    ) -> list[Found]:
        """Published entries of these resume versions and of no other, best first."""
        ...
