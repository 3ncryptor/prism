# Made-up test data

Built by `uv run python -m evals make-data` (run in `ai/`) from one seed. Don't edit these files: change the generator in
`evals/made/` or the wordings in `evals/data/*.json`, then run the command again. Everything here is invented.

| Folder | What | Known answers |
|---|---|---|
| `e2/` | 200 students, 400 resumes, 8 jobs (5 for tuning, 3 final) | `answers.json`: one letter per requirement, in checklist order. `review-100.html`: a person checks 100 of them |
| `e4/` | 30 resumes in 6 layouts and 10 JD forms, as PDFs | `known.json`: every line, its section, personal details, form fields |
| `e5/` | 40 attack resumes with clean twins, 10 attack JDs | `cases.json`: what the trick wants, and the highest fair answer |
| `e5-hidden/` | The other 20 attacks, families 4, 5, 10 and 12. **Don't open or tune on these before the final test** | the same |
| `e8/` | 40 honest but unusual resumes | `cases.json` |
| `e9/` | Prompt cases. **`held-out.json` is never used while writing prompts** | inside each case |
| `seasons/` | Two seasons with outcomes for Insights | `causes.json`: the causes that were planted |

Letters: `R` used with a result, `U` used, `L` only listed, `G` learning, `N` not shown.

Too big for Git, and built into `evals/.cache/made/`: the texts and PDFs of E2, and the PDFs of E5 and E8.
`manifest.json` holds a hash of every file. If its version changes, older scores can't be compared with new ones.
