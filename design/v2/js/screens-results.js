"use strict";
/* The heart of the placement team's side: run the matching, tune it, read why, then publish. */
S.tune = { ...DEFAULTS }; S.saved = { ...DEFAULTS }; S.tuneOn = innerWidth > 1100; S.line = 0; S.names = true;
const isTuned = () => Object.keys(DEFAULTS).some((k) => S.tune[k] !== S.saved[k]);

/* 1. Running. It shows what is being checked, and can be skipped */
const RUN_SAYS = [["Asha Rao", "llm"], ["Meera Joshi", "api"], ["Rohan Das", "sql"], ["Nila Varma", "docker"], ["Sara Khan", "k8s"], ["Tara Bose", "react"], ["Kabir Sethi", "oss"]];
SCREENS.run = { name: "Matching, while it runs", tab: "results", html: () => jobBar("") + jobTabs("results") + `<span class="sm dim hide-s">Acme, checklist version 2</span>${btn("Skip", "skiprun", "quiet")}</div></div>
  <div class="runner"><div class="runhead"><h1 id="runh">Finding who can apply</h1><p class="lead" id="runp">500 students, one rule at a time</p></div>
  <div class="runstage"><div id="run-dots" class="field-dots"></div><span class="beam" aria-hidden="true"></span></div>
  <ol class="runreqs">${REQS.map((r) => `<li data-r="${r.id}"><span class="tickbox">${I("check")}</span>${r.name}</li>`).join("")}</ol>
  <p class="runsay" id="runsay" aria-live="polite"></p></div>`,
  after(r) {
    placeAll(S.saved); S.tune = { ...S.saved };
    const box = $(".runner", r), alive = () => box.isConnected, slow = calm() ? 0.35 : 1;
    const everyone = [{ ids: STUDENTS.map((s) => s.id), color: "--g4", min: 60 }];
    const canApply = [{ ids: ids((s) => s.g >= 0 && s.g < 5), color: "--g3", min: 120 }, { ids: ids((s) => s.g === 5 || s.g < 0), color: "--g6", min: 120 }];
    const c = document.createElement("canvas"); $("#run-dots", r).append(c); const d = new Dots(c, { tip: nameTip }); d.h = 210; d.max = 17; d.set(everyone, { jump: true });
    const at = (ms, fn) => setTimeout(() => alive() && fn(), ms * slow);
    at(500, () => { d.set(canApply); $("#runp").textContent = "71 can apply. 429 are shut out by a rule, or have no resume"; });
    at(1300, () => { box.classList.add("reading"); d.focus(0); $(".beam", box).style.setProperty("--to", d.at[1] - 40 + "px"); $("#runh").textContent = "Checking 71 students against 7 requirements"; $("#runp").textContent = "Prism read every resume when it was uploaded, so this only compares"; });
    REQS.forEach((q, i) => at(1400 + i * 360, () => {
      $(`[data-r="${q.id}"]`, box).classList.add("on"); const [name, id] = RUN_SAYS[i], quote = QUOTES[id][0][0];
      $("#runsay").innerHTML = `<span class="say"><b>${name}</b> "${quote}"</span>`;
    }));
    at(4050, () => { box.classList.remove("reading"); box.classList.add("sorted"); d.focus(null); $("#runh").textContent = "Putting them in order"; const old = new Map(d.d.map((p) => [p.id, p])); field500($("#run-dots"), byGroup(), { h: 170, max: 15, from: (_, p) => old.get(p.id) || p }); });
    at(5300, finishRun);
  } };
function finishRun() { S.arrive = true; S.group = S.sel = null; S.published = false; S.ran = true; go("job/results"); }

