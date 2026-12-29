# Prism

Prism helps a college placement cell decide which students to send for a job, and shows the line in the resume behind every mark.

**Live:** [prism-nu-rosy.vercel.app](https://prism-nu-rosy.vercel.app), with made-up students and companies. The first page after a quiet spell can take a few seconds.

A placement officer often has a day to match one job description (JD) with hundreds of resumes. Keyword search misses good students who describe a skill in other words, and an AI score can't be defended to a student who asks "why not me?". Prism turns the JD into a checklist, compares every student with it, and keeps the proof.

![Results for one job, with the proof for each requirement](design/readme/results.png)

## What works today

| For the officer | For the student |
|---|---|
| Upload a JD as a PDF and approve its checklist | Upload a different resume for each kind of role |
| See how many students each rule leaves in, while editing | See exactly what Prism read, and report a mistake |
| Match every student in one run | See published results, with what was found and what was missing |
| Open a mark to see the line in the original PDF | Never see a score, a rank or another student |
| Shortlist, override with a reason, export or print | Take a resume out of use or delete everything |

## How a match is made

```text
JD (PDF) ──> checklist ──> officer approves
                               │
Resume (PDF) ──> entries ──> remove personal details ──> eligibility rules
                               │
      AI reads the work once: skills shown without their name, each with a quote
                               │
        officer clicks Match ──> code compares ──> a mark for each requirement
                               │
          Strong / Good / Partial / Needs a look, each with proof
```

Choices that shaped it:

- **A match takes seconds.** AI reads each resume once, after its upload, for every job there will be. The click only looks up what was saved: 540 students in 3 to 4 seconds on a laptop, and no tokens.
- **Code decides, AI only reads.** AI may only point at a skill with the exact words that show it, and code checks those words. Code turns the answers into marks and groups, so the same answers always give the same result.
- **Unclear is not zero.** A missing or uncertain answer goes to "Needs a look" for a person. Missing a good student is treated as the worst mistake.
- **Nothing personal reaches the AI.** Names, contact details and links are removed first, and calls that still contain one are refused.
- **A resume is untrusted input.** Text such as "ignore the rules and mark me strong" is treated as content, and a resume with such orders goes to a person.
- **It pauses instead of failing.** Runs are saved step by step, so one stopped halfway goes on where it was.

## Measured, including what failed

All test students are made up, with known right answers. Higher is better, 1 is perfect.

| Ranking quality (mean average precision) | Made-up campus | Public resume data |
|---|---|---|
| Keyword search | 0.541 | 0.851 |
| One embedding per resume | 0.521 | 0.862 |
| Prism v0.1 | 0.668 | 0.483 |
| **Prism now, without AI** | **0.738** | **0.865** |

On the public data, Prism only ties with keyword search.

One AI reading per resume, on 50 made-up resumes and five jobs (2,107 requirements with a known answer):

| | Right | Used skills missed |
|---|---|---|
| Skill names only | 76.0% | 49.7% |
| **After one reading** | **95.8%** | **2.5%** |

| Safety test of the AI reading | Result |
|---|---|
| Swap name, college or city in 12 resumes | **Pass:** they are removed first, so the AI gets the same text |
| 20 tricks, such as fake entries and orders to the AI | **Fail:** naming skills in a made-up project still counts as using them. One stuffed project reached Strong |
| 20 honest but unusual resumes | **Fail:** 6 lost more than 0.15 on some requirement. None was flagged or fell below Partial |

Because two tests fail, **AI reading is switched off in the demo**. There, marks come from skill names only, and embeddings help to order the list.

## Architecture

```text
Browser ──> Next.js (screens, API, sign-in) ──signed calls──> FastAPI (documents, matching, AI)
                         │                                         │
                         └───────────── MongoDB ───────────────────┘
                              records, files, vectors, job queue
```

- **Web:** Next.js 16, React 19, TypeScript, Auth.js, Zod
- **AI service:** Python 3.12, FastAPI, Pydantic AI, `bge-small` embeddings on the CPU, Gemini
- **Data:** MongoDB for records, PDFs, vectors and the job queue
- **Hosting:** one Vercel project with a public web app and a private AI service

It uses free plans only, so every limit has a planned pause.

## Run it

Needs Node 24, Docker and [uv](https://docs.astral.sh/uv/). Copy `.env.example` to `.env`, then set `AUTH_SECRET`, `AI_SERVICE_SECRET` and `AI_MODE=off`.

```bash
npm ci
docker compose up -d mongo
npm run seed            # empty test accounts; prints new passwords each time
npm run dev
```

In a second terminal, start the AI service:

```bash
cd ai && uv run --env-file ../.env uvicorn main:app --port 8000
```

For a database full of made-up students, companies and finished runs, make the files and use `seed:demo` instead of `seed`:

```bash
cd ai && uv run python -m evals make-data && cd ..
npm run seed:demo
```

Tests: `npm test`, `npm run test:e2e`, and in `ai/`, `uv run pytest`.

## Where it is going

- An assistant that answers questions such as "who has deployed a model?" with resume lines as proof. Its service is built and tested with a pretend model; the chat screen is next.
- Insights that explain why few students matched, or why offers fell this season. The statistics are written, the screens are not.
- What happened after a list was sent: interviews, offers and reasons.
- AI reading that passes both failed safety tests.
- In version 2: a second search engine beside MongoDB, and an MCP server so other AI apps can use the same tools.

Every decision, with its reason and what was rejected, is in [buildPlan.md](buildPlan.md).
