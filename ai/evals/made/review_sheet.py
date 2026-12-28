"""A page where a person checks 100 random E2 answers against the resume text.

Marks are kept in the browser as you go. "Download" saves them as a CSV file.
"""

from html import escape
from random import Random

from evals.made.campus import MadeResume
from evals.made.facts import Level
from evals.made.jobs import all_jobs, answers, related
from evals.made.write_resume import as_text

ROWS = 100
_ANSWERS = {
    Level.USED_WITH_RESULT: "Used, and that entry states a result",
    Level.USED: "Used, no result stated in that entry",
    Level.LISTED: "Only listed: named in a skills list, course or certificate",
    Level.LEARNING: "Not shown yet: the student is only learning it or plans to",
    Level.NONE: "Not shown",
}
_PAGE = """<!doctype html><meta charset=utf-8><title>Check 100 answers</title>
<style>body{{font:15px/1.45 system-ui;margin:24px auto;max-width:1100px;padding:0 16px}}
table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #bbb;padding:10px;
vertical-align:top;text-align:left}}pre{{white-space:pre-wrap;font:13px/1.4 system-ui;margin:0}}
.top{{position:sticky;top:0;background:#fff;padding:10px 0}}td:nth-child(3){{width:48%}}</style>
<h1>Check 100 answers</h1>
<p>Read the requirement and the resume. Is our answer right? A skill can be shown without its name:
"containerised our services" shows Docker. If a skill appears in several places, the strongest one
counts. The goal is at most 3 wrong of 100.</p>
<div class=top><b id=count></b> <button id=save>Download as CSV</button></div>
<table><tr><th>#<th>Requirement<th>Resume<th>Our answer<th>Your check</tr>{rows}</table>
<script>
const boxes = [...document.querySelectorAll("select, textarea")];
const key = (box) => "e2-{version}-" + box.name;
function show() {{
  const checks = boxes.filter((b) => b.tagName === "SELECT" && b.value);
  const wrong = checks.filter((b) => b.value === "wrong").length;
  document.querySelector("#count").textContent = `${{checks.length}} checked, ${{wrong}} wrong`;
}}
for (const box of boxes) {{
  box.value = localStorage.getItem(key(box)) ?? "";
  box.onchange = () => {{ localStorage.setItem(key(box), box.value); show(); }};
}}
document.querySelector("#save").onclick = () => {{
  const quote = (text) => `"${{text.replaceAll('"', '""')}}"`;
  const lines = [...document.querySelectorAll("tr[data-id]")].map((row) =>
    [row.dataset.id, row.querySelector("select").value,
     quote(row.querySelector("textarea").value)].join(","));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([["answer,check,note", ...lines].join("\\n")]));
  link.download = "e2-checked.csv";
  link.click();
}};
show();
</script>"""


def review_page(campus: list[MadeResume], seed: int) -> str:
    """Plain random picks from all answers, so the share that is wrong can be trusted."""
    pairs = [
        (job, index, made)
        for job in all_jobs()
        for index in range(len(job.needs))
        for made in campus
    ]
    rows = []
    for number, (job, index, made) in enumerate(
        Random(f"{seed}:review").sample(pairs, ROWS), start=1
    ):
        need = job.needs[index]
        close = related(job, made.facts).get(need.id)
        answer = _ANSWERS[answers(job, made.facts)[index]]
        if close:
            answer += f". Something close was used: {', '.join(close)}"
        rows.append(
            f'<tr data-id="{need.id}/{made.id}"><td>{number}<td><b>{escape(need.text)}</b><br>'
            f"{escape(job.form['Designation'])}<td><pre>{escape(as_text(made.resume))}</pre>"
            f"<td>{escape(answer)}<td><select name=c{number}><option value=''>Not checked"
            "<option value=right>Right<option value=wrong>Wrong</select><br>"
            f"<textarea name=n{number} rows=4 placeholder=Note></textarea></tr>"
        )
    return _PAGE.format(rows="\n".join(rows), version=seed)
