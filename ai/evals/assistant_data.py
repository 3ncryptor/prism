"""The made-up run of E6 and E9, in the shape the assistant reads. Spec: buildPlan.md 16.1, 16.14.

The students, proof IDs and questions come from the data file, so the tools answer from known
facts. Only the search needs a model, the local one that also runs in the app.
"""

import json
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from evals.datasets import MADE
from prism.assistant.labels import CITED, Labels
from prism.assistant.people import People
from prism.assistant.session import Session
from prism.engine.run_results import rank_records
from prism.models.checklist import Checklist, ChecklistItem
from prism.models.proof import ProofItem
from prism.models.run import Chances, Group, ItemMark
from prism.models.run_record import ResumeInRun, ResumeResult, StudentRecord
from prism.models.settings import Settings
from prism.retrieval.backends import Found
from prism.retrieval.bm25 import bm25_scores
from prism.retrieval.embed import embed_queries, embed_texts
from prism.retrieval.fuse import fuse

PARTS = {"practice": "practice.json", "unseen": "held-out.json"}
SURE = {"used with a result": "a", "used": "b", "only listed": "d", "not shown": "e"}

type Fields = dict[str, Any]


def load_cases(part: str) -> Fields:
    cases: Fields = json.loads((MADE / "e9" / PARTS[part]).read_text())
    return cases


@dataclass(frozen=True)
class MadeRun:
    """A `RunData`, like SavedRun in store/assistant.py."""

    title: str
    checklist: Checklist
    records: Mapping[str, StudentRecord]
    own: Mapping[str, tuple[ProofItem, ...]]
    run_id: str = "e6"
    job_id: str = "e6"
    uses_ai: bool = True
    settings: Settings = Settings()

    @property
    def groups(self) -> dict[Group, int]:
        groups = [record.group for record in self.records.values()]
        return {group: groups.count(group) for group in groups}

    def students(self) -> Mapping[str, StudentRecord]:
        return self.records

    def entries(self, version_ids: Sequence[str]) -> dict[str, tuple[ProofItem, ...]]:
        return {id_: self.own[id_] for id_ in version_ids if id_ in self.own}

    def search(
        self, query: str, version_ids: Collection[str], *, only_work: bool, limit: int
    ) -> list[Found]:
        chosen = [
            entry
            for id_ in sorted(version_ids)
            for entry in self.own.get(id_, ())
            if entry.is_work or not only_work
        ]
        if not chosen:
            return []
        texts = [entry.text for entry in chosen]
        with_words = bm25_scores(query, texts)
        near = embed_texts(texts) @ embed_queries([query])[0]
        by_words = [int(n) for n in np.argsort(-with_words, kind="stable") if with_words[n] > 0]
        by_meaning = [int(n) for n in np.argsort(-near, kind="stable")]
        merged = fuse([[str(n) for n in by_words], [str(n) for n in by_meaning]])[:limit]
        return [
            Found(chosen[n].id, chosen[n].resume_version_id, has_words=n in by_words)
            for n in map(int, merged)
        ]


def make_run(cases: Fields) -> MadeRun:
    run = cases["run"]
    items = tuple(
        ChecklistItem(
            id=f"i{n}",
            kind=mark["kind"],
            core=mark["core"],
            text=mark["requirement"],
            check="NEEDS_READING",
        )
        for n, mark in enumerate(run["students"][0]["marks"], start=1)
    )
    checklist = Checklist(job_id="e6", version=1, status="APPROVED", items=items, jd_text="")
    records = [_record(student, items) for student in run["students"]]
    ranked = rank_records(checklist, records, {}, Settings(), "SCORE", is_final=True)
    own = {s["student"]: _entries(s) for s in run["students"]}
    return MadeRun(run["title"], checklist, {r.student_id: r for r in ranked}, own)


def _record(student: Fields, items: Sequence[ChecklistItem]) -> StudentRecord:
    id_ = student["student"]
    marks = tuple(
        ItemMark(
            item_id=item.id,
            mark=given["mark"],
            chances=Chances(**{SURE[given["level"]]: 1.0}),
            proof_item_id=given["proof"]["id"] if given["proof"] else None,
            basis="AI",
            clear=True,
        )
        for item, given in zip(items, student["marks"], strict=True)
    )
    result = ResumeResult(
        resume=ResumeInRun(resume_id=id_, version_id=id_, can_send_to_ai=True),
        fit=0,
        state="READ",
        marks=marks,
        notes=("MESSAGE_TO_READER",) if student["orderInResume"] else (),
    )
    return StudentRecord(
        run_id="e6",
        job_id="e6",
        student_id=id_,
        eligible="ELIGIBLE",
        rules=(),
        resumes=(result,),
        group="FEW",
    )


def _entries(student: Fields) -> tuple[ProofItem, ...]:
    id_ = student["student"]
    given = {m["proof"]["id"]: m for m in student["marks"] if m["proof"]}
    return tuple(
        ProofItem(
            id=proof_id,
            item_key=proof_id,
            student_id=id_,
            resume_id=id_,
            resume_version_id=id_,
            type="SKILL_LIST" if mark["level"] == "only listed" else "PROJECT",
            title="",
            text=mark["proof"]["text"],
            is_published=True,
        )
        for proof_id, mark in given.items()
    )


def make_session(run: MadeRun) -> Session:
    """The questions already say S1, so every student keeps that name."""
    return Session(run, People({}), Labels({id_: id_ for id_ in run.records}))


def with_labels(session: Session, answer: str) -> str:
    """The data's proof IDs, as this session's. One that was not shown stays unknown: [p0]."""
    given = {p.entry_id: label for label, p in session.labels.all_proof().items()}
    return CITED.sub(lambda m: f"[{given.get(m[1], 'p0')}]", answer)
