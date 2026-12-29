"use strict";
/* Plain SVG charts. Each says one thing, has a tooltip on every mark, and prints its numbers beside it. */
const svg = (w, h, label, body, cls = "") => `<svg class="chart ${cls}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;

function donut(parts, middle, sub) {
  const total = parts.reduce((a, p) => a + p.n, 0), R = 70, len = 2 * Math.PI * R, gap = 3; let at = 0;
  const arcs = parts.map((p) => { const share = (p.n / total) * len, dash = Math.max(1, share - gap), arc = `<circle class="arc" cx="90" cy="90" r="${R}" fill="none" stroke="var(${p.c})" stroke-width="20" stroke-dasharray="${dash} ${len - dash}" stroke-dashoffset="${-at}" transform="rotate(-90 90 90)" data-tip="${p.l}: ${p.n} of ${total}"/>`; at += share; return arc; });
  return `<div class="donut">${svg(180, 180, parts.map((p) => `${p.n} ${p.l}`).join(", "), arcs.join("") + `<text x="90" y="92" text-anchor="middle" class="mid">${middle}</text><text x="90" y="110" text-anchor="middle">${sub}</text>`)}
    <ul>${parts.map((p) => `<li><i style="--c:var(${p.c})"></i><span class="grow">${p.l}</span><b class="n">${p.n}</b><span class="n dim">${Math.round((p.n / total) * 100)}%</span></li>`).join("")}</ul></div>`;
}

// bins: [{ l, a, b }]. `a` is drawn from the base, `b` on top of it
function histogram(bins, { ca = "--g1", cb = "--g6", tip, note, w = 460, h = 210 } = {}) {
  const top = Math.max(...bins.map((x) => x.a + (x.b || 0))), step = (w - 34) / bins.length, H = h - 46, y = (v) => 22 + H - (v / top) * H;
  const bars = bins.map((x, i) => {
    const X = 34 + i * step + 1, W = step - 3, ya = y(x.a), yb = y(x.a + (x.b || 0));
    return `<g data-tip="${esc(tip(x))}"><rect x="${X}" y="10" width="${W}" height="${H + 12}" fill="transparent"/>${x.b ? `<rect class="rise" x="${X}" y="${yb}" width="${W}" height="${Math.max(0, ya - yb - 2)}" rx="3" style="fill:var(${cb})"/>` : ""}<rect class="rise" x="${X}" y="${ya}" width="${W}" height="${22 + H - ya}" rx="3" style="fill:var(${ca})"/><text x="${X + W / 2}" y="${(x.b ? yb : ya) - 6}" text-anchor="middle" class="val">${x.a + (x.b || 0)}</text><text x="${X + W / 2}" y="${h - 8}" text-anchor="middle">${x.l}</text></g>`;
  });
  return svg(w, h, bins.map((x) => tip(x)).join(". "), `<line class="grid-l" x1="34" x2="${w}" y1="${22 + H}" y2="${22 + H}"/>${bars.join("")}${note || ""}`);
}

function lineChart() {
  const X = (i) => 40 + i * 150, Y = (v) => 190 - v * 1.3, now = [4, 22, 51, 92, placedCount()], old = [6, 30, 66, 108, 131], months = ["August", "September", "October", "November", "December"];
  const path = (a) => a.map((v, i) => (i ? "L" : "M") + X(i) + " " + Y(v)).join("");
  const grid = [0, 50, 100].map((v) => `<line class="grid-l" x1="40" x2="650" y1="${Y(v)}" y2="${Y(v)}"/><text x="30" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const marks = now.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="4.5" fill="var(--g2)" stroke="var(--panel)" stroke-width="2"/><rect x="${X(i) - 60}" y="10" width="120" height="190" fill="transparent" data-tip="${months[i]}: ${v} this season, ${old[i]} last season"/><text x="${X(i)}" y="214" text-anchor="middle">${months[i].slice(0, 3)}</text>`).join("");
  return svg(740, 224, `Students placed by month. ${now[4]} by December this season, 131 last season.`, `${grid}<path d="${path(now)}L${X(4)} 190L40 190Z" fill="var(--g2)" opacity=".08"/><path d="${path(old)}" fill="none" stroke="var(--ink-3)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/><path class="draw" pathLength="1" d="${path(now)}" fill="none" stroke="var(--g2)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${marks}<text x="652" y="${Y(now[4]) + 14}" style="fill:var(--ink);font-weight:600">${now[4]} now</text><text x="652" y="${Y(131) - 2}">131 last season</text>`);
}

const pairBar = (label, share, text, tip, cols = "120px 1fr 110px") => `<div class="barrow" style="--cols:${cols}" data-tip="${esc(tip)}"><b style="font-weight:550">${label}</b><span class="track"><i style="--v:${share}"></i></span><span class="r n mut">${text}</span></div>`;
