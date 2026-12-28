"""Marks and results of one run. Spec: buildPlan.md sections 11.2 and 21."""

from typing import Literal

from pydantic import Field, model_validator

from prism.models.base import Record

type Group = Literal["STRONG", "GOOD", "PARTIAL", "FEW", "NEEDS_LOOK", "NOT_ELIGIBLE"]
type RuleResult = Literal["PASS", "FAIL", "UNKNOWN"]
type Chance = float

CHANCES_TOLERANCE = 0.02


class Chances(Record):
    """How sure the reader is of each answer: result, used, related, only listed, not shown."""

    a: Chance = Field(default=0, ge=0, le=1)
    b: Chance = Field(default=0, ge=0, le=1)
    c: Chance = Field(default=0, ge=0, le=1)
    d: Chance = Field(default=0, ge=0, le=1)
    e: Chance = Field(default=0, ge=0, le=1)

    @model_validator(mode="after")
    def _adds_to_one(self) -> "Chances":
        if abs(self.a + self.b + self.c + self.d + self.e - 1) > CHANCES_TOLERANCE:
            raise ValueError("chances must add to 1")
        return self

    @property
    def used(self) -> float:
        return self.a + self.b


class ItemMark(Record):
    item_id: str
    mark: float = Field(ge=0, le=1)
    chances: Chances | None
    basis: Literal["AI", "CODE_ONLY", "CODE_RAISED", "NOT_CHECKED"]
    clear: bool
    proof_item_id: str | None = None

    @property
    def is_checked(self) -> bool:
        return self.basis != "NOT_CHECKED"

    @property
    def used(self) -> float:
        return self.chances.used if self.chances else 0


class RuleCheck(Record):
    rule: str
    result: RuleResult
    blocking: bool
