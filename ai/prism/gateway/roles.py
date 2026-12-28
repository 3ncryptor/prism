"""Which model does which job. Spec: buildPlan.md section 15."""

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum

from prism.gateway.errors import SettingMissing


class Role(StrEnum):
    EXTRACT = "extract"
    JUDGE = "judge"
    ASSIST = "assist"


@dataclass(frozen=True)
class Models:
    judge: str = "gemini-decision-2"
    extract: str = "gemini-3.1-flash-lite"
    assist: str = "gemini-3.5-flash-lite"

    def __post_init__(self) -> None:
        # The judge uses a different API, so no other role can use its model.
        if self.judge in (self.extract, self.assist):
            raise SettingMissing("MODEL_JUDGE must differ from MODEL_EXTRACT and MODEL_ASSIST")

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> "Models":
        return cls(
            judge=env.get("MODEL_JUDGE") or cls.judge,
            extract=env.get("MODEL_EXTRACT") or cls.extract,
            assist=env.get("MODEL_ASSIST") or cls.assist,
        )

    def home(self, role: Role) -> str:
        return {Role.JUDGE: self.judge, Role.EXTRACT: self.extract, Role.ASSIST: self.assist}[role]

    def candidates(self, role: Role) -> tuple[str, ...]:
        """The role's own model, then its fallback. The judge has none: marks must be comparable."""
        if role is Role.JUDGE:
            return (self.judge,)
        other = self.assist if role is Role.EXTRACT else self.extract
        return tuple(dict.fromkeys((self.home(role), other)))


def is_on(env: Mapping[str, str]) -> bool:
    mode = env.get("AI_MODE") or "on"
    if mode not in ("on", "off"):
        raise SettingMissing("AI_MODE must be on or off")
    return mode == "on"
