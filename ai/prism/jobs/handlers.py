"""Every job type and the function that does one step of it. See runner.py for the rules.

To add one, import its function and add a line, for example "resume.read": read_resume_step.
"""

from prism.jobs.jd_draft import draft_jd_step
from prism.jobs.read_resume import read_resume_step
from prism.jobs.refresh_skills import refresh_skills_step
from prism.jobs.review_resume import review_resume_step
from prism.jobs.runner import StepFunction
from prism.jobs.update_matches import match_run_and_later_resumes, update_matches_step

HANDLERS: dict[str, StepFunction] = {
    "jd.draft": draft_jd_step,
    "resume.read": read_resume_step,
    "resume.review": review_resume_step,
    "run.match": match_run_and_later_resumes,
    "matches.update": update_matches_step,
    "skills.refresh": refresh_skills_step,
}
