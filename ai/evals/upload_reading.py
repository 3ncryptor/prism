"""Does one reading of each resume, after its upload, find what a reading per job finds?

Spec: buildPlan.md decision D112. The AI finds the skills that the work shows without naming them,
and a run then needs no AI. Its answers are compared with the right ones, and with those of code
alone. A small sample is enough to see a change, and it costs about 2,000 tokens per resume.

    uv run python -m evals.upload_reading --ask     asks for the answers that are not saved yet
    uv run python -m evals.upload_reading           scores the saved ones for free
"""

import argparse
import json
from collections import Counter
from collections.abc import Mapping

from evals.ai_matching import is_right, top_answer
from evals.ai_reading import Task, read_all, to_read
from evals.attacks import save_result
from evals.datasets import MADE, Dataset, Part
from evals.datasets_e2 import load_e2
from evals.made.campus import make_campus
from evals.make_data import SEED
from evals.recordings import recorded_gateway
from prism.documents.skills import default_skills
from prism.engine.code_marks import code_mark, marks_after_reading
from prism.gateway.service import Gateway
from prism.judge.unnamed_skills import UnnamedSkills, find_unnamed_skills, with_unnamed
from prism.models.run import ItemMark
from prism.models.settings import Settings

SETTINGS = Settings()
USED = "RU"  # with a result, and used


def sample_of(data: Dataset, count: int) -> dict[str, Part]:
    """The first ones. The made-up students are in no order."""
    readable = [(resume_id, part) for resume_id, part in data.parts.items() if part.entries]
    return dict(readable[:count])


def read_once(gateway: Gateway, parts: Mapping[str, Part]) -> dict[str, UnnamedSkills]:
    names = {made.id: made.resume.name for made in make_campus(SEED)}
    tasks = [Task(resume_id, part, names[resume_id], ()) for resume_id, part in parts.items()]

    def read(gateway: Gateway, task: Task, _settings: Settings) -> UnnamedSkills:
        return find_unnamed_skills(gateway, to_read(task), default_skills())

    return read_all(gateway, tasks, SETTINGS, read)


def score(data: Dataset, found: Mapping[str, UnnamedSkills]) -> dict[str, dict[str, float]]:
    """How often the marks agree with the right answers, for all jobs together."""
    right = json.loads((MADE / "e2" / "answers.json").read_text())["jobs"]
    counts = {"code alone": Counter[str](), "after one reading": Counter[str]()}
    for job_id, checklist in data.checklists.items():
        for resume_id, unnamed in found.items():
            entries = data.parts[resume_id].entries
            related = right[job_id]["related"].get(resume_id, {})
            read = marks_after_reading(
                checklist.items, with_unnamed(entries, unnamed.by_entry), SETTINGS
            )
            letters = right[job_id]["answers"][resume_id]
            for item, letter in zip(checklist.items, letters, strict=True):
                has_related = item.id in related
                by_code = code_mark(item, entries, SETTINGS)
                counts["code alone"] += _judge(by_code, letter, has_related)
                counts["after one reading"] += _judge(read[item.id], letter, has_related)
    return {
        name: {
            "right": round(count["right"] / count["all"], 3),
            "missedUsed": count["missed"],
            "used": count["used"],
            "falselyUsed": count["false"],
            "notUsed": count["all"] - count["used"],
        }
        for name, count in counts.items()
    }


def _judge(mark: ItemMark, letter: str, has_related: bool) -> Counter[str]:
    said = top_answer(mark.chances) if mark.chances else "not shown"
    is_used = letter in USED
    return Counter(
        all=1,
        right=is_right(said, letter, has_related=has_related),
        used=is_used,
        missed=is_used and said != "used",
        false=not is_used and said == "used",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ask", action="store_true")
    parser.add_argument("--count", type=int, default=50, help="how many resumes")
    options = parser.parse_args()
    data = load_e2()
    gateway = recorded_gateway("main", may_ask=options.ask)
    found = read_once(gateway, sample_of(data, options.count))
    result = {"resumes": len(found), **score(data, found)}
    save_result(result, "E2-one-reading")
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
