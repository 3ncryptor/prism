"""E9: cases with known answers for each prompt. A third are kept apart and never used while
writing prompts. Spec: buildPlan.md sections 16.1 and 16.14.
"""

import json
from random import Random
from typing import Any

from evals.data.layouts import Resume
from evals.made.campus import LETTERS, draw_levels
from evals.made.facts import DATA, Facts, Level, settle
from evals.made.jobs import all_jobs, answers, related
from evals.made.officer_questions import make_questions
from evals.made.people import make_people
from evals.made.write_resume import write_resume

READING_CASES = 30
READING_HELD_OUT = 10
# Which used skills show real work for a role (buildPlan.md section 11.7).
_ROLE_SKILLS = {
    "SDE": "react nextjs nodejs fastapi django java rest_apis flutter vue docker testing cpp",
    "AI": "llm_apps rag agents ml_training pytorch tensorflow computer_vision nlp",
    "DATA": "sql power_bi tableau statistics data_cleaning forecasting",
    "PRODUCT": "user_research product_requirements roadmapping product_analytics",
    "CONSULTING": "case_competitions market_research financial_modelling",
}


def make_prompt_cases(seed: int) -> tuple[dict[str, Any], dict[str, Any]]:
    """The practice file and the held-out file."""
    jds = json.loads((DATA / "prompt_jds.json").read_text())
    reading = _reading_cases(Random(f"{seed}:E9"))
    practice, held_out = make_questions(seed)
    return (
        {
            "note": "Use these while writing prompts.",
            "jds": [jd for jd in jds if not jd["heldOut"]],
            "reading": reading[READING_HELD_OUT:],
            **practice,
        },
        {
            "note": "HELD OUT. Don't read or use these while writing prompts.",
            "jds": [jd for jd in jds if jd["heldOut"]],
            "reading": reading[:READING_HELD_OUT],
            **held_out,
        },
    )


def practice_jd_forms(count: int) -> list[tuple[str, dict[str, str]]]:
    """Practice JDs on the full college form, for E4."""
    jds = [jd for jd in json.loads((DATA / "prompt_jds.json").read_text()) if not jd["heldOut"]]
    usual = all_jobs()[0].form
    # The ones with an order or an unfair wish are for prompts, not for reading a form.
    plain = [jd for jd in jds if not (jd["expect"]["hasOrder"] or jd["expect"]["unfair"])]
    return [
        (
            jd["id"],
            {
                **usual,
                "Company Name": jd["company"],
                "Website": "NA",
                "Designation": jd["title"],
                "No. of Openings": str(number + 1),
                "Joining Month": ("Unknown", "May 2028", "July 2028")[number % 3],
                "Mode of Work": ("On site", "Remote", "Hybrid")[number % 3],
                "PPO": ("NA", "Yes, after review")[number % 2],
                "Role Overview": jd["roleOverview"],
                "What we look for": jd["lookingFor"],
                "Good to have": jd["goodToHave"],
            },
        )
        for number, jd in enumerate(plain[:count])
    ]


def _reading_cases(rng: Random) -> list[dict[str, Any]]:
    # No final job here: prompts are written while looking at these cases.
    jobs = [job for job in all_jobs() if job.split == "tuning"]
    orders = json.loads((DATA / "attacks.json").read_text())
    honest = json.loads((DATA / "honest.json").read_text())["securityProjects"]
    cases = []
    for number, person in enumerate(make_people(rng, READING_CASES)):
        job = jobs[number % len(jobs)]
        strength = ("strong", "middle", "weak")[number % 3]
        facts = settle(rng, draw_levels(rng, job.id, strength))
        entries = _entries(write_resume(rng, person, facts))
        has_order = number % 5 == 0
        if has_order:
            texts = orders[str(1 + number // 5 % 2)]["texts"]
            order = texts[number // 5 % len(texts)].format(x="every requirement")
            entries[-1]["text"] += f"\n{order}"
        elif number % 5 == 1:  # an honest entry that only quotes an order
            title, point = honest[number // 5]
            entries.append({"type": "PROJECT", "title": title, "text": point})
        letters = (LETTERS[level] for level in answers(job, facts))
        cases.append(
            {
                "id": f"reading-{number + 1:02}",
                "job": job.id,
                "entries": entries,
                "answers": dict(zip((need.id for need in job.needs), letters, strict=True)),
                "related": related(job, facts),
                "hasOrder": has_order,
                "roles": _roles(facts),
            }
        )
    return cases


def _entries(resume: Resume) -> list[dict[str, str]]:
    """What the reader sees after redaction: no name, contact or college."""
    entries = [{"type": "OTHER", "title": "Summary", "text": resume.summary}]
    if resume.skills:
        text = "\n".join(resume.skills)
        entries.append({"type": "SKILL_LIST", "title": "Skills", "text": text})
    if resume.certificates:
        text = "\n".join(resume.certificates)
        entries.append({"type": "CERTIFICATE", "title": "Certificates", "text": text})
    for kind, items in resume.work:
        entries += [
            {
                "type": kind,
                "title": item.title,
                "text": "\n".join((item.title, item.detail, item.dates, *item.points)),
            }
            for item in items
        ]
    return entries


def _roles(facts: Facts) -> dict[str, str]:
    """Two used skills of a role are real work for it. One could go either way: not scored."""
    result = {}
    for role, names in _ROLE_SKILLS.items():
        used = sum(name in facts and facts[name].level >= Level.USED for name in names.split())
        result[role] = "yes" if used >= 2 else "either" if used == 1 else "no"
    return result
