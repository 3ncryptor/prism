## QA Report: v1 feature 0.1 (2026-12-28, Node 24.17)

### Acceptance criteria
- [x] Checks on the new versions: PASS. Lint, types and build clean; 255 of 255 unit; 22 of 22 integration (1 live-AI test skipped on purpose); 5 of 5 E2E
- [x] Driver against a real server: PASS on MongoDB 7.0 and 8.3 locally. 8.0 itself first runs in CI
- [x] Docker image: PASS, builds on Node 24. Not started with `docker compose`
- [x] CI file: valid by actionlint; read-only, no secrets, actions pinned by commit
- [ ] CI green on GitHub: PENDING, needs a push
- [x] Vercel offers Node 24: PASS (vercel.com docs, 2026-12-28)

### Regressions
None. The 2 E2E failures found were also present on `main`.

### Scope beyond the plan
`agentUpgrade: false`, and the 2 E2E test corrections.

### Verdict
PASS locally. The feature closes when CI is green.
