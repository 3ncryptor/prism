"""Every job type and the function that does one step of it. See runner.py for the rules.

To add one, import its function and add a line, for example "resume.read": read_resume_step.
"""

from prism.jobs.read_resume import read_resume_step
from prism.jobs.runner import StepFunction

HANDLERS: dict[str, StepFunction] = {
    "resume.read": read_resume_step,
}
