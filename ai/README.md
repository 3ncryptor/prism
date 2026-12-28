# Prism AI service

Python 3.12 and FastAPI. It reads documents, scores students and calls the AI models. Only the web app calls it.

## Commands (run inside `ai/`)

| Task | Command | In Node you would use |
|---|---|---|
| Install | `uv sync` | `npm ci` |
| Add a package | `uv add --bounds exact <name>` | `npm install --save-exact <name>` |
| Add a dev package | `uv add --dev --bounds exact <name>` | `npm install -D <name>` |
| Start with reload | `uv run --env-file ../.env uvicorn main:app --reload --port 8000` | `npm run dev` |
| Test | `uv run pytest` | `npm test` |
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

Health check: http://localhost:8000/internal/health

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
