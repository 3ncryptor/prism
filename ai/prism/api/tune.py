"""Tuning one job: what other numbers would do, and using them. Spec: buildPlan.md section 11.10."""

from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import Field

from prism.api.errors import ApiError
from prism.api.runs import open_for_officer
from prism.api.security import Actor, SignedRoute, current_actor
from prism.engine.run_results import rank_records
from prism.engine.tune import mark_again, tuning_of, with_tuning
from prism.engine.what_if import GOOD_GROUPS, LOW_GROUPS
from prism.models.base import Record
from prism.models.checklist import ExperienceRule
from prism.models.run import Group
from prism.models.run_record import StudentRecord
from prism.models.settings import Settings
from prism.models.tuning import Tuning
from prism.store.assistant import SavedRun
from prism.store.database import get_database
from prism.store.run_inputs import read_settings
from prism.store.runs import RunBusyError, RunGoneError, RunPublishedError, RunStore
from prism.store.what_if import read_past_results

MAX_CASES = 300
SCORE_STEPS = 20

type Id = Annotated[str, Field(min_length=1, max_length=64)]

router = APIRouter(route_class=SignedRoute)


class PastCase(Record):
    """A student whom a company took, or whom an officer added by hand."""

    run_id: Id
    student_id: Id


class TunePreviewRequest(Record):
    run_id: Id
    tuning: Tuning | None = None  # None: the numbers of the run itself
    cases: tuple[PastCase, ...] = Field(default=(), max_length=MAX_CASES)


class TunePreview(Record):
    """`comes_in` and `leaves` are about Strong and Good together, against the saved result."""

    tuning: Tuning  # what this answer was made with
    usual: Tuning  # what a job starts from
    groups: dict[Group, int]
    scores: tuple[dict[Group, int], ...]  # how many are in each step of five, from 0 to 100
    comes_in: tuple[str, ...]
    leaves: tuple[str, ...]
    cases: int  # the past cases that Prism had put below Good
    found: int  # those of them that these numbers would call good


class TuneRequest(Record):
    run_id: Id
    tuning: Tuning


class Tuned(Record):
    groups: dict[Group, int]


@router.post("/internal/runs/tune-preview")
def preview_tuning(
    request: TunePreviewRequest, actor: Annotated[Actor, Depends(current_actor)]
) -> TunePreview:
    """Nothing is saved."""
    run = open_for_officer(request.run_id, actor)
    tuning = request.tuning or tuning_of(run.settings)
    before = run.students()
    after = _rank(run, list(before.values()), with_tuning(run.settings, tuning))
    cases, found = _past_cases(request.cases, tuning)
    return TunePreview(
        tuning=tuning,
        usual=tuning_of(read_settings(get_database())),
        groups=dict(Counter(record.group for record in after)),
        scores=_scores(after),
        comes_in=_only_good_in(after, before),
        leaves=_only_good_in(before.values(), {r.student_id: r for r in after}),
        cases=cases,
        found=found,
    )


@router.post("/internal/runs/tune")
def use_tuning(request: TuneRequest, actor: Annotated[Actor, Depends(current_actor)]) -> Tuned:
    """Ranks the run again with these numbers and keeps them for the job's next runs."""
    run = open_for_officer(request.run_id, actor)
    database = get_database()
    settings = with_tuning(run.settings, request.tuning)
    is_usual = request.tuning == tuning_of(read_settings(database))

    def rank(records: Sequence[StudentRecord]) -> list[StudentRecord]:
        return _rank(run, records, settings)

    try:
        groups = RunStore(database).tune(
            run.run_id, settings, None if is_usual else request.tuning, rank
        )
    except RunGoneError:
        raise ApiError(404, "NOT_FOUND", "This run does not exist any more") from None
    except RunPublishedError:
        raise ApiError(409, "PUBLISHED", "Students can see this run") from None
    except RunBusyError:
        raise ApiError(409, "CHANGED", "New results are being added to this run") from None
    return Tuned(groups=groups)


def _rank(
    run: SavedRun, records: Sequence[StudentRecord], settings: Settings
) -> list[StudentRecord]:
    needs_entries = any(isinstance(rule, ExperienceRule) for rule in run.checklist.rules)
    versions = [r.resume.version_id for record in records for r in record.resumes]
    return rank_records(
        run.checklist,
        mark_again(records, settings.marks),
        run.entries(versions) if needs_entries else {},
        settings,
        "SCORE" if run.uses_ai else "FIT",
        is_final=True,
    )


def _scores(records: Iterable[StudentRecord]) -> tuple[dict[Group, int], ...]:
    steps: list[Counter[Group]] = [Counter() for _ in range(SCORE_STEPS)]
    for record in records:
        if record.score is not None and record.group != "NEEDS_LOOK":
            steps[min(SCORE_STEPS - 1, int(record.score * SCORE_STEPS / 100))][record.group] += 1
    return tuple(dict(step) for step in steps)


def _only_good_in(
    records: Iterable[StudentRecord], others: Mapping[str, StudentRecord]
) -> tuple[str, ...]:
    """Strong or Good here and not there, the best first."""
    found = [
        record
        for record in records
        if record.group in GOOD_GROUPS and others[record.student_id].group not in GOOD_GROUPS
    ]
    return tuple(r.student_id for r in sorted(found, key=lambda r: (r.position or 0, r.student_id)))


def _past_cases(cases: Sequence[PastCase], tuning: Tuning) -> tuple[int, int]:
    """Each is judged with its own run's checklist. One student at a time, because a group doesn't
    depend on the others."""
    wanted = {(case.run_id, case.student_id) for case in cases}
    past = [
        result
        for result in read_past_results(
            get_database(), {s for _, s in wanted}, {run_id for run_id, _ in wanted}
        )
        if (result.record.run_id, result.record.student_id) in wanted
        and result.record.group in LOW_GROUPS
    ]
    found = 0
    for result in past:
        settings = with_tuning(result.settings, tuning)
        [ranked] = rank_records(
            result.checklist,
            mark_again([result.record], settings.marks),
            result.entries,
            settings,
            "SCORE",
            is_final=True,
        )
        found += ranked.group in GOOD_GROUPS
    return len(past), found
