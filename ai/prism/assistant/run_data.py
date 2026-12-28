"""The one run a question is about. Everything a tool can read comes from here.

Spec: buildPlan.md sections 14.2 and 24.1. The run is chosen by the server before the model is
asked. No method takes a run, job or officer, so no argument of the model can change them.
"""

from collections.abc import Collection, Mapping, Sequence
from typing import Protocol

from prism.models.checklist import Checklist
from prism.models.proof import ProofItem
from prism.models.run import Group
from prism.models.run_record import StudentRecord
from prism.models.settings import Settings
from prism.retrieval.backends import Found


class RunData(Protocol):
    @property
    def run_id(self) -> str: ...
    @property
    def job_id(self) -> str: ...
    @property
    def title(self) -> str: ...
    @property
    def uses_ai(self) -> bool: ...
    @property
    def checklist(self) -> Checklist: ...
    @property
    def settings(self) -> Settings: ...
    @property
    def groups(self) -> Mapping[Group, int]: ...

    def students(self) -> Mapping[str, StudentRecord]:
        """Everyone in the run, by student ID."""
        ...

    def entries(self, version_ids: Sequence[str]) -> Mapping[str, tuple[ProofItem, ...]]: ...

    def search(
        self, query: str, version_ids: Collection[str], *, only_work: bool, limit: int
    ) -> list[Found]: ...
