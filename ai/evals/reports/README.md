Results of evaluation runs, committed good or bad. Made inside `ai/` with these commands. The first
run embeds everything and takes several minutes; after that each takes about a minute or less.

| Files | Command |
|---|---|
| `E1-S*.json`, `E2-S1.json` to `E2-S4.json` | `uv run python -m evals run --set E2 --system S1 S2 S3 S4 --save`, and the same for E1 |
| `vectors`, `X3`, `X4`, `X9`, `X10`, `order`, and `experiments.md` | `uv run python -m evals experiment` |
| `E2-S4-marks.json`: what code marks get wrong | `uv run python -m evals check-marks` |
| `E2-reader.json`, `E4-reader.json` | `uv run python -m evals check-reader --save` |

**Start with [experiments.md](experiments.md).**

E1 is TalentCLEF 2026 Task A, English, CC BY 4.0, 3.7 MB. It is downloaded once into `evals/.cache`, which is
not committed. E2 comes from `uv run python -m evals make-data`. S3 and the PDFs need Node 24. S3 also needs the
Git history, because it runs v0.1 from commit `638a06d`.
