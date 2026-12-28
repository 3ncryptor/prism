// O11 Why: the root cause for one job
(function () {
  const A = P.plan.acme;
  const CHANGES = [
    { key: 'at75', label: 'CGPA 8.0 to 7.5', elig: '+48', good: 'about +11 to +19', exact: false, tip: 'Would become eligible' },
    { key: 'addMe', label: 'Allow ME', elig: '+6', good: '0 to 2', exact: false, tip: 'Would become eligible' },
    { key: 'dockerNice', label: 'Docker from must to nice', elig: '0', good: '+8', exact: true, tip: 'Would become a good match' },
    { key: 'look', label: 'Settle the 9 in Needs a look', elig: '0', good: '0 to 9', exact: false, tip: 'Waiting to be settled' },
  ];
  let change = null, lit = null;
  const matches = (key) => (s) => (key === 'look' ? s.fate === 'look' : ['at75', 'addMe', 'dockerNice'].includes(key) ? s[key] : key === 'low' ? s.fate === 'g3' || s.fate === 'g4' : s.fate === key);
  const order = ['g1', 'g2', 'look', 'g3', 'g4', 'cgpa', 'branch', 'both', 'noresume'];
  const sorted = [...P.students].sort((a, b) => order.indexOf(a.fate) - order.indexOf(b.fate) || (b.at75 ? 1 : 0) - (a.at75 ? 1 : 0) || P.mixed(a) - P.mixed(b));
  const IN = { all: () => true, resume: (s) => s.fate !== 'noresume', elig: (s) => ['g1', 'g2', 'g3', 'g4', 'look'].includes(s.fate), good: (s) => s.fate === 'g1' || s.fate === 'g2' };
  const chain = ['all', 'resume', 'elig', 'good'];
  const field = (key) => {
    const prev = IN[chain[chain.indexOf(key) - 1]];
    return P.dots({ items: sorted.map((s) => ({ s, k: IN[key](s) ? 'on' : prev && prev(s) ? 'lost' : 'gone' })), label: { all: '500 students', resume: '462 with a resume', elig: '71 eligible', good: '36 good matches' }[key], key,
      tip: (x) => ({ g1: 'Strong', g2: 'Good', g3: 'Partial, marks too low', g4: 'Few, marks too low', look: 'Needs a look' }[x.s.fate] || 'Stopped by ' + ({ noresume: 'no resume' }[x.s.fate] || P.fateName(x.s.fate))) });
  };
  const why = (key, n, text, spec) => `<button data-lit="${key}" data-list="${spec}" class="open"><b class="num">-${n}</b> ${text}</button>`;
  const need = ([name, kind, used, listed, none]) => `<tr><th scope="row">${name} <span class="muted small">${kind}</span></th>
    <td class="n" data-l="Used">${P.gap(used, `${used} students who used ${name}`)}</td><td class="n" data-l="Only listed">${P.gap(listed, `${listed} students who only list ${name}`)}</td><td class="n" data-l="Not shown">${P.gap(none, `${none} students with no sign of ${name}`)}</td>
    <td class="wide three"><div class="mini seventy" role="img" aria-label="${name}: ${used} used, ${listed} only listed, ${none} not shown">${Array.from({ length: 71 }, (_, i) => `<i class="${i < used ? 'k-g1' : i < used + listed ? 'k-g4' : 'k-lost'}"></i>`).join('')}</div></td></tr>`;

  P.screens.O11 = { title: 'Acme: Why', role: 'officer', render: () => P.officer('O1', `
    ${P.job('O11', 'Acme', 'AI Engineer Intern', '')}
    <p class="lead block">36 good matches from 500 students. The CGPA cutoff cost the most.</p>
    <div class="funnel" id="wf">
      <div class="frow"><span class="lab">Students</span><span class="n big">${P.num(500, 'stage:0')}</span>${field('all')}<span></span></div>
      <div class="frow"><span class="lab">With a resume</span><span class="n big">${P.num(462, 'stage:1')}</span>${field('resume')}<span class="chg num">-38</span></div>
      <div class="frow"><span class="lab">Eligible</span><span class="n big">${P.num(71, 'eligible')}</span>${field('elig')}<span class="chg num">-391</span></div>
      <div class="frow"><span class="lab">Good matches</span><span class="n big">${P.num(36, 'good')}</span>${field('good')}<span class="chg num">-35</span></div>
    </div>
    <div class="reasons block0" aria-label="What stopped them. Point at one to find those students in the dots.">
      ${why('noresume', 38, 'no resume', 'fate:noresume')}${why('cgpa', 343, 'CGPA only', 'fate:cgpa')}${why('branch', 6, 'branch only', 'fate:branch')}${why('both', 42, 'both', 'fate:both')}
      ${`<button data-lit="low" data-gap="26 students whose marks were too low: 19 Partial and 7 Few" class="open"><b class="num">-26</b> marks too low</button>`}${why('look', 9, 'need a look', 'fate:look')}
    </div>
    <p class="legend small"><span><i class="k-on"></i>Still in</span><span><i class="k-lost"></i>Lost at this step</span><span class="desk">Each student keeps the same place in every row.</span></p>

    <section class="block"><div class="headrow"><h2>What would change it</h2><span class="muted small">Pick one to see who it brings in</span></div>
      ${P.table(['Change', { t: 'Eligible', c: 'n' }, { t: 'Good matches', c: 'n' }, 'How we know'], CHANGES.map((c) => `<tr aria-selected="${change === c.key}"><td class="wide"><button class="btn try" data-act="tryChange" data-k="${c.key}" aria-pressed="${change === c.key}">${c.label}</button></td><td class="n" data-l="Eligible">${c.elig}</td><td class="n" data-l="Good">${c.good}</td><td class="muted">${c.exact ? 'Exact, recalculated' : c.key === 'look' ? 'Range, not settled yet' : 'Eligible is exact, good is an estimate'}</td></tr>`), 'stack')}
      <div class="filters"><button class="btn fill" data-act="tryInChecklist" ${change ? '' : 'disabled'}>Try it in the checklist</button><button class="btn" data-act="copyNote">Copy as a note to Acme</button></div>
      <p class="note">Students outside the cutoff have not been read by AI, so their good matches come from skill matching and are shown as a range.</p></section>

    <section class="block"><h2>Which requirement stops the 71</h2>
      <p class="legend"><span><i class="k-g1"></i>Used</span><span><i class="k-g4"></i>Only listed</span><span><i class="k-lost"></i>Not shown</span></p>
      ${P.table(['Requirement', { t: 'Used', c: 'n' }, { t: 'Only listed', c: 'n' }, { t: 'Not shown', c: 'n' }, '<span class="sr">Drawn as dots</span>'], A.reqs.map(need), 'stack')}</section>`),
  mount: (root) => {
    const light = () => {
      const key = lit || change, c = CHANGES.find((x) => x.key === key);
      P.$$('#wf [data-dots]', root).forEach((el) => P.setDots(el, { hi: key ? (x) => x.k !== 'gone' && matches(key)(x.s) : null, note: c }));
    };
    P.$$('[data-lit]', root).forEach((b) => { const on = () => { lit = b.dataset.lit; light(); }, off = () => { lit = null; light(); }; b.onpointerenter = on; b.onfocus = on; b.onpointerleave = off; b.onblur = off; });
    if (change) light();
  } };
  Object.assign(P.acts, {
    tryChange: (el) => { change = change === el.dataset.k ? null : el.dataset.k; P.render(true); P.$(`[data-k="${el.dataset.k}"]`).focus({ preventScroll: true }); },
    tryInChecklist: () => {
      if (change === 'look') return P.nav('O4:look');
      P.setCutoff(change === 'at75' ? '7.5' : '8.0', change === 'addMe'); P.setDockerNice(change === 'dockerNice'); P.nav('O3'); P.toast('Changed in the draft. Nothing is final until you approve it.');
    },
    copyNote: () => P.drawer('Note to Acme', `<blockquote class="page"><p>At CGPA 8.0, 71 students qualify. At 7.5, 119 do.</p><p>Allowing ME adds 6 students.</p><p>With Docker as good to have, 8 more students are good matches.</p></blockquote><p class="filters"><button class="btn fill" data-act="copyNow">Copy</button></p><p class="note">Facts only. Prism sends nothing itself.</p>`),
    copyNow: () => P.copy('At CGPA 8.0, 71 students qualify. At 7.5, 119 do.\nAllowing ME adds 6 students.\nWith Docker as good to have, 8 more students are good matches.', 'Note copied'),
  });
})();
