"""Prompt files with several parts."""

import re
from functools import lru_cache

from prism.gateway.prompt_files import load_prompt


@lru_cache(maxsize=8)
def prompt_parts(name: str) -> dict[str, str]:
    """A part starts with a line such as "# question"."""
    parts = re.split(r"^# (\w+)\n", load_prompt(name).text, flags=re.M)
    return dict(zip(parts[1::2], (part.strip("\n") for part in parts[2::2]), strict=True))
