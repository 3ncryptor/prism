"""The team's guidance, one record for each version, and which texts passed a trial.

Only this service writes them, because only it can say that a text passed.
"""

from contextlib import suppress
from datetime import UTC, datetime
from hashlib import sha256
from typing import Any

from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from prism.gateway.prompt_files import Prompt, load_prompt, with_guidance
from prism.models.guidance import GuidanceVersion, GuidedTask

# The file each task uses now.
PROMPTS: dict[GuidedTask, str] = {
    "resume_review": "resume_review.v1",
    "assist": "assist.v1",
    "jd_extract": "jd_extract.v1",
}
FIRST = 1  # the version without guidance, which has no record

type Fields = dict[str, Any]


class GuidanceStore:
    def __init__(self, database: Database[Fields]) -> None:
        self._versions = database["aiGuidance"]
        self._passed = database["aiGuidancePassed"]

    def prompt(self, task: GuidedTask) -> Prompt:
        """What the model gets now. Guidance that was tried with older instructions is left out."""
        base = load_prompt(PROMPTS[task])
        newest = self._versions.find_one({"task": task}, sort=[("version", DESCENDING)])
        if newest is None or newest["prompt"] != base.name:
            return base
        return with_guidance(base, newest["text"], newest["version"])

    def versions(self, task: GuidedTask) -> tuple[GuidanceVersion, ...]:
        """Newest first. The last one is always the version without guidance."""
        found = self._versions.find({"task": task}).sort("version", DESCENDING)
        saved = [
            GuidanceVersion(version=v["version"], text=v["text"], by=v["by"], at=v["at"])
            for v in found
        ]
        return (*saved, GuidanceVersion(version=FIRST, text=""))

    def is_in_use(self, task: GuidedTask) -> bool:
        newest = self._versions.find_one({"task": task}, sort=[("version", DESCENDING)])
        return newest is None or newest["prompt"] == PROMPTS[task]

    def remember_passed(self, task: GuidedTask, text: str) -> None:
        with suppress(DuplicateKeyError):
            self._passed.insert_one({"_id": _key(task, text), "task": task, "at": _now()})

    def has_passed(self, task: GuidedTask, text: str) -> bool:
        return text == "" or self._passed.find_one({"_id": _key(task, text)}) is not None

    def save(self, task: GuidedTask, text: str, officer_id: str) -> bool:
        """The next version. False when someone else saved one at the same moment."""
        version = self.versions(task)[0].version + 1
        record = {
            "_id": f"{task}:{version}",
            "task": task,
            "version": version,
            "text": text,
            "prompt": PROMPTS[task],
            "by": officer_id,
            "at": _now(),
        }
        try:
            self._versions.insert_one(record)
        except DuplicateKeyError:
            return False
        return True


def _key(task: GuidedTask, text: str) -> str:
    """With the prompt's name, so new instructions need a new trial."""
    return f"{task}:{sha256(f'{PROMPTS[task]}\n{text}'.encode()).hexdigest()}"


def _now() -> datetime:
    return datetime.now(UTC)
