// One dot is one student. A field is a canvas with a hover, a click, a drag to select, and arrow keys.
(function () {
  const BAR_BELOW = 480; // px. Narrower fields become a bar, as the plan asks
  const configs = new Map();
  let nextId = 0;

  // cfg: { items: [{ s: student, k: kind }], label, tip(item), pick(item), scale, always, bar }
  P.dots = (cfg) => { const id = 'd' + nextId++; configs.set(id, cfg); return `<div class="dots" data-dots="${id}"></div>`; };
  P.resetDots = () => configs.clear();
  P.setDots = (el, change) => { const cfg = configs.get(el.dataset.dots); Object.assign(cfg, change); draw(el, cfg); };

  function layout(width, n, cfg) {
    const tens = +P.css('--dot-tens'), hex = +P.css('--dot-hex');
    let pitch = +P.css('--dot-pitch') * (cfg.scale || 1);
    if (cfg.fit && width >= BAR_BELOW) pitch = Math.min(pitch, (width - 1) / (n + 0.5 + (tens ? 0.7 * Math.floor(n / 10) : 0)));
    let gap = tens ? pitch * 0.7 : 0;
    let per = Math.floor((width - (hex ? pitch / 2 : 0)) / pitch);
    if (tens) per = Math.max(10, Math.floor((width + gap) / (pitch * 10 + gap)) * 10);
    // Stretch a little so every line fills the width
    const units = per + (tens ? (per / 10 - 1) * 0.7 : 0) + (hex ? 0.5 : 0);
    if (n > per) { pitch = Math.min(pitch * 1.22, width / units); gap = tens ? pitch * 0.7 : 0; }
    if (cfg.fit && width >= BAR_BELOW) per = Math.max(per, n);
    const rowH = pitch * +P.css('--dot-rowgap');
    const at = (i) => {
      const row = Math.floor(i / per), col = i % per;
      return [col * pitch + pitch / 2 + (tens ? Math.floor(col / 10) * gap : 0) + (hex && row % 2 ? pitch / 2 : 0), row * rowH + pitch / 2 + 0.5];
    };
    return { pitch, per, rowH, at, height: Math.ceil(n / per) * rowH + (pitch - rowH) + 2 };
  }

  function mark(ctx, x, y, r, square, kind, ink, on) {
    const path = (rad) => { ctx.beginPath(); if (square) ctx.roundRect(x - rad, y - rad, rad * 2, rad * 2, 0.8); else ctx.arc(x, y, rad, 0, 7); };
    const solid = (c, rad = r) => { ctx.fillStyle = c; path(rad); ctx.fill(); };
    const ring = (c, w = 1.1) => { ctx.strokeStyle = c; ctx.lineWidth = w; path(r - w / 2); ctx.stroke(); };
    if (on === 'accent') return solid(ink.accent);
    if (kind === 'lost') return ring(ink.line2);
    if (kind === 'gone' || kind === 'ne') return solid(ink.faint, r * (kind === 'gone' ? 0.42 : 0.8));
    if (kind === 'look') { ring(ink.g2, 1.4); return solid(ink.g2, r * 0.32); }
    return solid(ink[kind] || ink.g1);
  }

  function bar(el, cfg) {
    const runs = [];
    cfg.items.forEach((it) => { const last = runs[runs.length - 1]; if (last && last.k === it.k) last.n++; else runs.push({ k: it.k, n: 1 }); });
    el.innerHTML = `<div class="segs" role="img" aria-label="${P.esc(cfg.label)}">${runs.map((r) => `<i class="k-${r.k}" style="flex:${r.n}"></i>`).join('')}</div>`;
    el.onclick = null;
  }

  function draw(el, cfg) {
    const width = el.clientWidth;
    if (!width) return;
    if (width < BAR_BELOW && !cfg.always) { bar(el, cfg); return; }
    let cv = el.querySelector('canvas');
    if (!cv) { el.innerHTML = '<canvas tabindex="0" role="application" aria-roledescription="dot chart"></canvas>'; cv = el.firstChild; bind(el, cv, cfg); }
    cv.setAttribute('aria-label', `${cfg.label}. Arrow keys move between students, Enter opens one, Shift with arrows selects.`);
    const l = layout(width, cfg.items.length, cfg), ratio = window.devicePixelRatio || 1;
    cv.width = width * ratio; cv.height = l.height * ratio; cv.style.height = l.height + 'px';
    const ctx = cv.getContext('2d'); ctx.scale(ratio, ratio);
    const ink = Object.fromEntries(['g1', 'g2', 'g3', 'g4', 'faint', 'line2', 'accent', 'ink'].map((k) => [k, P.css('--' + k)]));
    const r = l.pitch * +P.css('--dot-r'), square = P.css('--dot-shape') === '1';
    cfg.items.forEach((it, i) => {
      const [x, y] = l.at(i), hit = cfg.hi && cfg.hi(it), sel = cfg.sel && cfg.sel.has(i);
      ctx.globalAlpha = cfg.hi && !hit ? 0.35 : 1;
      mark(ctx, x, y, r, square, it.k, ink, sel || hit ? 'accent' : '');
      ctx.globalAlpha = 1;
      if (i === cfg.cur) { ctx.strokeStyle = ink.ink; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 7); ctx.stroke(); }
    });
    if (cfg.box) { const [a, b, c, d] = cfg.box; ctx.strokeStyle = ink.accent; ctx.lineWidth = 1; ctx.strokeRect(Math.min(a, c) + .5, Math.min(b, d) + .5, Math.abs(c - a), Math.abs(d - b)); }
    cfg.l = l;
  }

  function nearest(cfg, x, y) {
    let best = -1, dist = cfg.l.pitch * 1.1;
    const row = Math.round((y - cfg.l.pitch / 2) / cfg.l.rowH);
    for (let i = Math.max(0, (row - 1) * cfg.l.per); i < Math.min(cfg.items.length, (row + 2) * cfg.l.per); i++) {
      const [a, b] = cfg.l.at(i), d = Math.hypot(a - x, b - y);
      if (d < dist) { dist = d; best = i; }
    }
    return best;
  }

  function bind(el, cv, cfg) {
    const pos = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top, b]; };
    const live = (it) => it && it.k !== 'gone';
    const say = (i, x, y) => {
      const it = cfg.items[i], text = cfg.tip ? cfg.tip(it) : `${it.s.branch}, CGPA ${it.s.cgpaText}. ${P.furthest(it.s)}`;
      P.tip(x, y, it.s.name, text);
      return `${it.s.name}. ${text}`;
    };
    const open = (it) => { P.hideTip(); (cfg.pick || ((x) => P.nav('O10:' + x.s.i)))(it); };
    const select = (set) => { cfg.sel = set; draw(el, cfg); P.selection([...set].map((i) => cfg.items[i].s), () => { cfg.sel = null; draw(el, cfg); }); };
    let start = null;
    cv.onpointerdown = (e) => { if (e.pointerType !== 'touch') { start = pos(e); cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = (e) => {
      const [x, y, b] = pos(e);
      if (start && Math.hypot(x - start[0], y - start[1]) > 5) {
        cfg.box = [start[0], start[1], x, y];
        const [x0, x1] = [start[0], x].sort((p, q) => p - q), [y0, y1] = [start[1], y].sort((p, q) => p - q);
        cfg.sel = new Set(cfg.items.flatMap((it, i) => { const [a, c] = cfg.l.at(i); return live(it) && a >= x0 && a <= x1 && c >= y0 && c <= y1 ? [i] : []; }));
        P.tip(e.clientX, e.clientY, P.plural(cfg.sel.size, 'student'), 'Let go to choose what to do');
        return draw(el, cfg);
      }
      const i = nearest(cfg, x, y), ok = i >= 0 && live(cfg.items[i]);
      if (cfg.cur !== (ok ? i : undefined)) { cfg.cur = ok ? i : undefined; draw(el, cfg); }
      if (ok) { const [a, c] = cfg.l.at(i); say(i, b.left + a, b.top + c); } else P.hideTip();
    };
    cv.onpointerup = (e) => {
      const dragged = cfg.box; start = null; cfg.box = null;
      if (dragged) { P.hideTip(); if (cfg.sel.size) select(cfg.sel); else { cfg.sel = null; draw(el, cfg); } return; }
      const [x, y] = pos(e), i = nearest(cfg, x, y);
      if (i >= 0 && live(cfg.items[i])) open(cfg.items[i]);
    };
    cv.onpointerleave = () => { if (!start) { cfg.cur = undefined; draw(el, cfg); P.hideTip(); } };
    cv.onblur = () => { cfg.cur = undefined; draw(el, cfg); P.hideTip(); };
    cv.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cfg.l.per, ArrowUp: -cfg.l.per }[e.key];
      if (e.key === 'Enter' && cfg.cur >= 0) { e.preventDefault(); e.stopPropagation(); return open(cfg.items[cfg.cur]); }
      if (!step) return;
      e.preventDefault();
      const from = cfg.cur ?? -1, to = Math.min(cfg.items.length - 1, Math.max(0, from < 0 ? 0 : from + step));
      if (!live(cfg.items[to])) return;
      cfg.cur = to;
      if (e.shiftKey) { const set = new Set(cfg.sel); for (let i = Math.min(Math.max(from, 0), to); i <= Math.max(from, to); i++) if (live(cfg.items[i])) set.add(i); select(set); } else draw(el, cfg);
      const b = cv.getBoundingClientRect(), [a, c] = cfg.l.at(to);
      P.$('#live').textContent = say(to, b.left + a, b.top + c);
    };
  }

  P.mountDots = (root = document) => P.$$('[data-dots]', root).forEach((el) => {
    const cfg = configs.get(el.dataset.dots); if (cfg) draw(el, cfg);
  });
  let timer; let lastWidth = innerWidth;
  addEventListener('resize', () => { if (innerWidth === lastWidth) return; lastWidth = innerWidth; clearTimeout(timer); timer = setTimeout(() => { P.$$('[data-dots]').forEach((el) => { el.innerHTML = ''; }); P.mountDots(); }, 80); });
})();
