## Backend Handoff: v1 feature 0.1

### Changed
- `.nvmrc`, `engines`, `Dockerfile`: Node 24. All package versions are exact.
- `next` and `eslint-config-next` 16.3.4 to 16.5.3; `mongodb` 6.21 to 8.0.0; `@types/node` 20 to 24.
- `docker-compose.yml` and the test fixture: MongoDB 8.0, the version Atlas Free runs.
- `.github/workflows/ci.yml`: one job with secret scan, lint, types, tests and build (D82).
- `next.config.ts`: `agentUpgrade: false`, so Next.js doesn't add upgrade instructions for coding agents to `AGENTS.md`.
- S3 test container: RustFS 1.0.3, because the MinIO images were removed from Docker Hub.
- Two E2E tests updated to the landing page as redesigned in feature 27b. They failed on `main` too.

### Found on the way
Driver 8 loads `os` with a dynamic `import()`. Jest blocks that, the driver hides the error, and the server then refuses the connection with
"Missing required sub-document 'driver'". The integration scripts therefore set `NODE_OPTIONS=--experimental-vm-modules`.
Use `npm run test:integration`, not plain `npx jest`. The app itself is not affected: plain Node connects, also when the server starts late.

### Known limitations
- High and critical package advisories remain until feature 1.1.
- An existing local `mongo-data` volume from 7.0 is opened by 8.0 on the next `docker compose up`. Back it up first if it matters.

### No frontend work
This feature has no screens, so there is no frontend handoff.
