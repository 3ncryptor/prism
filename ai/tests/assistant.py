"""A finished run for the assistant's tests, and ways to call its tools without a model."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from types import SimpleNamespace
from typing import Any

from prism.assistant.labels import Labels
from prism.assistant.people import People, Person
from prism.assistant.session import Session
from prism.assistant.tools import TOOLS
from prism.engine.run_results import rank_records
from prism.models.checklist import Checklist, ChecklistItem, Rule
from prism.models.proof import ProofItem
from prism.models.run import Group
from prism.models.run_record import ResumeInRun, ResumeResult, StudentRecord
from prism.models.settings import Settings
from prism.retrieval.backends import Found
from prism.retrieval.bm25 import words
from tests.build import entry, item, mark

NAMES = {"asha": "Asha Verma", "dev": "Dev Rao", "meera": "Meera Joshi"}
ITEMS = (
    item("react", "MUST", "react"),
    item("sql", "MUST", "sql"),
    item("docker", "NICE", "docker"),
)


@dataclass
class MemoryRun:
    """The same as store/assistant.py's SavedRun, from records in memory."""

    records: Mapping[str, StudentRecord]
    own: Mapping[str, tuple[ProofItem, ...]]
    checklist: Checklist
    uses_ai: bool = True
    run_id: str = "run-1"
    job_id: str = "job-1"
    title: str = "Backend Intern"
    settings: Settings = field(default_factory=Settings)

    @property
    def groups(self) -> dict[Group, int]:
        groups = [record.group for record in self.records.values()]
        return {group: groups.count(group) for group in groups}

    def students(self) -> Mapping[str, StudentRecord]:
        return self.records

    def entries(self, version_ids: Sequence[str]) -> dict[str, tuple[ProofItem, ...]]:
        return {id_: self.own[id_] for id_ in version_ids if id_ in self.own}

    def search(
        self, query: str, version_ids: Sequence[str], *, only_work: bool, limit: int
    ) -> list[Found]:
        asked = set(words(query))
        return [
            Found(e.id, version_id, has_words=True)
            for version_id in sorted(version_ids)
            for e in self.own.get(version_id, ())
            if asked & set(words(e.text)) and (e.is_work or not only_work) and e.is_published
        ][:limit]


def student(
    id_: str, marks: Mapping[str, str], *, text: str = "", notes: Sequence[Any] = (), **more: Any
) -> tuple[StudentRecord, tuple[ProofItem, ...]]:
    """`marks` gives each requirement a letter from a (used with a result) to e (not shown)."""
    version = f"{id_}-v1"
    owner = {"student_id": id_, "resume_id": f"{id_}-r", "resume_version_id": version}
    entries = tuple(
        entry(f"{id_}-{name}", "SKILL_LIST" if letter == "d" else "PROJECT", {}).model_copy(
            update={"text": text or f"Built an app with {name}", "is_published": True, **owner}
        )
        for name, letter in marks.items()
        if letter != "e"
    )
    given = tuple(
        mark(name, **{letter: 1.0}).model_copy(
            update={"proof_item_id": None if letter == "e" else f"{id_}-{name}"}
        )
        for name, letter in marks.items()
    )
    resume = ResumeInRun(resume_id=f"{id_}-r", version_id=version, can_send_to_ai=True)
    result = ResumeResult(resume=resume, fit=50, state="READ", marks=given, notes=tuple(notes))
    fields = {"eligible": "ELIGIBLE", "rules": (), "resumes": (result,), "group": "FEW", **more}
    return StudentRecord(run_id="run-1", job_id="job-1", student_id=id_, **fields), entries


def make_run(
    *students: tuple[StudentRecord, tuple[ProofItem, ...]],
    items: Sequence[ChecklistItem] = ITEMS,
    rules: Sequence[Rule] = (),
    **more: Any,
) -> MemoryRun:
    """Ranked by the engine, as a real run is."""
    checklist = Checklist(
        job_id="job-1",
        version=1,
        status="APPROVED",
        items=tuple(items),
        rules=tuple(rules),
        jd_text="",
    )
    order = "SCORE" if more.get("uses_ai", True) else "FIT"
    ranked = rank_records(checklist, [s for s, _ in students], {}, Settings(), order, is_final=True)
    own = {f"{record.student_id}-v1": entries for record, entries in students}
    return MemoryRun({r.student_id: r for r in ranked}, own, checklist, **more)


def three_students(**more: Any) -> MemoryRun:
    return make_run(
        student("asha", {"react": "a", "sql": "a", "docker": "e"}),
        student("dev", {"react": "d", "sql": "b", "docker": "b"}),
        student("meera", {"react": "e", "sql": "d", "docker": "e"}),
        **more,
    )


def people(names: Mapping[str, str] = NAMES, facts: Mapping[str, Any] | None = None) -> People:
    known = facts or {}
    return People(
        {i: Person(n, **({"facts": known[i]} if i in known else {})) for i, n in names.items()}
    )


def make_session(run: Any = None, who: People | None = None, *known: str) -> Session:
    """`known` students already have the short names S1, S2 and so on."""
    labels = Labels()
    for id_ in known:
        labels.for_student(id_)
    return Session(run or three_students(), who or people(), labels)


def call(session: Session, tool: str, **arguments: Any) -> dict[str, Any]:
    """Without a model, but with the arguments checked as they are for one."""
    chosen = next(t for t in TOOLS if t.name == tool)
    given = chosen.function_schema.validator.validate_python(arguments)
    return chosen.function(SimpleNamespace(deps=session), **given)
