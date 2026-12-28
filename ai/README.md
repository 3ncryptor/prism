# Prism AI service

Python 3.12 and FastAPI. It reads documents, scores students and calls the AI models. Only the web app calls it.

## Commands (run inside `ai/`)

| Task | Command | In Node you would use |
|---|---|---|
| Install | `uv sync` | `npm ci` |
| Add a package | `uv add --bounds exact <name>` | `npm install --save-exact <name>` |
| Add a dev package | `uv add --dev --bounds exact <name>` | `npm install -D <name>` |
| Start with reload | `uv run --env-file ../.env uvicorn main:app --reload --port 8000` | `npm run dev` |
| Run waiting jobs | `uv run --env-file ../.env python -m prism.cli worker` | a queue worker |
| Test | `uv run pytest` | `npm test` |
| Measure the matching | `uv run python -m evals run` | none |
| Build the made-up test data (needs Node 24, 15 seconds) | `uv run python -m evals make-data` | a seed script |
| Check what the resume reader loses | `uv run python -m evals check-reader --set E4` | none |
| Lint, then format | `uv run ruff check .` and `uv run ruff format .` | `eslint`, `prettier` |

**First run:** the embedding model (about 67 MB) is downloaded once. Tests marked `model` need it, and tests marked `integration` need Docker.
`uv run pytest -m "not model and not integration"` skips both, as CI does.

**After changing a route or its input or output:** run `npm run types:ai` in the main folder. CI fails if the TypeScript types are out of date.

**A new route:** use `APIRouter(route_class=SignedRoute)` from `prism/api/security.py`, so only the web app can call it. Raise `ApiError` for expected errors.

**Checks against real services** (made-up data only):

| Command | What it proves |
|---|---|
| `uv run --env-file ../.env python -m checks.search` | This MongoDB has search, vector search and transactions. Uses its own temporary database |
| `uv run --env-file ../.env python -m checks.models` | The three free AI models answer, and traces hold no text. Uses about 4 free requests |
| `uv run --env-file ../.env python -m checks.jd` | Three made-up JDs (form, free text with an order inside, scan) become drafts. Needs `AI_LIMITS`. Uses 8 to 12 free requests and its own temporary database |

## Asking an AI model

Only `prism/gateway/` may do it, through `prism/gateway/service.py`. A test checks this. Prompts are files in
`prism/gateway/prompts/`; a change is a new version, never an edit.

```python
gateway = get_gateway()
decision = gateway.decide(prompt, entries, {"flag": YesNo("...")}, names=[student_name])
draft = gateway.extract(prompt, {"jd": text}, Draft, names=[]).value
```

Inside `async def` code use `await gateway.adecide(...)` and `await gateway.aextract(...)`. On `QuotaReached` or
`ModelBusy`, put the job back and run it again at `error.retry_at`. A `Refused` request was never sent and won't
work a second time.

`uv run pytest -m "not integration"` skips the tests that start MongoDB in Docker.

Health check: http://localhost:8000/internal/health

## Background jobs

The web app saves a job and calls `POST /internal/jobs/run`, which works for up to 240 seconds. `worker` runs the same code with no time limit.

**To add a job type:**

1. Write a function that does one step of at most 60 seconds. It gets the job and returns `Step.next(stage, progress)` or `Step.finish()`.
   It must read its position from `job.progress`, and write results with `save_result` from `prism/jobs/results.py`, because a step can run twice.
2. Add it to `HANDLERS` in `prism/jobs/handlers.py`, for example `"resume.read": read_resume_step`.
3. In the web app, call `enqueueJob({ key, type: "resume.read", payload })` from `lib/jobs/enqueue.ts`.

Raise `JobError(code, message)` to try again later, `JobError(..., can_retry=False)` to fail at once, and `PostponeJob(seconds, reason)` to wait for the quota.
`tests/jobs.py` has a small example, and `prism/jobs/read_resume.py` is a real one. If people can delete the record a job works on, save in a
transaction that updates that record first, as `prism/store/resumes.py` does.

### `jd.draft`: a JD's PDF becomes a draft checklist

`enqueueJob({ key: "jd.draft:<jobId>:<version>", type: "jd.draft", payload: { jobId, fileId, version, title } })`. `title` may be left out.
The file must be saved with kind `JD`. The stages and what the screen can show are listed at the top of `prism/jobs/jd_draft.py`.
A failed job leaves an empty draft to write in. Let the officer edit only when the job is `DONE` or `FAILED`.

## Python for a Node developer

| Node | Here |
|---|---|
| `package.json`, `package-lock.json` | `pyproject.toml`, `uv.lock` |
| `node_modules/` | `.venv/` |
| Express router | `APIRouter()` in `prism/api/`, added in `main.py` |
| Zod schema | Pydantic `BaseModel`. FastAPI checks input and output with it |
| `interface` with no checks | `@dataclass` or a type hint |
| `string \| null` | `str \| None` |
| Jest `test("...")` | a function named `test_...` in `tests/` |
| `expect(a).toBe(b)` | `assert a == b` |
| `index.ts` | `__init__.py`, which marks a folder as a package |

**Three things that surprise Node developers**

1. Type hints are not checked when the code runs. Only Pydantic models are.
2. A plain `def` route runs in a thread, so slow code is fine there. Slow code inside an `async def` route blocks every other request, as it would in Node.
3. A default like `items=[]` is shared between calls. Use `None`, or `Field(default_factory=list)` in a model.
