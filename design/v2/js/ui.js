"use strict";
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

// One stroke weight, one 24 px grid
const ICONS = {
  bell: "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7ZM10 20.500h4", pen: "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19 4 20ZM14 6.500l3.500 3.500", minus: "M5 12h14", shareup: "M12 15V3.500M8 7l4-3.500L16 7M7 11H5v9h14v-9h-2", addbox: "M5 4h14v16H5zM12 8.500v7M8.500 12h7",
  today: "M4 6h16M4 12h10M4 18h7M17 15l2 2 3-4", company: "M4 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14 9h5a1 1 0 0 1 1 1v10M2 20h20M7.5 8h3M7.5 12h3M7.5 16h3", people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-5.5 6.500-5.500s6.100 1.900 6.500 5.500M16 4.300a3.500 3.500 0 0 1 0 6.400M18.500 14.800c1.800.9 2.800 2.700 3 5.200", insight: "M4 20V11M10 20V4M16 20v-7M22 20H2", quality: "M12 3l7.500 3v5.500c0 4.600-3 8-7.500 9.500-4.500-1.500-7.500-4.900-7.500-9.500V6L12 3ZM8.800 12l2.300 2.300 4.200-4.500", settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM20 20l-4.800-4.800", plus: "M12 5v14M5 12h14", check: "M5 12.500l4.500 4.500L19 7.500", x: "M6 6l12 12M18 6L6 18", right: "M9 5l7 7-7 7", left: "M15 5l-7 7 7 7", down: "M6 9l6 6 6-6", file: "M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7l-4-4ZM14 3v4h4M9 12h6M9 16h4", up: "M12 16V4M7.500 8.500L12 4l4.500 4.500M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3", spark: "M12 3c.6 5 3.500 8 9 9-5.500 1-8.400 4-9 9-.6-5-3.500-8-9-9 5.500-1 8.400-4 9-9Z", grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01", list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01", board: "M4 4h4.500v16H4zM10 4h4.500v10H10zM16 4h4v13h-4z", compare: "M12 3v18M8 7H4v10h4M16 7h4v10h-4", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.500 2", send: "M12 19V5M5.500 11.500L12 5l6.500 6.500", mail: "M4 6h16v12H4zM4 7l8 6 8-6", sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400", alert: "M12 8.500v4.500M12 16.500h.01M10.600 4.300L2.900 17.800A1.600 1.600 0 0 0 4.300 20.200h15.400a1.600 1.600 0 0 0 1.400-2.400L13.400 4.300a1.600 1.600 0 0 0-2.800 0Z", undo: "M4 9h10a5.500 5.500 0 0 1 0 11H8M4 9l4.500-4.500M4 9l4.500 4.500", user: "M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.500 20.500c.6-4 3.500-6 7.500-6s6.900 2 7.500 6", more: "M5 12h.01M12 12h.01M19 12h.01", phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM11 18h2", map: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
};
const I = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"${n === "grip" || n === "more" ? ' stroke-width="2.6"' : ""}/></svg>`;
// The mark: three bars, the strongest first, that together make a prism. The same as app/icon.svg
const LOGO = `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><g transform="translate(32 32) scale(1.1863) translate(-31.76 -30.8)" stroke-width="11" stroke-linecap="round"><path d="M14.5 46.5l18.13-31.4" stroke="var(--g1)"/><path d="M30.9 46.5l9.93-17.2" stroke="var(--g2)"/><path d="M47.29 46.5l1.73-3" stroke="var(--g3)"/></g></svg>`;

