"""The real service plus the test-only job type. Started by tests/integration/aiService.ts."""

import os

from main import app
from prism.jobs.handlers import HANDLERS
from tests.jobs import TEST_HANDLERS

__all__ = ["app"]

HANDLERS.update(TEST_HANDLERS)

if os.environ.get("PRETEND_ASSISTANT"):
    from tests.pretend_assistant import switch_on

    switch_on()
