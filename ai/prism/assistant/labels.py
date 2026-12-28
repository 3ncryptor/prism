"""Short names for students and proof, made for one question. Spec: buildPlan.md section 14.1.

A tool accepts only a short name that was given out here, so whatever the model writes, it can't
reach a student or an entry that Prism didn't show it.
"""

import re
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from itertools import count

STUDENT = re.compile(r"\bS\d+\b")
CITED = re.compile(r"\[(p\d+)\]")
# "Stored the files in S3" is not about a student.
NOT_A_STUDENT = "S3"


@dataclass(frozen=True)
class Proof:
    entry_id: str
    student_id: str
    resume_id: str


class Labels:
    def __init__(
        self, students: Mapping[str, str] | None = None, avoid: Collection[str] = ()
    ) -> None:
        """`students` have a short name already. `avoid` are short names not to give out, because
        the officer wrote them."""
        self._students = dict(students or {})
        self._avoid = {NOT_A_STUDENT, *avoid}
        self._proof: dict[str, Proof] = {}

    def for_student(self, student_id: str) -> str:
        known = next((label for label, id_ in self._students.items() if id_ == student_id), None)
        label = known or next(
            name
            for name in (f"S{n}" for n in count(1))
            if name not in self._students and name not in self._avoid
        )
        self._students[label] = student_id
        return label

    def for_proof(self, proof: Proof) -> str:
        known = next((label for label, p in self._proof.items() if p == proof), None)
        label = known or f"p{len(self._proof) + 1}"
        self._proof[label] = proof
        return label

    def student(self, label: str) -> str | None:
        return self._students.get(label)

    def proof(self, label: str) -> Proof | None:
        return self._proof.get(label)

    @property
    def students(self) -> tuple[str, ...]:
        return tuple(self._students)

    def all_proof(self) -> dict[str, Proof]:
        return dict(self._proof)
