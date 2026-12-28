## v1 feature 0.9: remove v0.1 code (2026-12-28)

**Scope:** delete everything v1 does not use (D86). Kept: sign-in, accounts, email, rate limits, database client, logging. Old code stays at commit `638a06d`.

- [x] No kept file imports a deleted one: types, lint and build pass
- [x] 62 unit, 10 integration and 5 E2E tests pass. The rest were removed together with the code they tested
- [x] In a real browser with throwaway databases: sign-up, unverified account blocked, verify, wrong password, sign-in, student kept out of `/admin`, sign-out, reset, old password refused, officer sign-in
- [x] Docker image builds; `docker compose config` is valid
- [x] `npm audit`: 32 left (1 critical, 4 high), for feature 1.1

**On purpose:** the sign-in pages have no styling until the new design (2.5).

**Verdict:** PASS
