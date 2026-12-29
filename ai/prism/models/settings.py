"""The scoring numbers, in one versioned record. Spec: buildPlan.md section 11.6.

All are starting values. Changes are released as section 16.11 says, never edited in place.
"""

from pydantic import Field

from prism.models.base import Record


class FitSettings(Record):
    req: float = 0.50
    cos: float = 0.25
    kw: float = 0.25
    core: float = 2
    must: float = 1
    nice: float = 0.5
    listed: float = 0.6
    similar: float = 0.5


class ReadSettings(Record):
    proof_for: int = 60  # not used since D112. Saved runs have it
    unclear_below: float = 0.6


class MarkSettings(Record):
    a_result: float = 1.0
    b_used: float = 0.8
    c_related: float = 0.5
    d_listed: float = 0.35
    e_not_shown: float = 0


class ScoreSettings(Record):
    nice: float = 0.2
    nice_item_max: float = 0.75
    core_weight: float = 2
    experience_max: float = 0.1
    months_per_project: int = 2
    project_months_max: int = 4
    near_tie: float = 2


class GroupSettings(Record):
    strong: float = 75
    strong_core_used: float = 0.5
    good: float = 55
    good_core_min: float = 0.5
    good_core_misses: int = 1
    partial: float = 35


class ConfidenceSettings(Record):
    clear: float = 0.8
    high: float = 75
    medium: float = 40


class Settings(Record):
    version: int = Field(default=1, ge=1)
    fit: FitSettings = FitSettings()
    read: ReadSettings = ReadSettings()
    marks: MarkSettings = MarkSettings()
    score: ScoreSettings = ScoreSettings()
    groups: GroupSettings = GroupSettings()
    confidence: ConfidenceSettings = ConfidenceSettings()
    show: int = 60
