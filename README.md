# Prism

Prism helps a college placement cell match student resumes to job descriptions, with proof from the resume for every mark.

**Status:** version 1 is being built on the `v1` branch. Sign-up and sign-in work. Most other files only hold a note saying which feature will fill them. To list those files:

```bash
git grep -l "Not built yet"
```

The full design, with the reason for each decision, is in [buildPlan.md](buildPlan.md).

## Structure

```text
app/                 Next.js screens and web API
  (auth)/            sign-up, sign-in, password reset
  admin/             placement cell screens
  student/           student screens
  api/               web API routes
components/          shared UI: ui, layout, shared
lib/                 web backend: auth, services, database, email
ai/                  Python AI service
  prism/documents/   read PDFs, remove personal details, find proof
  prism/engine/      eligibility, fit, marks, score, groups
  prism/gateway/     AI model calls, limits, prompts
  prism/judge/       AI reading of resumes
  prism/retrieval/   embeddings and search
  prism/assistant/   questions about results
  evals/             test data, metrics, experiments
scripts/             setup and seed scripts
tests/               unit, integration and browser tests
```

## Run it

Needs Node 24, Docker and, for `ai/`, [uv](https://docs.astral.sh/uv/). Copy `.env.example` to `.env` and set `AUTH_SECRET` and `AI_SERVICE_SECRET` first.

```bash
npm ci
docker compose up -d mongo
npm run seed            # test accounts; prints new passwords each time
npm run dev
```

To make a real placement cell account, run `npm run create-officer`.

The AI service has its own notes in [ai/README.md](ai/README.md).
