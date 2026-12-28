// I5 Explore: three choices build the table. One dataset: branch by CGPA band, 462 students with a resume.
(function () {
  const { explore, branches, bands } = P.plan;
  let rows = 'branch', cols = 'band', show = 'of', view = 'heat', sel = [], heard = '';
  const NAMES = { branch: 'Branch', band: 'CGPA band', none: 'Nothing' };
  const keys = (d) => (d === 'branch' ? branches : d === 'band' ? bands.map((_, i) => String(i)) : []);
  const label = (d, k) => (k === 'All' ? 'All' : d === 'branch' ? k : bands[k]);
  const cell = (r, c) => {
    const pick = (d) => (rows === d ? r : cols === d ? c : 'All'), b = pick('branch'), g = pick('band');
    const list = (b === 'All' ? branches : [b]).flatMap((x) => explore[x].filter((_, i) => g === 'All' || i === +g));
    const [p, n] = list.reduce((t, x) => [t[0] + x[0], t[1] + x[1]], [0, 0]);
    return { p, n, b, g, spec: `cell:${b}:${g}`, name: [b === 'All' ? '' : b, g === 'All' ? '' : bands[g]].filter(Boolean).join(', ') || 'All students' };
  };
  // Under 10 people: the count only, never a percentage
  const text = (x) => (show === 'count' ? x.n : show === 'share' ? (x.n === 0 ? '0' : x.n < 10 ? `${x.p} of ${x.n}` : Math.round((x.p / x.n) * 100) + '%') : x.n ? `${x.p} of ${x.n}` : '0');
  const depth = (x) => { if (view !== 'heat') return ''; const v = show === 'count' ? x.n / 95 : !x.n ? 0 : x.p / x.n / 0.65; return ' h' + (v > 0.85 ? 4 : v > 0.7 ? 3 : v > 0.35 ? 2 : v > 0.12 ? 1 : 0); };
  const is = (x) => sel.some((s) => s.spec === x.spec);
  const grid = () => {
    const cs = cols === 'none' ? ['All'] : [...keys(cols), 'All'], rs = [...keys(rows), 'All'];
    return `<div class="heat explore">${P.table([NAMES[rows], ...cs.map((c) => ({ t: label(cols, c), c: 'n' }))], rs.map((r) => `<tr class="${r === 'All' ? 'total' : ''}"><th scope="row">${label(rows, r)}</th>${cs.map((c) => { const x = cell(r, c), total = r === 'All' || c === 'All'; return `<td><button class="cell${total ? '' : depth(x)}" data-act="cell" data-r="${r}" data-c="${c}" aria-pressed="${is(x)}" aria-label="${x.name}: ${text(x)}">${text(x)}</button></td>`; }).join('')}</tr>`))}</div>`;
  };
  const bars = () => {
    const cs = cols === 'none' ? ['All'] : keys(cols), max = show === 'share' ? 0.65 : 95;
    const wide = cols === 'none' ? 202 : max;
    return `<div class="xbars" style="--n:${cs.length}">${keys(rows).map((r) => `<div class="xrow"><h3>${label(rows, r)}</h3>${cs.map((c) => { const x = cell(r, c); const w = show === 'share' ? (x.n < 10 ? 0 : x.p / x.n / max) : x.n / wide; const inner = show === 'of' && x.p ? `<span class="bar" style="width:${(x.p / x.n) * 100}%"></span>` : '';
      return `<button data-act="cell" data-r="${r}" data-c="${c}" aria-pressed="${is(x)}"><span class="muted small">${cols === 'none' ? 'All' : label(cols, c)}</span><span class="track"><span class="bar ${show === 'of' ? 'out' : ''}" style="width:${Math.max(0.5, w * 100)}%">${inner}</span></span><span class="n">${text(x)}</span></button>`; }).join('')}</div>`).join('')}</div>
      ${show === 'of' ? '<p class="legend"><span><i class="k-g2"></i>Placed</span><span><i class="k-g4"></i>All in the group</span></p>' : ''}`;
  };
  const chosen = () => { const seen = new Set(sel.flatMap((x) => P.query(x.spec).list)); return P.students.filter((s) => seen.has(s)); };
  const select = (id, value, list) => `<select id="${id}">${list.map(([v, t]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${t}</option>`).join('')}</select>`;

  P.screens.I5 = { title: 'Insights: Explore', role: 'officer', render: () => P.insights('I5', `
    <div class="narrowonly state"><h2>Explore needs a wider screen</h2><p>Open it on a laptop to build a table. Season and Left behind work on a phone.</p>${P.go('I1', 'Open Season', 'btn fill')}</div>
    <div class="wideonly">
      <form data-form="askx" class="filters"><input type="text" id="askx" data-search aria-label="Ask in words" placeholder='Ask in words: "placed students by branch and CGPA"' style="flex:1 1 340px;max-width:560px"><button class="btn">Fill in the choices</button>
        <select id="saved" aria-label="Saved views"><option value="">Saved views</option><option value="1">Placed, by branch and CGPA</option></select></form>
      ${heard ? `<p class="hint" role="status">${heard}</p>` : ''}
      <div class="choices">
        <label><span>Count</span><select><option>Students</option><option disabled>Job results (no figures in the plan)</option><option disabled>Offers (no figures in the plan)</option></select></label>
        <label><span>Rows</span>${select('xr', rows, [['branch', 'Branch'], ['band', 'CGPA band']])}</label>
        <label><span>Columns</span>${select('xc', cols, [['band', 'CGPA band'], ['branch', 'Branch'], ['none', 'Nothing']])}</label>
        <label><span>Show as</span>${select('xs', show, [['of', 'Placed of all'], ['share', 'Share placed'], ['count', 'Students']])}</label>
      </div>
      <p class="filters"><span class="muted">Only</span><span class="chip">Graduating 2028</span><span class="chip">Has a resume</span></p>
      <div class="headrow block0"><div class="pick" role="group" aria-label="Show as">${[['table', 'Table'], ['heat', 'Heatmap'], ['bars', 'Bars']].map(([k, t]) => `<button data-act="xview" data-v="${k}" aria-pressed="${view === k}">${t}</button>`).join('')}</div>
        <span class="filters" style="margin:0"><button class="btn" data-act="saveView">Save view</button><button class="btn" data-act="csv">Export CSV</button></span></div>
      ${view === 'bars' ? bars() : grid()}
      ${view === 'heat' ? `<p class="legend"><span>${show === 'count' ? 'Fewer students' : 'Fewer placed'}</span><span class="ramp"><i class="h0"></i><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i></span><span>${show === 'count' ? 'More students' : 'More placed, as a share of the group'}</span></p>` : ''}
      <div class="picked" role="status">${sel.length ? `<span>Selected: <strong>${sel.map((x) => x.name).join(' and ')}</strong>, ${P.plural(chosen().length, 'student')}</span><button class="btn fill" data-act="xsee">See them</button><button class="btn" data-act="xexplain">Explain</button><button class="link" data-act="xclear">Clear</button>` : '<span class="muted">Click a cell to select it. Hold Shift to add another.</span>'}</div>
    </div>`, false),
  mount: (root) => {
    const other = (d) => (d === 'branch' ? 'band' : 'branch');
    P.$('#xr', root).onchange = (e) => { rows = e.target.value; if (cols === rows) cols = other(rows); sel = []; heard = ''; P.render(true); P.$('#xr').focus(); };
    P.$('#xc', root).onchange = (e) => { cols = e.target.value; if (cols === rows) rows = other(cols); sel = []; heard = ''; P.render(true); P.$('#xc').focus(); };
    P.$('#xs', root).onchange = (e) => { show = e.target.value; heard = ''; P.render(true); P.$('#xs').focus(); };
    P.$('#saved', root).onchange = (e) => { if (e.target.value) { rows = 'branch'; cols = 'band'; show = 'of'; view = 'table'; sel = []; P.render(true); } };
  } };
  P.forms.askx = (f) => {
    const q = P.$('input', f).value.toLowerCase(), b = q.search(/branch/), g = q.search(/cgpa|grade|marks/);
    if (b < 0 && g < 0) heard = 'Not understood, so nothing changed. This prototype knows placed students, branch and CGPA.';
    else { rows = g < 0 || (b >= 0 && b < g) ? 'branch' : 'band'; cols = b < 0 || g < 0 ? 'none' : rows === 'branch' ? 'band' : 'branch'; show = /share|percent|rate|%/.test(q) ? 'share' : /placed/.test(q) ? 'of' : 'count'; sel = []; heard = `Understood as: ${{ of: 'placed of all', share: 'share placed', count: 'students' }[show]}, rows ${NAMES[rows].replace('B', 'b')}${cols === 'none' ? '' : `, columns ${NAMES[cols].replace('B', 'b')}`}. Check the choices below.`; }
    P.render(true);
  };
  Object.assign(P.acts, {
    xview: (el) => { view = el.dataset.v; P.render(true); P.$(`[data-v="${view}"]`).focus({ preventScroll: true }); },
    cell: (el, e) => { const x = cell(el.dataset.r, el.dataset.c), had = is(x); sel = e.shiftKey ? (had ? sel.filter((s) => s.spec !== x.spec) : [...sel, x]) : had && sel.length === 1 ? [] : [x]; P.render(true); P.$(`[data-act=cell][data-r="${el.dataset.r}"][data-c="${el.dataset.c}"]`)?.focus({ preventScroll: true }); },
    xsee: () => P.listDrawer(sel.map((x) => x.name).join(' and '), chosen()), xexplain: () => P.explainDrawer(chosen(), sel.map((x) => x.name).join(' and ')), xclear: () => { sel = []; P.render(true); },
    saveView: () => P.toast('View saved. The address of this page would open it again.'),
  });
})();
