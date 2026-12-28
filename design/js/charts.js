// Lines, ranges and the small statistics behind Explain
P.wilson = (hits, n) => { // 95% range for a share
  const z = 1.96, p = hits / n, d = 1 + z * z / n, c = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - w) / d, (c + w) / d];
};

// Share placed by month. The plan gives 118 now, 11 fewer a month ago, and 27% last season. The rest follows its sketch.
P.placedLine = () => {
  const months = ['Aug', 'Sep', 'Oct', 'Nov', 'Dec'], now = [0, 5, 11, 21.4, 23.6], last = [0, 8, 16, 23, 27];
  const W = innerWidth < 640 ? innerWidth - 32 : 480, H = 210, L = 36, R = 112, T = 12, B = 26;
  const x = (i) => L + (i * (W - L - R)) / 4, y = (v) => H - B - (v * (H - T - B)) / 30;
  const path = (v) => v.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p)}`).join('');
  return `<svg class="svgc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of the batch placed. This season 24%, last season 27% by this date." data-line>
    ${[0, 10, 20, 30].map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join('')}
    ${months.map((m, i) => `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${m}</text>`).join('')}
    <path class="last" d="${path(last)}"/><path class="this" d="${path(now)}"/>
    <circle class="pt" cx="${x(4)}" cy="${y(23.6)}" r="5"/>
    <text x="${x(4) + 12}" y="${y(27) + 2}">Last season 27%</text><text class="strong" x="${x(4) + 12}" y="${y(23.6) + 12}">This season 24%</text>
    <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>
    ${months.map((m, i) => `<rect x="${x(i) - (W - L - R) / 8}" y="0" width="${(W - L - R) / 4}" height="${H}" fill="transparent" data-month="${i}" data-x="${x(i)}"/>`).join('')}</svg>`;
};
P.mountLine = (root) => {
  const svg = P.$('[data-line]', root); if (!svg) return;
  const text = ['The season opens', 'Drawn from the sketch, no figure given', 'Drawn from the sketch, no figure given', '107 of 500 placed, 11 fewer than now', '118 of 500 placed. Last season 27% by this date'];
  const names = ['August', 'September', 'October', 'November', 'December'], cross = P.$('.cross', svg);
  P.$$('[data-month]', svg).forEach((r) => {
    r.onpointermove = (e) => { cross.setAttribute('x1', r.dataset.x); cross.setAttribute('x2', r.dataset.x); cross.setAttribute('visibility', 'visible'); P.tip(e.clientX, e.clientY, names[r.dataset.month], text[r.dataset.month]); };
    r.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); P.hideTip(); };
  });
};

// Compare any selected group with everyone else on the facts the prototype holds
P.explain = (group) => {
  const inside = new Set(group), rest = P.students.filter((s) => !inside.has(s));
  const facts = [
    ...P.plan.branches.map((b) => [`In ${b}`, (s) => s.branch === b]),
    ['CGPA under 7.5', (s) => s.cgpa != null && s.cgpa < 7.5], ['CGPA 8.5 or more', (s) => s.cgpa >= 8.5], ['No resume', (s) => s.stage === 0],
  ];
  const small = group.length < 10;
  return { small, rows: facts.map(([label, test]) => {
    const a = group.filter(test).length, b = rest.filter(test).length;
    const pa = a / group.length, pb = b / Math.max(1, rest.length), p = (a + b) / (group.length + rest.length);
    const z = Math.abs(pa - pb) / Math.sqrt(p * (1 - p) * (1 / group.length + 1 / Math.max(1, rest.length)) || 1);
    const verdict = small ? 'too few to say' : z > 2.6 && Math.abs(pa - pb) >= 0.1 ? 'likely' : z > 1.64 ? 'unclear' : 'no';
    return { label, a, pa, pb, verdict, gap: Math.abs(pa - pb) };
  }).sort((x, y) => y.gap - x.gap).slice(0, 5) };
};
P.verdict = (v) => ({ likely: P.st('ok', 'ok', 'likely'), unclear: P.st('warn', 'half', 'unclear') }[v] || P.st('mute', 'none', v));
