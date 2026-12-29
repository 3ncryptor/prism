"""One job's own numbers in place of the usual ones. Spec: buildPlan.md section 11.10.

Marks are made again from the chances that a run saved, so no resume is read and no AI is called.
Fit doesn't use these numbers and stays as it is.
"""

from collections.abc import Iterable

from prism.engine.score import mark_from_chances
from prism.models.run import ItemMark
from prism.models.run_record import StudentRecord
from prism.models.settings import MarkSettings, Settings
from prism.models.tuning import Tuning


def with_tuning(settings: Settings, tuning: Tuning) -> Settings:
    groups = {
        "good": tuning.good,
        "strong": tuning.strong,
        "good_core_misses": tuning.good_core_misses,
    }
    return settings.model_copy(
        update={
            "groups": settings.groups.model_copy(update=groups),
            "marks": settings.marks.model_copy(update={"d_listed": tuning.listed}),
            "score": settings.score.model_copy(update={"nice": tuning.nice}),
        }
    )


def tuning_of(settings: Settings) -> Tuning:
    return Tuning(
        good=settings.groups.good,
        strong=settings.groups.strong,
        good_core_misses=settings.groups.good_core_misses,
        listed=settings.marks.d_listed,
        nice=settings.score.nice,
    )


def mark_again(records: Iterable[StudentRecord], settings: MarkSettings) -> list[StudentRecord]:
    """The marks of every resume. `rank_records` then copies those of the chosen one."""
    return [
        record.model_copy(
            update={
                "resumes": tuple(
                    result.model_copy(
                        update={"marks": tuple(_mark_again(m, settings) for m in result.marks)}
                    )
                    for result in record.resumes
                )
            }
        )
        for record in records
    ]


def _mark_again(mark: ItemMark, settings: MarkSettings) -> ItemMark:
    if mark.chances is None:  # nobody checked it
        return mark
    return mark.model_copy(update={"mark": mark_from_chances(mark.chances, settings)})
