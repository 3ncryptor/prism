"""How much of the checklist has a clear answer. Spec: buildPlan.md section 11.8.

It is not the chance of being selected.
"""

from collections.abc import Sequence
from typing import Literal

from prism.engine.score import must_weights
from prism.models.checklist import ChecklistItem
from prism.models.run import Chances, ItemMark
from prism.models.settings import ConfidenceSettings, Settings


def is_clear(chances: Chances, settings: ConfidenceSettings) -> bool:
    return chances.used >= settings.clear or chances.e >= settings.clear


def confidence_index(
    items: Sequence[ChecklistItem], marks: dict[str, ItemMark], settings: Settings
) -> float | None:
    """0 to 100, by weight of the must-have items. None if the JD has no must-have."""
    weights = must_weights(items, settings.score)
    if not weights:
        return None
    clear = sum(weight for item_id, weight in weights.items() if marks[item_id].clear)
    return 100 * clear / sum(weights.values())


def confidence_level(
    index: float, settings: ConfidenceSettings
) -> Literal["HIGH", "MEDIUM", "LOW"]:
    if index >= settings.high:
        return "HIGH"
    return "MEDIUM" if index >= settings.medium else "LOW"
