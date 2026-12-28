// I1 Season and I2 Left behind
(function () {
  const { season, branches, stages, behind, near } = P.plan;
  let branch = 'All', picked = 'below';
  const totals = (b) => (b === 'All' ? stages.map((_, i) => branches.reduce((t, x) => t + season[x][i], 0)) : season[b]);
  const sentence = (t, b) => {
    const drops = t.slice(1).map((n, i) => t[i] - n), i = drops.indexOf(Math.max(...drops));
    return `Most ${b === 'All' ? '' : b + ' '}students are lost between "${stages[i].toLowerCase().replace(' for one', '')}" and "${stages[i + 1].toLowerCase()}": ${drops[i]} of ${t[0]}.`;
  };
  P.screens.I1 = { title: 'Insights: Season', role: 'officer', render: () => {
    const t = totals(branch), drops = t.slice(1).map((n, i) => t[i] - n), worst = drops.indexOf(Math.max(...drops)) + 1;
    const people = P.students.filter((s) => branch === 'All' || s.branch === branch).sort((a, b) => b.stage - a.stage || P.mixed(a) - P.mixed(b));
    const field = (i) => P.dots({ items: people.map((s) => ({ s, k: s.stage >= i ? 'on' : s.stage === i - 1 ? 'lost' : 'gone' })), label: `${stages[i]}: ${t[i]} of ${t[0]}`,
      tip: (x) => `${x.s.branch}, CGPA ${x.s.cgpaText}. ${x.k === 'lost' ? 'Stopped before "' + stages[i].toLowerCase() + '"' : 'Furthest: ' + P.furthest(x.s).toLowerCase()}` });
    return P.insights('I1', `
      <p class="lead block" id="say" role="status">${sentence(t, branch)}</p>
      <div class="funnel">${stages.map((s, i) => `<div class="frow"><span class="lab ${i === worst ? 'big' : ''}">${s}</span><span class="n big">${P.num(t[i], `stage:${i}:${branch}`, `${t[i]} ${s}`)}</span>${field(i)}<span class="chg n ${i === worst ? 'big' : 'muted'}">${i ? `<button class="count" data-list="lost:${i - 1}:${branch}" aria-label="${drops[i - 1]} lost before ${s}">-${drops[i - 1]}</button>` : ''}</span></div>`).join('')}</div>
      <p class="legend small block0"><span><i class="k-on"></i>Still in</span><span><i class="k-lost"></i>Lost at this step</span><span class="desk">Drag across dots to compare a group with everyone else.</span></p>

      <section class="block"><h2>By branch</h2>${P.table(['Branch', ...stages.map((s) => ({ t: s.replace(' for one', '').replace('Offer accepted', 'Placed').replace(' ready', ''), c: 'n' }))], branches.map((b) => `<tr class="${branch === b ? 'rowsel' : ''}"><th scope="row">${b}</th>${season[b].map((n, i) => `<td class="n" data-l="${stages[i].replace('Offer accepted', 'Placed')}">${P.num(n, `stage:${i}:${b}`, `${n} ${b} ${stages[i]}`)}</td>`).join('')}</tr>`), 'stack')}</section>

      <div class="cols even block">
        <section><h2>Share of the batch placed</h2>${P.placedLine()}${P.twin(['', 'This season', 'Last season'], [['November', '107 of 500', 'not in the plan'], ['December', '24%', '27%']])}</section>
        <section><h2>Why did it change?</h2><p class="muted">Placed by this date: 24%, last season 27%</p>
          ${P.table(['What moved it', { t: 'Points', c: 'n' }, 'Kind'], [['Fewer CSE and IT students in the batch', '-1', 'Mix', 'The batch itself is different.'], ['ECE placed less often than last season', '-2', 'Rate', 'The same kind of student is doing worse.'], ['Everything else', '0', '', '']].map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td><td>${r[2] ? `<button class="count" data-tip="${r[3]}">${r[2]}</button>` : ''}</td></tr>`))}
          <p class="note">Mix means a different batch, so outreach is not the problem. Rate means the same students are doing worse, so look at ECE.</p></section>
      </div>`, P.filters(`<select id="branch" aria-label="Branch"><option value="All">All branches</option>${branches.map((b) => `<option ${b === branch ? 'selected' : ''}>${b}</option>`).join('')}</select>`));
  }, mount: (root) => { P.$('#branch', root).onchange = (e) => { branch = e.target.value; P.clearSelection(); P.render(true); P.$('#branch').focus(); }; P.mountLine(root); } };

  P.screens.I2 = { title: 'Insights: Left behind', role: 'officer', render: () => {
    const r = behind.find((x) => x.key === picked), list = P.query('reason:' + picked).list;
    const who = [['Student', 'Student'], ['Company', 'Company'], ['Training', 'Training'], ['You', 'You']];
    const firstNames = near.map(([n]) => n);
    const rows = picked === 'below'
      ? P.table(['Student', 'Branch', 'Best result', 'Missed by'], near.map((x) => `<tr><td>${P.student(x[0])}</td><td>${x[1]}</td><td class="wide">${x[2]}</td><td data-l="Missed by">${x[3]}</td></tr>`), 'stack')
        + `<ul class="namegrid" style="margin-top:10px">${list.filter((s) => !firstNames.includes(s.name)).map((s) => `<li><button class="open" data-go="O10:${s.i}">${s.name}</button> <span class="muted small">${s.branch}</span></li>`).join('')}</ul>`
      : `<ul class="namegrid">${list.slice(0, 24).map((s) => `<li><button class="open" data-go="O10:${s.i}">${s.name}</button> <span class="muted small">${s.branch}</span></li>`).join('')}</ul>${list.length > 24 ? `<p style="margin-top:10px"><button class="btn" data-list="reason:${picked}">All ${list.length}</button></p>` : ''}`;
    return P.insights('I2', `
      <p class="lead block">239 students have never been shortlisted. ${P.num(35, 'second', '35 students')} of them need only a second look.</p>
      <div class="behind">
        <div class="bh head muted small"><span>What stopped them first</span><span class="n">Students</span><span></span><span>Who can fix it</span></div>
        ${behind.map((b) => `<button class="bh" data-act="behind" data-k="${b.key}" aria-pressed="${b.key === picked}"><span>${b.label}</span><span class="n"><b>${b.n}</b></span>
          <span class="mini" aria-hidden="true">${Array.from({ length: b.n }, () => `<i class="${b.who === 'You' ? 'k-g1' : 'k-g3'}"></i>`).join('')}</span><span><strong>${b.who}</strong>${b.fix ? ', ' + b.fix : ''}</span></button>`).join('')}
      </div>
      <p class="legend small"><span><i class="k-g1"></i>You can act on these today</span><span><i class="k-g3"></i>Someone else has to act</span><span>Each student is counted once, so the rows add up to 239.</span></p>
      <section class="block"><div class="headrow"><h2>${r.label} <span class="muted">${r.n}</span></h2><span class="filters" style="margin:0"><button class="btn" data-act="explainReason">Explain</button><button class="btn fill" data-act="copyReason">Copy ${r.n} emails</button></span></div>${rows}</section>`);
  } };
  Object.assign(P.acts, {
    behind: (el) => { picked = el.dataset.k; P.render(true); P.$(`[data-k="${picked}"]`).focus({ preventScroll: true }); },
    explainReason: () => { const x = P.query('reason:' + picked); P.explainDrawer(x.list, x.title); },
    copyReason: () => P.toast(`${P.query('reason:' + picked).list.length} email addresses would be copied. This prototype has none.`),
  });
})();