/* 2. Tuning. Plain names for the numbers in models/settings.py */
const pct = (v) => Math.round(v * 100) + "%";
const TUNERS = [
  ["good", "Good starts at", 30, 74, 1, (v) => v, "Lower it, and more students come in"],
  ["strong", "Strong starts at", 60, 95, 1, (v) => v, "Only the order at the top changes"],
  ["misses", "Core items a Good student may miss", 0, 2, 1, (v) => v, "0 means both core items must be shown"],
  ["listed", "A skill that is only listed counts", 0, 0.7, 0.05, pct, "Raise it for students who write short resumes"],
  ["nice", "Good-to-have items count", 0, 0.4, 0.05, pct, "The rest of the score comes from the must-haves"],
];
const tuneHtml = () => `<aside class="tune" aria-label="Tune the ranking"><header><h2>Tune the ranking</h2>${ibtn("x", "tune", "Close")}</header><div class="scroll grow tunein">
  <div class="seg tabs wide" data-pill="preset" role="tablist">${PRESETS.map(([n, p]) => `<button role="tab" data-act="preset:${n}" aria-selected="${Object.keys(p).every((k) => p[k] === S.tune[k])}">${n}</button>`).join("")}</div>
  <div id="thist"></div><div id="tlive"></div>
  ${TUNERS.map(([k, l, a, b, st, f, hint]) => `<label class="knob"><span class="row between"><span>${l}</span><output class="n" id="o-${k}">${f(S.tune[k])}</output></span><input type="range" class="slider" data-tune="${k}" min="${a}" max="${b}" step="${st}" value="${S.tune[k]}" style="--p:${((S.tune[k] - a) / (b - a)) * 100}%"><small>${hint}</small></label>`).join("")}
  </div><footer>${btn("Reset", "preset:Balanced", "quiet")}<button class="btn main grow" data-act="savetune">Use for this job</button></footer></aside>`;

