// O9 Students and O10 One student
(function () {
  const FIRST = ['Asha Rao', 'Bilal Ahmed', 'Charu Goel', 'Deepak Yadav', 'Esha Kapoor'].map(P.byName);
  const REST = P.students.filter((s) => !FIRST.includes(s)).sort((a, b) => a.name.localeCompare(b.name));
  const furthest = (s) => (s.stage < 3 ? 'none' : P.furthest(s));
  const QUICK = [['all', 'All', 500, () => true], ['never', 'Never shortlisted', 239, (s) => s.stage < 3], ['none', 'No resume', 38, (s) => s.stage === 0], ['placed', 'Placed', 118, (s) => s.stage === 5]];
  let quick = 'all', more = false, branch = '', band = '', shown = 50, cur = 0, ticks = new Set(), q = '';
  const found = () => {
    const test = QUICK.find((x) => x[0] === quick)[3], t = q.trim().toLowerCase();
    return [...FIRST, ...REST].filter((s) => test(s) && (!branch || s.branch === branch) && (band === '' || s.band === +band) && (!t || s.name.toLowerCase().includes(t)));
  };
  const rows = () => {
    const list = found();
    if (!list.length) return `<div class="state"><h2>No students match</h2><p>Filters in use: ${[QUICK.find((x) => x[0] === quick)[1], branch, band === '' ? '' : 'CGPA ' + P.plan.bands[band], q ? `"${P.esc(q)}"` : ''].filter(Boolean).join(', ')}.</p><button class="btn" data-act="clearStudents">Clear filters</button></div>`;
    return `${P.table(['<span class="sr">Select</span>', 'Student', 'Branch', { t: 'CGPA', c: 'n' }, 'Roles', 'Furthest', 'Resume'], list.slice(0, shown).map((s, i) => `<tr data-row="${i}" data-s="${s.i}" aria-selected="${i === cur}">
      <td><input type="checkbox" data-t="${s.i}" ${ticks.has(s.i) ? 'checked' : ''} aria-label="Select ${s.name}"></td><td><button class="open" data-go="O10:${s.i}">${s.name}</button></td><td>${s.branch}</td><td class="n" data-l="CGPA">${s.cgpaText}</td><td class="muted">${s.roles || ''}</td><td data-l="Furthest">${furthest(s)}${s.short ? ` <span class="muted small">${P.plural(s.short, 'shortlist')}</span>` : ''}</td><td>${s.resume === 'Proof thin' ? P.st('warn', 'half', 'Proof thin') : s.stage === 0 ? P.st('bad', 'bad', 'Missing') : s.resume ? P.st('ok', 'ok', s.resume) : ''}</td></tr>`), 'stack')}
      <p class="headrow" style="margin-top:12px"><span class="muted" role="status">${Math.min(shown, list.length)} of ${list.length}</span>${list.length > shown ? '<button class="btn" data-act="moreStudents">Show more</button>' : ''}</p>`;
  };
  const paint = () => {
    P.$('#st').innerHTML = rows();
    P.$$('[data-t]').forEach((c) => { c.onchange = () => { ticks[c.checked ? 'add' : 'delete'](+c.dataset.t); if (ticks.size) P.selection(P.students.filter((s) => ticks.has(s.i)), () => { ticks = new Set(); if (P.id === 'O9') paint(); }); else P.clearSelection(); }; });
  };
  P.screens.O9 = { title: 'Students', role: 'officer', render: () => P.officer('O9', `
    ${P.head('Students <span class="muted">500</span>', { tools: '<button class="btn" data-act="csv">Export CSV</button>' })}
    <div class="filters"><input type="search" id="sq" data-search aria-label="Search by name" placeholder="Search by name" value="${P.esc(q)}" style="width:min(320px,100%)"></div>
    <div class="filters"><div class="pick" role="group" aria-label="Show">${QUICK.map(([k, t, n]) => `<button data-act="quick" data-q="${k}" aria-pressed="${quick === k}">${t} <span class="num">${n}</span></button>`).join('')}</div>
      <button class="btn" data-act="moreFilters" aria-expanded="${more}">More filters</button></div>
    ${more ? `<div class="filters"><select id="fb" aria-label="Branch"><option value="">All branches</option>${P.plan.branches.map((b) => `<option ${b === branch ? 'selected' : ''}>${b}</option>`).join('')}</select><select id="fc" aria-label="CGPA"><option value="">Any CGPA</option>${P.plan.bands.map((b, i) => `<option value="${i}" ${String(i) === band ? 'selected' : ''}>${b}</option>`).join('')}</select></div>` : ''}
    <div id="st" style="margin-top:14px"></div>`),
  mount: (root) => {
    paint();
    P.$('#sq', root).oninput = (e) => { q = e.target.value; shown = 50; cur = 0; paint(); };
    const fb = P.$('#fb', root), fc = P.$('#fc', root);
    if (fb) fb.onchange = () => { branch = fb.value; paint(); }; if (fc) fc.onchange = () => { band = fc.value; paint(); };
  }, keys: (k) => {
    const list = found();
    if (k === 'j' || k === 'k') { cur = Math.max(0, Math.min(Math.min(shown, list.length) - 1, cur + (k === 'j' ? 1 : -1))); P.$$('tr[data-row]').forEach((r) => { const on = +r.dataset.row === cur; r.setAttribute('aria-selected', on); if (on) r.scrollIntoView({ block: 'nearest' }); }); P.$('#live').textContent = list[cur]?.name || ''; }
    if (k === 'Enter' && list[cur]) P.nav('O10:' + list[cur].i);
  } };
  Object.assign(P.acts, {
    quick: (el) => { quick = el.dataset.q; shown = 50; cur = 0; P.render(true); }, moreFilters: () => { more = !more; P.render(true); }, moreStudents: () => { shown += 50; paint(); },
    clearStudents: () => { quick = 'all'; branch = ''; band = ''; q = ''; P.render(true); }, csv: () => P.toast('The CSV has the rows you see. The prototype does not save one.'),
  });

  // O10
  const jobs = (n, kind, label, icon) => `<div class="jobs"><i class="jm">${Array.from({ length: n }, () => P.icon(icon)).join('')}</i><b class="num">${n}</b><span>${label}</span></div>`;
  const bilal = () => `
    <p class="lead block">Not shortlisted in 24 jobs. Main reason: skills listed without proof.</p>
    <figure class="jobrows" aria-label="24 jobs: 13 blocked, 9 too low, 2 close">
      ${jobs(13, 'mute', '<strong>Blocked</strong> by a rule. CGPA cutoff 10, branch 3', 'bad')}${jobs(9, 'mute', '<strong>Too low.</strong> Eligible, not a good match', 'none')}${jobs(2, 'warn', '<strong>Close.</strong> Partial, one core item short', 'half')}
    </figure><p class="note">One mark is one job.</p>
    <div class="cols even block">
      <section><h2>What would have helped</h2>${P.table(['Change', { t: 'Jobs it would open', c: 'n' }], [['Proof for React <span class="muted small">listed, never used in a project</span>', '4'], ['Proof for SQL', '3'], ['CGPA 7.5 <span class="muted small">can\'t change</span>', '3 cutoffs']].map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td></tr>`))}<p class="note">Bilal's own past results, recalculated with that one item proven. It does not predict an offer.</p></section>
      <section><h2>Note for the student</h2><blockquote class="page"><p>"Add the project where you used React..."</p></blockquote><p style="margin-top:10px"><button class="btn fill" data-act="copyStudentNote">Copy note</button></p></section></div>
    <section class="block"><h2>Closest jobs</h2>${P.table(['Job', 'Result', 'What was missing'], [['Helio, SDE 1', 'Partial, 48', 'React only listed'], ['Orbit, Web Intern', 'Partial, 41', 'React only listed'], ['Northwind, Web Developer', 'Few, 22', 'SQL, Docker']].map((r) => `<tr><td class="wide">${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`), 'stack')}<p style="margin-top:10px"><button class="link" data-gap="all 24 jobs">All 24 jobs</button></p></section>`;
  const other = (s) => {
    const why = s.reason && P.plan.behind.find((r) => r.key === s.reason), first = s.name.split(' ')[0];
    const line = why ? `Never shortlisted. First thing that stopped ${first}: ${why.label.toLowerCase()}.` : s.stage === 5 ? 'Offer accepted.' : s.furthest === 'Offer' ? 'Has an offer.' : `Furthest so far: ${P.furthest(s).toLowerCase()}.`;
    return `<p class="lead block">${line}</p>
      <ol class="path">${P.plan.stages.slice(1).map((t, i) => { const on = s.stage >= i + 1, stop = !on && s.stage === i; return `<li class="${on ? 'on' : ''}">${on ? P.st('ok', 'ok', t) : stop ? P.st('warn', 'none', t + ', not reached') : P.st('mute', 'none', t)}</li>`; }).join('')}</ol>
      ${why ? `<p class="block"><span class="muted">Who can fix it:</span> ${why.who}${why.fix ? ', ' + why.fix : ''}</p>` : ''}
      <p class="note">The plan writes out one student in full. ${P.go('O10', 'Open Bilal Ahmed')} to see the whole screen.</p>`;
  };
  P.screens.O10 = { title: 'One student', role: 'officer', render: () => {
    const b = P.byName('Bilal Ahmed'), s = P.param ? P.students[+P.param] || b : b;
    return P.officer('O9', `${P.head(P.crumb('O9', 'Students', s.name), { sub: `${s.branch}, CGPA ${s.cgpaText}, graduating 2028.${s === b ? ' Available. SDE resume, updated 3 weeks ago.' : ''}`, tools: s.stage ? '<button class="btn" data-gap="the resume PDF">Open resume</button>' : '' })}${s === b ? bilal() : other(s)}`);
  } };
  P.acts.copyStudentNote = () => P.copy('Add the project where you used React...', 'Note copied. Prism sends nothing itself.');
})();
