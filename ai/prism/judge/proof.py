"""Asks the AI which entry proves a mark best. Spec: buildPlan.md section 13.1.

It changes only the entry the officer sees first, never a mark.
"""

from collections.abc import Sequence

from prism.gateway.calls import Links
from prism.gateway.guardrails import Choice
from prism.gateway.prompt_files import load_prompt
from prism.gateway.service import Gateway
from prism.judge.questions import ask_about, prompt_parts, skills_shown
from prism.judge.read import ResumeToRead, check_can_send, entries_for_model
from prism.models.checklist import ChecklistItem

PROMPT = "pick_proof.v2"
NONE = "z_none"


def pick_proof(
    gateway: Gateway,
    resume: ResumeToRead,
    items: Sequence[ChecklistItem],
    *,
    run_id: str | None = None,
) -> dict[str, str]:
    """Entry IDs by item ID. An item is left out when the AI finds no entry for it."""
    check_can_send(resume)
    if not items or not resume.entries:
        return {}
    parts, shown = prompt_parts(PROMPT), skills_shown(resume.entries)
    ids = {f"e{number}": entry.id for number, entry in enumerate(resume.entries, start=1)}
    options = {name: parts["entry"].replace("{id}", name) for name in ids}
    names = {f"r{number}": item for number, item in enumerate(items, start=1)}
    answer = gateway.decide(
        load_prompt(PROMPT),
        entries_for_model(resume.entries),
        {
            name: Choice(ask_about(item, parts, shown), {**options, NONE: parts["none"]})
            for name, item in names.items()
        },
        names=[resume.student_name],
        links=Links(resume_id=resume.id, run_id=run_id),
    )
    best = {
        item.id: max(answer.choices[name], key=answer.choices[name].__getitem__)
        for name, item in names.items()
    }
    return {item_id: ids[name] for item_id, name in best.items() if name != NONE}