function scoreHist() {
  const w = 244, h = 84, base = 66, X = (v) => (v / 100) * w, bins = Array.from({ length: 20 }, () => []); RANKED.forEach((s) => bins[Math.min(19, Math.floor(s.score / 5))].push(s)); const top = Math.max(...bins.map((b) => b.length), 1);
  const col = bins.map((b, i) => { let y = base; return [...b].sort((p, q) => p.g - q.g).map((s) => { const hh = 58 / top; y -= hh; return `<rect x="${X(i * 5) + 1}" y="${y + 1}" width="${w / 20 - 2}" height="${Math.max(1, hh - 1)}" rx="1.5" style="fill:var(${G[s.g][1]})"/>`; }).join(""); }).join("");
  const mark = (v, l, end) => `<line x1="${X(v)}" x2="${X(v)}" y1="2" y2="${base}" class="cutline"/><text x="${X(v) + (end ? 4 : -4)}" y="80" text-anchor="${end ? "start" : "end"}">${l} ${v}</text>`;
  return svg(w, h, `Scores of ${RANKED.length} students. Good starts at ${S.tune.good}, Strong at ${S.tune.strong}.`, `<line class="grid-l" x1="0" x2="${w}" y1="${base}" y2="${base}"/>${col}${mark(S.tune.good, "Good")}${mark(S.tune.strong, "Strong", 1)}`);
}
function drawTune() {
  if (!$(".tune")) return;
  const before = RANKED.filter((s) => isFound(groupOf(s, S.saved))), now = RANKED.filter((s) => isFound(s.g)), come = now.filter((s) => !before.includes(s)).length, leave = before.filter((s) => !now.includes(s)).length, found = foundAgain();
  $("#thist").innerHTML = scoreHist();
  $("#tlive").innerHTML = `<div class="tcount"><b>${now.length}</b><span>Good or Strong<br><span class="${come || leave ? "delta" : "dim"}">${come || leave ? [come && `${come} come in`, leave && `${leave} leave`].filter(Boolean).join(", ") : "no change yet"}</span></span></div>
    <div class="past" data-tip="Hired by a company, or added by you, although Prism had put them below Good"><span class="row between"><span>Good students missed before</span><b class="n">${found} of ${MISSED.length} found</b></span><span class="track"><i style="--v:${found / MISSED.length};--c:var(--ok)"></i></span></div>`;
  TUNERS.forEach(([k, , a, b, , f]) => { $("#o-" + k).textContent = f(S.tune[k]); const i = $(`[data-tune="${k}"]`); i.value = S.tune[k]; i.style.setProperty("--p", ((S.tune[k] - a) / (b - a)) * 100 + "%"); });
  $$('[data-act^="preset"][role]').forEach((b) => b.setAttribute("aria-selected", Object.entries(PRESETS.find((p) => p[0] === b.textContent)[1]).every(([k, v]) => S.tune[k] === v))); movePills($(".tune"));
  $('[data-act="savetune"]').disabled = !isTuned();
}
/* Everyone is placed again while the slider moves, and each row travels to its new place */
function retune(next) {
  S.tune = { ...next, good: Math.min(next.good, next.strong - 1) }; placeAll(S.tune); drawTune();
  const list = $("#list"); if (!list) return; const from = new Map($$(".stu", list).map((r) => [r.dataset.id, r.getBoundingClientRect().top])); fillList();
  if (!calm()) $$(".stu", list).slice(0, 30).forEach((r) => { const was = from.get(r.dataset.id), d = was === undefined ? 14 : was - r.getBoundingClientRect().top; if (Math.abs(d) > 1) r.animate([{ transform: `translateY(${Math.max(-400, Math.min(400, d))}px)`, opacity: was === undefined ? 0 : 1 }, { transform: "none", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.23,1,.32,1)" }); });
  const g = dotGroups(); S.dots.onLayout(S.dots.set(g)); $$("#gdots .gbtn b").forEach((b, i) => (b.textContent = g[i].ids.length));
}

/* 3. The list */
const addBtn = (s) => `<button class="btn icon s quiet add ${S.short.has(s.id) ? "on done" : ""}" data-act="add:${s.id}" aria-pressed="${S.short.has(s.id)}" aria-label="Shortlist ${s.name}" data-tip="${S.short.has(s.id) ? "On the shortlist" : "Add to shortlist"}">${swap(I("plus"), I("check"))}</button>`;
const moved = (s) => { if (s.score === undefined || !isTuned()) return ""; const was = isFound(groupOf(s, S.saved)), is = isFound(s.g); return was === is ? "" : is ? '<span class="chip ok">Comes in</span>' : '<span class="chip warn">Leaves</span>'; };
const row = (s, k) => `<div class="stu ${S.sel === s.id ? "sel" : ""}" style="--i:${Math.min(k, 16)}" data-act="stu:${s.id}" data-id="${s.id}" tabindex="-1"><span class="rk dim n r">${k + 1}</span>${av(s)}<span class="nm cut"><b>${s.name}</b><small>${s.branch}, ${s.noCgpa ? "CGPA unknown" : s.cgpa.toFixed(1)}</small></span><span class="role sm dim">${s.branch} ${s.noCgpa ? "?" : s.cgpa.toFixed(1)}</span>${proofs(s)}<span class="q cut sm">${moved(s) || (s.why ? `<span class="chip warn">${s.why}</span>` : "")} ${s.q[0] ? `"${s.q[0][0]}"` : '<span class="dim">Nothing found for the first core item</span>'}</span>${addBtn(s)}</div>`;
const shown = () => STUDENTS.filter((s) => (S.group === null ? s.g >= 0 && s.g < 5 : s.g === S.group) && !(s.g === 4 && S.settled.has(s.id))).sort(byRank);
const listHtml = () => {
  const all = shown(), cut = all.slice(0, S.limit); let last = -9;
  return cut.map((s, k) => {
    const open = S.short.size, rest = all.filter((x) => x.g === 0 && !S.short.has(x.id)).length;
    const act = s.g === 4 ? `<a class="btn s" href="#job/look">Settle them one by one</a>` : s.g === 0 && rest && S.sel === null ? btn(open ? `Shortlist the other ${rest}` : `Shortlist all ${rest}`, "addstrong", "s quiet", "plus") : "";
    const h = s.g !== last ? `<div class="ghead">${grp(s.g)}<span class="count">${all.filter((x) => x.g === s.g).length}</span><span class="grow"></span>${act}</div>` : ""; last = s.g; return h + row(s, k);
  }).join("") + (all.length > cut.length ? `<div style="padding:14px 20px">${btn(`Show ${Math.min(40, all.length - cut.length)} more`, "more", "")}</div>` : "");
};
const boardHtml = () => `<div class="board">${[0, 1, 2, 3, 4].map((g) => { const a = STUDENTS.filter((s) => s.g === g).sort(byRank); return `<section class="colm"><header>${grp(g)}<span class="count">${a.length}</span></header>${a.slice(0, 7).map((s) => `<article class="tick" data-act="stu:${s.id}"><div class="row">${av(s)}<b class="grow cut">${s.name}</b>${addBtn(s)}</div>${s.q[0] ? `<p class="sm mut">"${s.q[0][0]}"</p>` : ""}<div class="row between">${proofs(s)}<span class="sm dim">${s.branch} ${s.noCgpa ? "?" : s.cgpa.toFixed(1)}</span></div></article>`).join("")}${a.length > 7 ? `<button class="btn quiet s" data-act="group:${g}">${a.length - 7} more</button>` : ""}</section>`; }).join("")}</div>`;
const fillList = () => { const l = $("#list"); if (l) l.innerHTML = S.view === "board" && S.sel === null ? boardHtml() : listHtml(); };
const dotGroups = () => (innerWidth < 760 ? byGroup().slice(0, 5) : byGroup());

/* 4. One student: why they are here on the left, the resume itself on the right */
const paper = (s, k) => {
  const lines = s.q.flatMap((q, i) => (q && q[1] !== "Skills list" ? [[q, i]] : [])), listed = s.q.flatMap((q, i) => (q && q[1] === "Skills list" ? [i] : [])), ln = (ks, t) => `<mark data-k="${ks.join(" ")}" class="${ks.includes(k) ? "on" : ""}">${t}</mark>`;
  return `<div class="paper"><h4>${s.name}</h4><p>${s.branch}, graduating 2028. Hyderabad</p><h5>Education</h5><p>B.Tech, ${s.branch}. CGPA ${s.noCgpa ? "not given" : s.cgpa.toFixed(1)}</p><h5>Projects and experience</h5>${lines.map(([q, i]) => `<p class="entry"><b>${q[1]}</b><br>${ln([i], q[0])}.</p>`).join("") || "<p>Coursework only.</p>"}<h5>Skills</h5><p>${listed.length ? ln(listed, "Python, " + listed.map((i) => (REQS[i].any ? "Django" : REQS[i].name)).join(", ")) : "Python, SQL"}, Git, Linux, C++</p><h5>Activities</h5><p>Coding club member. Volunteer at the annual tech fest.</p></div>`;
};
const scale = (s) => s.score === undefined ? "" : `<div class="scale" role="img" aria-label="Score ${Math.round(s.score)} of 100. Good starts at ${S.tune.good}, Strong at ${S.tune.strong}"><span class="bandz" style="left:${S.tune.good}%;width:${S.tune.strong - S.tune.good}%;--c:var(--g3)"></span><span class="bandz" style="left:${S.tune.strong}%;right:0;--c:var(--g2)"></span><i style="left:${s.score}%"></i><small style="left:${S.tune.good}%">Good</small><small style="left:${S.tune.strong}%">Strong</small></div>`;
const detail = (s, still) => {
  const w = reasons(s, S.tune), a = shown();
  return `<aside class="insp ${still ? "still" : ""}" aria-label="${s.name}"><div class="bar"><div class="row">${ibtn("left", "step:-1", "Previous, K")}${ibtn("right", "step:1", "Next, J")}<span class="sm dim n">${a.indexOf(s) + 1} of ${a.length}</span></div><div class="seg tabs onlys" data-pill="pane" role="tablist"><button role="tab" aria-selected="${S.pane !== "resume"}" data-act="pane:why">Why</button><button role="tab" aria-selected="${S.pane === "resume"}" data-act="pane:resume">Resume</button></div><div class="end"><button class="btn main ${S.short.has(s.id) ? "on" : ""}" data-act="add:${s.id}">${swap("Add to shortlist", I("check") + "On the shortlist")}</button>${ibtn("x", "unsel", "Close, Esc")}</div></div>
  <div class="both ${S.pane === "resume" ? "res" : ""}"><div class="scroll why"><div class="row top" style="gap:13px">${av(s, "l")}<div class="grow"><h1>${s.name}</h1><p class="mut">${s.branch}, CGPA ${s.noCgpa ? "unknown" : s.cgpa.toFixed(1)}</p></div>${grp(s.g)}</div>
  <p class="verdict">${w.place ? `<b>${nth(w.place)} of ${RANKED.length}.</b> ` : ""}${w.line}${w.cost ? ` ${w.cost.r.name} is ${s.m[w.cost.k] ? "only listed" : "not shown"}, which costs ${Math.round(w.cost.points)} points.` : w.place ? " Nothing important is missing." : ""}</p>${scale(s)}
  ${REQS.map((r, k) => `<button class="req ${S.line === k ? "on" : ""}" data-act="line:${k}" ${s.q[k] ? "" : "disabled"}><span class="proof"><i class="${["", "l", "u", "r"][s.m[k]]}"></i></span><span class="grow"><span class="row"><b>${r.name}</b>${r.kind !== "Must" ? `<span class="sm dim">${r.kind === "Core" ? "core" : "good to have"}</span>` : ""}<span class="grow"></span><span class="sm mut">${LEVEL[s.m[k]]}</span></span>${s.q[k] ? `<span class="rq-q">"${s.q[k][0]}"</span>` : ""}</span></button>`).join("")}
  <div class="note" style="margin-top:14px">${I(s.sure === "High" ? "check" : "alert")}<span>${s.sure === "High" ? "High confidence. Every core item has a line behind it." : s.m[3] === 1 ? 'Medium confidence, because Docker is only listed. Ask: "Where have you used Docker?"' : "Medium confidence, because some items are unclear."}</span></div></div>
  <div class="scroll respane"><div class="sm dim resname">${s.role.toLowerCase()}_resume.pdf, page 1 of 1</div>${paper(s, S.line)}</div></div></aside>`;
};
function showLine(k) { S.line = k; $$(".req").forEach((r, i) => r.classList.toggle("on", i === k)); $$(".respane mark").forEach((m) => { const on = m.dataset.k.split(" ").includes(String(k)); m.classList.toggle("on", on); if (on) m.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" }); }); }
/* Only the parts that change are drawn again */
function pickStu(id, still) {
  if (find(path)[0] !== SCREENS.results) { S.sel = id; return go("job/results"); }
  const was = S.sel, list = $("#list"), top = list.scrollTop; S.sel = id; S.still = still || was !== null; if (was !== id) S.line = id === null ? 0 : Math.max(0, STUDENTS[id].q.findIndex(Boolean));
  $(".insp")?.remove(); $("#work").classList.toggle("open", id !== null); S.limit = Math.max(S.limit, id !== null && shown().findIndex((s) => s.id === id) >= S.limit ? 80 : 0); fillList(); list.scrollTop = top;
  if (id !== null) { $("#work").insertAdjacentHTML("beforeend", detail(STUDENTS[id], S.still)); movePills($(".insp")); const r = $(`.stu[data-id="${id}"]`, list); if (r) { const a = r.offsetTop, h = list.clientHeight; if (a < list.scrollTop + 44) list.scrollTop = a - 48; else if (a + 50 > list.scrollTop + h) list.scrollTop = a - h + 70; } }
  S.dots?.mark(S.group);
}

SCREENS.results = { name: "Results", tab: "results", html: () => jobBar(`<span class="sm dim hide-s">Matched ${S.ran ? "just now" : "2 minutes ago"}</span>`) + jobTabs("results") + `<button class="btn ${S.tuneOn ? "held" : ""}" data-act="tune" aria-pressed="${S.tuneOn}">${I("settings")}Tune</button><div class="seg tabs hide-s" data-pill="view" role="tablist"><button role="tab" aria-selected="${S.view === "list"}" data-act="view:list">${I("list")}List</button><button role="tab" aria-selected="${S.view === "board"}" data-act="view:board">${I("board")}Board</button></div>${btn("Match again", "match", "", "undo")}<button class="btn main" data-act="publish">${S.published ? I("check") + "Published" : "Publish"}</button></div></div>
  <div class="work ${S.sel !== null ? "open" : ""} ${S.tuneOn ? "tuned" : ""} ${S.arrive ? "arrive" : ""}" id="work">${S.tuneOn ? tuneHtml() : ""}<div class="mainlist"><div class="groups"><div id="gdots" class="field-dots grow"></div></div><div class="scroll" id="list">${S.view === "board" && S.sel === null ? boardHtml() : listHtml()}</div></div>${S.sel !== null ? detail(STUDENTS[S.sel], S.still) : ""}</div><div id="float"></div>`,
  after(r) { S.dots = field500($("#gdots", r), dotGroups(), { h: innerWidth < 760 ? 56 : 78, act: "group", sel: S.group, onPick: (id) => { if (STUDENTS[id].g === 5) return go("student/" + id); S.group = STUDENTS[id].g; pickStu(id); } }); drawTune(); drawFloat(); if (S.arrive) { S.arrive = false; setTimeout(() => $("#work")?.classList.remove("arrive"), 1200); } } };
const drawFloat = () => { const f = $("#float"); if (!f) return; f.innerHTML = S.cmp.size ? `<div class="float">${S.cmp.size} to compare ${btn("Compare", "compare", "main s", "compare")}${ibtn("x", "nocmp", "Clear", "quiet s")}</div>` : ""; };

/* 5. Publishing: exactly what students will see, before they see it */
function publishDialog() {
  const p = [...S.short].map((i) => STUDENTS[i]).sort(byRank);
  if (!p.length) return toast("Shortlist at least one student first");
  open(`<h2>Publish Acme, AI Engineer Intern</h2><p class="mut">Students get no email. The result appears on their page.</p><div class="pubcols"><section><h3>${I("people")}Every student in the batch sees</h3><p>Acme, AI Engineer Intern, and ${S.names ? `the ${p.length} shortlisted:` : `that ${p.length} were shortlisted.`}</p>${S.names ? `<ul class="names">${p.slice(0, 6).map((s) => `<li>${av(s)}${s.name}<span class="dim">${s.branch}</span></li>`).join("")}${p.length > 6 ? `<li class="dim">and ${p.length - 6} more</li>` : ""}</ul>` : ""}<div class="row pubsw">${sw(S.names, "pubnames", "Show the names")}<span>Show the names</span></div></section><section><h3>${I("lock")}Only the student sees</h3><ul class="plain"><li>If they are on the list</li><li>Which requirements their resume shows</li><li>What to add, for the ones it doesn't</li></ul><p class="sm dim">Never shown to students: scores, positions, CGPA or your notes on anyone.</p></section></div><div class="row" style="justify-content:flex-end">${btn("Cancel", "close", "quiet")}<button class="btn main" data-act="dopublish" autofocus>Publish</button></div>`, { cls: "dialog" });
}
