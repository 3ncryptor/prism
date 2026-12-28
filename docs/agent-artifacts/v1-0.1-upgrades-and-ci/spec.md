## Task: v1 feature 0.1, upgrades and CI

### Goal
Start v1 on supported versions, with every existing check running automatically. Plan: `buildPlan.md` §4, §27, §30.

### In scope / Out of scope
- In: branch `v1`; Node 24; Next.js 16.5.3; `mongodb` 8.0.0; MongoDB 8.0 for local use; exact versions; CI on GitHub.
- Out: other package advisories (feature 1.1), removing old packages (1.4), Python (0.4), deployment (0.5).

### API / Data Contract
No change.

### Acceptance Criteria
- [ ] Lint, types, unit, integration, build and E2E pass on Node 24 with the new versions
- [ ] The driver works against a real MongoDB server
- [ ] The Docker image builds on Node 24
- [ ] CI runs a secret scan and all the checks above, with no secrets and read-only access
- [ ] CI is green on GitHub
- [ ] Vercel offers Node 24
