"use strict";
/* One dot is one student. The same 500 dots move between screens' answers, so you see where people go.
   Each dot is a spring without bounce that starts from where it is, so a new rule can interrupt the last one. */
class Dots {
  constructor(canvas, { onPick, tip } = {}) {
    this.c = canvas; this.x = canvas.getContext("2d"); this.d = []; this.onPick = onPick; this.dim = null; this.hot = -1;
    const at = (e) => { const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; let best = -1, bd = 90; this.d.forEach((p, i) => { const q = (p.x - mx) ** 2 + (p.y - my) ** 2; if (q < bd && p.a > .1) { bd = q; best = i; } }); return best; };
    canvas.onpointermove = (e) => { const i = at(e); if (i === this.hot) return; this.hot = i; this.wake(); if (i < 0) return hideTip(); const r = canvas.getBoundingClientRect(); if (tip) showTip(tip(this.d[i].id), r.left + this.d[i].x, r.top + this.d[i].y + 12); };
    canvas.onpointerleave = () => { this.hot = -1; hideTip(); this.wake(); };
    canvas.onclick = (e) => { const i = at(e); if (i >= 0 && onPick) onPick(this.d[i].id); };
    this.ro = new ResizeObserver(() => { if (canvas.isConnected && canvas.offsetWidth !== this.w && this.last) { this.set(this.last, { jump: true }); this.onLayout?.(this.at); } }); this.ro.observe(canvas);
  }
  // groups: [{ ids, color, min }]. Returns the left edge of each group, for the labels above
  layout(groups) {
    const w = this.c.offsetWidth || 600; if (this.stack) return this.rowsLayout(groups, w); const n = groups.reduce((a, g) => a + g.ids.length, 0), gap = 18; let s = this.max || 13, rows, cols;
    for (; s > 4; s -= .5) { rows = Math.max(4, Math.floor((this.h || 112) / s)); cols = groups.map((g) => Math.ceil(g.ids.length / rows)); if (cols.reduce((a, k, i) => a + Math.max(k * s, groups[i].min ?? 62) + gap, -gap) <= w) break; }
    let x = 0; const to = [], at = [];
    const tone = getComputedStyle(this.c); groups.forEach((g, i) => { const c = tone.getPropertyValue(g.color).trim(); at.push(x); g.ids.forEach((id, k) => to.push({ id, x: x + Math.floor(k / rows) * s + s / 2, y: (k % rows) * s + s / 2, c, g: i, a: 1 })); x += Math.max(cols[i] * s, g.min ?? 62) + gap; });
    this.r = Math.min(s * .36, 4.6); this.w = w; this.rows = Math.min(rows, Math.max(...groups.map((g) => g.ids.length), 1)); return { to, at, n };
  }
  // On a phone each group is a row: its number on the left, its dots on the right
  rowsLayout(groups, w) {
    const s = 8.5, left = 112, cols = Math.floor((w - left) / s), to = [], at = [], tone = getComputedStyle(this.c); let y = 0;
    groups.forEach((g, i) => { const c = tone.getPropertyValue(g.color).trim(), rows = Math.ceil(g.ids.length / cols); at.push({ y }); g.ids.forEach((id, k) => to.push({ id, x: left + (k % cols) * s + s / 2, y: y + 6 + Math.floor(k / cols) * s + s / 2, c, g: i, a: 1 })); y += Math.max(56, rows * s + 16); });
    this.r = 3; this.w = w; this.h = y; return { to, at };
  }
  set(groups, { jump = false, from } = {}) {
    this.last = groups; const { to, at } = this.layout(groups), H = this.h || 112, dpr = Math.min(devicePixelRatio || 1, 2); this.at = at;
    if (this.c.width !== Math.round(this.w * dpr) || this.c.height !== Math.round(H * dpr)) { this.c.width = this.w * dpr; this.c.height = H * dpr; } this.c.style.height = H + "px";
    this.x.setTransform(dpr, 0, 0, dpr, 0, 0); const old = new Map(this.d.map((p) => [p.id, p]));
    this.d = to.map((t, i) => { const o = old.get(t.id), f = from && !o ? from(i, t) : o || t; return { ...t, tx: t.x, ty: t.y, x: jump || calm() ? t.x : f.x, y: jump || calm() ? t.y : f.y, vx: o?.vx || 0, vy: o?.vy || 0, c0: o?.c || t.c, mix: o && o.c !== t.c && !jump ? 0 : 1, wait: jump ? 0 : (t.x / this.w) * 140 }; });
    this.t = performance.now(); this.wake(); return at;
  }
  focus(g) { this.dim = g; this.wake(); }
  wake() { if (!this.run) { this.run = true; this.t = performance.now(); requestAnimationFrame((t) => this.tick(t)); } }
  tick(now) {
    if (!this.c.isConnected) { this.run = false; this.ro.disconnect(); return; }
    const dt = Math.min(.032, (now - this.t) / 1000); this.t = now; let busy = false; const k = 130, c = 2 * Math.sqrt(k), x = this.x; x.clearRect(0, 0, this.w, this.h || 112);
    for (let i = 0; i < this.d.length; i++) {
      const p = this.d[i]; if (p.wait > 0) { p.wait -= dt * 1000; busy = true; } else {
        for (let s = 0; s < 2; s++) { const h = dt / 2; p.vx += (k * (p.tx - p.x) - c * p.vx) * h; p.vy += (k * (p.ty - p.y) - c * p.vy) * h; p.x += p.vx * h; p.y += p.vy * h; }
        if (Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) + Math.abs(p.vx) * .05 > .15) busy = true; else { p.x = p.tx; p.y = p.ty; p.vx = p.vy = 0; } if (p.mix < 1) { p.mix = Math.min(1, p.mix + dt * 4); busy = true; } }
      const want = this.dim === null || this.dim === p.g ? 1 : .16; if (Math.abs(want - p.a) > .01) { p.a += (want - p.a) * Math.min(1, dt * 16); busy = true; } else p.a = want;
      x.globalAlpha = p.a; x.fillStyle = p.mix < .5 ? p.c0 : p.c; x.beginPath(); x.arc(p.x, p.y, i === this.hot ? this.r + 1.8 : this.r, 0, 7); x.fill();
    }
    x.globalAlpha = 1; if (busy) requestAnimationFrame((t) => this.tick(t)); else this.run = false;
  }
}
const ids = (f) => STUDENTS.filter(f).map((s) => s.id);
const byGroup = () => G.map((g, i) => ({ label: g[0], ids: ids((s) => s.g === i), color: g[1], min: i === 4 ? 84 : i === 3 ? 76 : 58 }));
const nameTip = (i) => { const s = STUDENTS[i]; return `${s.name}, ${s.branch}${s.g < 0 ? "" : ", CGPA " + (s.noCgpa ? "unknown" : s.cgpa.toFixed(1))}`; };
/* Labels above a field, placed where their dots are */
function field500(host, groups, { h = 112, act, sel = null, from, onPick, max, tip } = {}) {
  host.innerHTML = `<div class="gbtns">${groups.map((g, i) => `<button class="gbtn n" ${act ? `data-act="${act}:${i}"` : "tabindex=-1"} aria-pressed="${sel === i}"><b>${g.ids.length}</b><span>${g.label}</span></button>`).join("")}</div><canvas role="img" aria-label="${groups.map((g) => g.ids.length + " " + g.label).join(", ")}"></canvas>`;
  const d = new Dots($("canvas", host), { onPick, tip: tip || nameTip }); d.h = h; d.max = max; d.stack = innerWidth < 760 ? !host.closest(".groups") : host.offsetWidth < 600 && groups.length > 3 && !host.closest(".groups"); host.classList.toggle("stack", d.stack); const place = (at) => $$(".gbtn", host).forEach((b, i) => { if (at[i] === undefined) return; if (d.stack) b.style.top = at[i].y + "px"; else b.style.left = at[i] + "px"; }); d.onLayout = place; place(d.set(groups, { from, jump: !from }));
  const mark = (i) => { d.focus(i); $(".gbtns", host).classList.toggle("has", i !== null); $$(".gbtn", host).forEach((b, k) => b.setAttribute("aria-pressed", k === i)); }; d.mark = mark; mark(sel);
  $$(".gbtn", host).forEach((b, i) => { b.onpointerenter = () => d.focus(i); b.onpointerleave = () => d.focus(d.sel ?? sel); }); d.sel = sel; return d;
}