const av = (s, l = "") => `<span class="av ${l}" style="--h:${s.hue}">${s.name.split(" ").map((w) => w[0]).join("")}</span>`;
const mark = (c, l = "") => `<span class="co ${l}" style="--b:${c.c}">${c.name[0]}</span>`;
const grp = (g) => g < 0 ? `<span class="g" style="--c:var(--g6)">No resume</span>` : `<span class="g" style="--c:var(${G[g][1]})">${G[g][0]}</span>`;
const LEVEL = ["Not shown", "Only listed", "Used", "Used, with a result"];
const proofs = (s) => `<span class="proof" data-tip="${esc(REQS.map((r, k) => `${r.name}: ${LEVEL[s.m[k]].toLowerCase()}`).slice(0, 4).join(". "))}" role="img" aria-label="${s.m.filter((v) => v > 1).length} of 7 requirements shown in work">${s.m.map((v, k) => (k === 2 || k === 4 ? '<i class="gap"></i>' : "") + `<i class="${["", "l", "u", "r"][v]}"></i>`).join("")}</span>`;
const btn = (label, act, cls = "", icon = "") => `<button class="btn ${cls}" data-act="${act}">${icon && icon !== "down" ? I(icon) : ""}${label}${icon === "down" ? I(icon) : ""}</button>`;
const ibtn = (icon, act, tip, cls = "quiet") => `<button class="btn icon ${cls}" data-act="${act}" data-tip="${tip}" aria-label="${tip}">${I(icon)}</button>`;
const swap = (a, b) => `<span class="swap"><span>${a}</span><span>${b}</span></span>`;
const crumb = (...p) => `<nav class="crumb" aria-label="Breadcrumb">${p.map((x, i) => (i ? I("right") : "") + (Array.isArray(x) ? `<a href="#${x[1]}">${x[0]}</a>` : `<span class="cut">${x}</span>`)).join("")}</nav>`;
const bar = (c, end = "") => `<header class="bar">${c}<div class="end">${end}</div></header>`;
const table = (heads, rows, cls = "") => `<div class="tw"><table class="t ${cls}"><thead><tr>${heads.map((h) => { const r = h[0] === ">"; return `<th class="${r ? "r" : ""}" scope="col">${r ? h.slice(1) : h}</th>`; }).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
const tr = (cells, href) => `<tr ${href ? `class="go" data-href="${href}" tabindex="0"` : ""}>${cells.map((c) => { const r = typeof c === "number" || (typeof c === "string" && c[0] === ">"); return `<td class="${r ? "r n" : ""}">${r && typeof c === "string" ? c.slice(1) : c}</td>`; }).join("")}</tr>`;
const empty = (icon, title, text, action = "") => `<div class="empty">${I(icon)}<h2>${title}</h2><p>${text}</p>${action}</div>`;
const field = (label, input, hint = "") => `<label class="field"><span>${label}</span>${input}${hint ? `<span class="sm dim">${hint}</span>` : ""}</label>`;
const sw = (on, act, label) => `<button class="sw" role="switch" aria-checked="${on}" data-act="${act}" aria-label="${label}"><i></i></button>`;

// The pill behind a selected tab starts from where it was, also after the row was drawn again
const pillAt = {};
function movePills(root = document) {
  $$("[data-pill]", root).forEach((row) => {
    const cur = $('[aria-current],[aria-selected="true"]', row); let p = $(".pill", row);
    if (!cur) { p?.remove(); return; }
    if (!p) { p = document.createElement("span"); p.className = "pill"; row.prepend(p); }
    const set = (b) => { p.style.transform = `translate(${b.x}px, ${b.y}px)`; p.style.width = b.w + "px"; p.style.height = b.h + "px"; };
    const to = { x: cur.offsetLeft, y: cur.offsetTop, w: cur.offsetWidth, h: cur.offsetHeight }, key = row.dataset.pill, from = pillAt[key];
    if (from && !keyNav && row.dataset.seen !== "1") { p.style.transition = "none"; set(from); p.offsetWidth; p.style.transition = ""; } else if (!from || keyNav) { p.style.transition = "none"; set(to); p.offsetWidth; p.style.transition = ""; }
    row.dataset.seen = "1"; set(to); pillAt[key] = to;
  });
}
let keyNav = false; // moves made with the keyboard never animate

function roll(el, value) {
  const text = String(value); if (el.dataset.v === text) return; el.dataset.v = text; el.setAttribute("aria-label", text);
  if (el.children.length !== text.length) el.innerHTML = [...text].map(() => `<b aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<i>${d}</i>`).join("")}</b>`).join("");
  el.offsetWidth; [...text].forEach((d, i) => { el.children[i].style.transform = `translateY(${-d}em)`; });
}
const num = (id, v) => `<span class="roll" role="img" id="${id}" data-roll="${v}"></span>`;

