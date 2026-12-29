"use strict";
/* Ask Prism: on every page of the placement team, always in the same corner. It reads, and changes nothing. */
const quoteOf = (id) => `<button class="quote" data-act="pdf:${id}:0"><b style="font-weight:550">${STUDENTS[id].name}</b><br>"${STUDENTS[id].q[0][0]}"<small>${STUDENTS[id].q[0][1]} ${I("right")}</small></button>`;
const link = (h, t) => `<a class="btn s" href="#${h}">${t}</a>`;
const ANSWERS = [
  { q: "Who built with RAG but doesn't list it?", on: "job", steps: ["Searching 71 resumes", "Checking who lists the skill", "Reading 3 projects"], a: () => `<p>Three students show it in a project without listing it.</p>${[4, 6, 7].map(quoteOf).join("")}` },
  { q: "Why is Asha above Dev?", on: "job", steps: ["Reading both results", "Comparing 7 requirements"], a: () => { const [a, b] = [STUDENTS[0], STUDENTS[1]]; return `<p>${a.name} is ${(a.score - b.score).toFixed(1)} points ahead. Both use the two core items in real work, so the order comes from the smaller items.</p>${quoteOf(0)}${quoteOf(1)}<div class="row">${link("job/compare", "Compare them")}</div>`; } },
  { q: "What if Docker becomes good to have?", on: "job", steps: ["Placing 62 students again"], a: () => `<p>8 more students would be Good. Nobody would leave. Nothing was changed.</p><div class="row">${link("job/checklist", "Open the checklist")}</div>` },
  { q: "Which branch needs the most help?", steps: ["Counting placements by branch"], a: () => `<p>${byBranch().sort((a, b) => a[6] / a[1] - b[6] / b[1]).map((b, i) => `${b[0]}, ${b[6]} of ${b[1]} placed${i ? "" : ". It needs the most help"}`).join(". ")}.</p><div class="row">${link("insights/season", "Open the dashboard")}</div>` },
  { q: "Who is close to a first shortlist?", steps: ["Finding students on no list", "Checking their best results"], a: () => `<p>23 students were a good match and ranked just below the ones you picked. They need a second look, not a better resume.</p><div class="row">${link("insights/left", "See the 23")}</div>` },
  { q: "How many students are placed?", steps: ["Counting placements"], a: () => `<p>${placedCount()} of 500, which is ${Math.round(placedCount() / 5)}%. Last season it was 131 by now.</p><div class="row">${link("students", "Open students")}</div>` },
];
function ask() {
  const old = $(".ask"); if (old) { const on = old.classList.toggle("in"); document.body.classList.toggle("asking", on); on && $("textarea", old).focus({ preventScroll: true }); return; }
  const job = path.startsWith("job"), list = [...ANSWERS].sort((a, b) => ((b.on === "job") - (a.on === "job")) * (job ? 1 : -1));
  app.insertAdjacentHTML("beforeend", `<aside class="ask" aria-label="Ask Prism"><div class="bar"><span class="askmark">${I("spark")}</span><b style="font-weight:600">Ask Prism</b><div class="end">${ibtn("x", "ask", "Close, Esc")}</div></div><div class="scroll grow" id="thread"><p class="mut">Ask about ${job ? "this job's students, or " : ""}any student, company or number. Every answer shows where it comes from, and nothing is changed.</p><div class="asks">${list.slice(0, 5).map((x) => `<button data-act="q">${x.q}</button>`).join("")}</div></div><form class="compose" data-form="ask"><textarea rows="1" aria-label="Question" placeholder="Ask anything about placements"></textarea><button class="btn main icon s" aria-label="Send">${I("send")}</button></form></aside>`);
  const p = $(".ask"); p.offsetWidth; p.classList.add("in"); document.body.classList.add("asking"); $("textarea", p).focus({ preventScroll: true });
}
function question(q) {
  const t = $("#thread"), hit = ANSWERS.find((x) => x.q === q), steps = hit ? hit.steps : []; $(".asks", t)?.remove();
  t.insertAdjacentHTML("beforeend", `<div class="msg">${esc(q)}</div><div class="think"></div>`); const box = $$(".think", t).pop(), down = () => { t.scrollTop = 1e5; };
  if (!hit) { box.innerHTML = `<p>This preview only knows the sample questions. In the app, Prism answers this from your data.</p>`; return down(); }
  steps.forEach((s, i) => setTimeout(() => { $$(".spin", box).forEach((x) => (x.outerHTML = I("check"))); box.insertAdjacentHTML("beforeend", `<div><span class="spin"></span>${s}</div>`); down(); }, i * 600));
  setTimeout(() => { const rest = ANSWERS.filter((x) => x !== hit).slice(0, 2); box.innerHTML = `<div class="answer">${hit.a()}<div class="asks small">${rest.map((x) => `<button data-act="q">${x.q}</button>`).join("")}</div></div>`; down(); }, steps.length * 600 + 150);
}
