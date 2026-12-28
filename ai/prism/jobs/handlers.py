"""Every job type and the function that does one step of it. See runner.py for the rules.

To add one, import its function and add a line, for example "resume.read": read_resume_step.
"""

from prism.jobs.jd_draft import draft_jd_step
from prism.jobs.match_run import match_run_step
from prism.jobs.read_resume import read_resume_step
from prism.jobs.refresh_skills import refresh_skills_step
from prism.jobs.runner import StepFunction

HANDLERS: dict[str, StepFunction] = {
    "jd.draft": draft_jd_step,
    "resume.read": read_resume_step,
    "run.match": match_run_step,
    "skills.refresh": refresh_skills_step,
}
