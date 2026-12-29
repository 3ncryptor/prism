"""The five numbers an officer may change for one job. Spec: buildPlan.md section 11.10 (D117)."""

from pydantic import Field, model_validator

from prism.models.base import Record


class Tuning(Record):
    good: float = Field(ge=30, le=74)
    strong: float = Field(ge=60, le=95)
    good_core_misses: int = Field(ge=0, le=2)
    listed: float = Field(ge=0, le=0.7)
    nice: float = Field(ge=0, le=0.4)

    @model_validator(mode="after")
    def _strong_is_above_good(self) -> "Tuning":
        if self.strong <= self.good:
            raise ValueError("strong must be above good")
        return self
