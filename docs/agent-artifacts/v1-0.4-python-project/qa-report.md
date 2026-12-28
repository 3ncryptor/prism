## v1 feature 0.4: Python project (2026-12-28)

**Scope:** an empty but tested FastAPI service in `ai/`, with notes for a Node developer. No screens, so no frontend handoff. Plan: §6, §30.

- [x] `uv run pytest`: 5 of 5. Written before the code and seen failing first
- [x] `ruff check` and `ruff format --check` clean
- [x] Runs locally and answers `/internal/health`
- [x] The API description is not served; TypeScript types will be generated offline (1.2)
- [x] CI runs lint and tests after the web checks

**Verdict:** PASS. Next: 0.5 makes the web app call it.