function toast(text, undo) {
  let box = $(".toasts"); if (!box) { box = document.createElement("div"); box.className = "toasts"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
  const t = document.createElement("div"); t.className = "toast"; t.innerHTML = `${I("check")}<span>${text}</span>${undo ? '<button class="btn s quiet">Undo</button>' : '<span style="width:4px"></span>'}`;
  while (box.children.length > 2) box.firstChild.remove(); box.append(t); t.offsetWidth; t.classList.add("in");
  const go = () => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }; const timer = setTimeout(go, 4200);
  if (undo) $("button", t).onclick = () => { clearTimeout(timer); undo(); go(); };
}

// Overlays. Each closes the way it came, and gives the focus back
let overlay = null;
function open(html, { cls, veil = true, still = false } = {}) {
  close(true); const back = document.activeElement, v = veil && document.createElement("div"), el = document.createElement("div");
  if (v) { v.className = "veil"; v.onclick = () => close(); document.body.append(v); }
  el.className = cls; el.setAttribute("role", "dialog"); el.innerHTML = html; document.body.append(el);
  if (still) { v && (v.style.transition = "none"); } el.offsetWidth; v && v.classList.add("in"); el.classList.add("in");
  overlay = { el, v, back }; ($("[autofocus]", el) || $("button,input,a", el))?.focus({ preventScroll: true }); return el;
}
function close(now) { if (!overlay) return; const { el, v, back } = overlay; overlay = null; el.classList.remove("in"); v && v.classList.remove("in"); const end = () => { el.remove(); v && v.remove(); }; now || el.classList.contains("cmdk") ? end() : setTimeout(end, el.classList.contains("side") ? 420 : 180); back?.focus?.({ preventScroll: true }); }
function menu(anchor, items) {
  const el = open(items.map((x) => x === "-" ? '<div style="height:1px;margin:5px 0;background:var(--line)"></div>' : `<button class="item" data-act="${x[1]}">${x[2] ? I(x[2]) : ""}<span class="grow">${x[0]}</span>${x[3] ? `<kbd>${x[3]}</kbd>` : ""}</button>`).join(""), { cls: "pop", veil: false });
  const a = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, up = a.bottom + h + 12 > innerHeight, x = Math.max(8, Math.min(a.left, innerWidth - w - 8));
  Object.assign(el.style, { left: (a.left + w > innerWidth - 8 ? Math.max(8, a.right - w) : x) + "px", top: (up ? a.top - h - 6 : a.bottom + 6) + "px", transformOrigin: `${a.left + w > innerWidth - 8 ? "right" : "left"} ${up ? "bottom" : "top"}` });
}

// Tooltips: a short wait for the first one, none for the next
let tipEl, tipTimer, tipWarm = 0;
document.addEventListener("pointerover", (e) => {
  const t = e.target.closest?.("[data-tip]"); clearTimeout(tipTimer); if (!t || e.pointerType === "touch") return hideTip();
  tipTimer = setTimeout(() => { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.bottom + 7); }, Date.now() - tipWarm < 400 ? 0 : 420);
});
function showTip(text, x, y) { if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "tip"; document.body.append(tipEl); } tipEl.textContent = text; const w = tipEl.offsetWidth; tipEl.style.left = Math.max(6, Math.min(x - w / 2, innerWidth - w - 6)) + "px"; tipEl.style.top = (y + 34 > innerHeight ? y - 52 : y) + "px"; tipEl.classList.add("in"); tipWarm = Date.now(); }
function hideTip() { if (tipEl?.classList.contains("in")) { tipEl.classList.remove("in"); tipWarm = Date.now(); } }
document.addEventListener("pointerdown", hideTip);

/* Handlers that belong to one file of screens. app.js adds them to its own */
const MORE = {};
