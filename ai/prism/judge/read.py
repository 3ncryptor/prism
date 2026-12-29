"""What AI may see of a resume. Spec: buildPlan.md section 13.1."""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from prism.gateway.errors import Refused
from prism.models.proof import ProofItem


@dataclass(frozen=True)
class ResumeToRead:
    id: str
    student_name: str  # only to check that it is not in the text
    entries: tuple[ProofItem, ...]
    can_send_to_ai: bool  # False when personal details could not be removed


def check_can_send(resume: ResumeToRead) -> None:
    if not resume.can_send_to_ai:
        raise Refused("details-left")


def entries_for_model(entries: Sequence[ProofItem]) -> list[dict[str, Any]]:
    """The structure is ours, so text in a resume can't add an entry (D71)."""
    return [
        {
            "id": f"e{number}",
            "type": entry.type,
            **({"months": entry.months} if entry.months is not None else {}),
            "text": entry.text,
        }
        for number, entry in enumerate(entries, start=1)
    ]
