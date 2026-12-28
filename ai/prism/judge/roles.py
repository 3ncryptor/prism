"""What each role means, and which roles a resume suits. The words are tested: section 11.7.

A role helps an officer to browse. It never keeps a student out of a matching run.
"""

from prism.gateway.calls import Links
from prism.gateway.guardrails import YesNo
from prism.gateway.prompt_files import load_prompt
from prism.gateway.service import Gateway
from prism.judge.read import ResumeToRead, check_can_send, entries_for_model

PROMPT = "role_questions.v1"
ROLE_SLOT = "{role description}"
SUGGEST_FROM = 0.5

ROLES = {
    "SDE": "software development: building web, mobile, backend or systems software",
    "AI": "AI or machine learning engineering: building with models, LLM apps, agents, retrieval, "
    "or training and evaluating models",
    "DATA": "data analysis or data engineering: SQL, dashboards, statistics, reporting or data "
    "pipelines",
    "PRODUCT": "product roles: user research, product specs, roadmaps, or measuring how people use "
    "a product. Building the software alone does not count",
    "CONSULTING": "consulting or business analysis: case competitions, market research, business "
    "strategy, client projects. Dashboards and reports alone do not count",
}


def suggest_roles(gateway: Gateway, resume: ResumeToRead) -> tuple[str, ...]:
    """The roles this resume has real work for, likeliest first. Raises one of gateway/errors.py."""
    check_can_send(resume)
    prompt = load_prompt(PROMPT)
    chances = gateway.decide(
        prompt,
        entries_for_model(resume.entries),
        {name: YesNo(prompt.text.strip().replace(ROLE_SLOT, text)) for name, text in ROLES.items()},
        names=[resume.student_name],
        links=Links(resume_id=resume.id),
        purpose="upload",
    ).yes
    likely = [name for name in ROLES if chances[name] >= SUGGEST_FROM]
    return tuple(sorted(likely, key=lambda name: -chances[name]))
