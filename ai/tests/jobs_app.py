"""The real service plus the test-only job type. Started by tests/integration/aiService.ts."""

from main import app
from prism.jobs.handlers import HANDLERS
from tests.jobs import TEST_HANDLERS

__all__ = ["app"]

HANDLERS.update(TEST_HANDLERS)
