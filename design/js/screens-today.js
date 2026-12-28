// O0 Today, O1 Companies, O2 Company
(function () {
  const kpi = (go, name, def, value, delta) => `<button class="kpi" data-go="${go}" data-tip="${def}"><span class="k">${name}</span><span class="v">${value}</span><span class="d">${delta}</span></button>`;
  const need = (what, job, why, go, act, attr = `data-go="${go}"`) => `<li><strong>${what}</strong><span>${job}</span><span class="muted">${why}</span><button class="btn" ${attr} aria-label="${act}: ${what}">${act}</button></li>`;
  const K = P.plan.kpi;
  P.screens.O0 = { title: 'Today', role: 'officer', render: () => P.officer('O0', `
    ${P.head('Today', { sub: 'Season 2028, 500 students, 24 jobs', tools: `<button class="btn" data-act="palette">Search <kbd>Cmd K</kbd></button>${P.go('A7', 'Priya', 'btn')}` })}
    <div class="kpis">
      ${kpi('I1', 'Placed', K.placed, '118 of 500', '24%, +11 this month')}
      ${kpi('I2', 'Never shortlisted', K.never, '239', '157 of them were eligible')}
      ${kpi('O1', 'Days to shortlist', K.days, '3.2', 'was 4.1 last month')}
      ${kpi('I4', 'Offers per 10 sent', K.offers, '3.0', 'was 2.6 last month')}
    </div>
    <section class="block"><div class="headrow"><h2>Needs you</h2><span class="muted">5</span></div>
      <ul class="rows">
        ${need('Approve checklist', 'Northwind, Backend Intern', '2 rules to confirm', '', 'Review', 'data-gap="the Northwind checklist, with 2 rules to confirm. The plan draws the Acme checklist (O3)"')}
        ${need('Settle 9 students', 'Acme, AI Engineer Intern', '6 have an unknown CGPA', 'O4:look', 'Open')}
        ${need('Record outcomes', 'Lumen, Data Analyst', '12 sent 9 days ago', 'O5', 'Record')}
        ${need('See 3 new students', 'Acme, AI Engineer Intern', '1 is Strong', 'O4', 'See')}
        ${need('38 have no resume', 'ME 12, ECE 12, CSE 8, IT 6', 'no change in 14 days', '', 'See', 'data-list="reason:noresume"')}
      </ul></section>
    <section class="block"><div class="headrow"><h2>Open jobs</h2><button class="link" data-gap="6 open jobs">All 6 open jobs</button></div>
      ${P.table(['Job', 'Stage', { t: `<span tabindex="0" data-tip="${K.good}">Good matches</span>`, c: 'n' }, { t: 'Waiting', c: 'n' }], [
        ['Acme, AI Engineer Intern', 'Reviewing', `${P.num(36, 'good', '36 good matches')} of ${P.num(71, 'eligible', '71 eligible')}`, '1 day', 'O4'],
        ['Northwind, Backend Intern', 'Checklist', '<span class="muted">not run</span>', '2 days'],
        ['Helio, SDE 1', 'Reading 412 of 640', P.gap('so far 58', '58 good matches so far'), 'today'],
        ['Orbit, Product Intern', 'Sent', `${P.gap('19', '19 good matches')} of 88`, '4 days'],
      ].map((r) => `<tr><td class="wide">${r[4] ? `<button class="open" data-go="${r[4]}">${r[0]}</button>` : r[0]}</td><td>${r[1]}</td><td class="n" data-l="Good">${r[2]}</td><td class="n" data-l="Waiting">${r[3]}</td></tr>`), 'stack')}
    </section>`) };

  let filter = 'all', sort = [7, 1], adding = false, added = [];
  const cols = [['Company', 0], ['Jobs', 1], ['Open', 2], ['Sent', 3], ['Offers', 4], ['Days to shortlist', 5], ['Last activity', 7]];
  const rows = () => {
    const q = (P.$('#cq')?.value || '').toLowerCase();
    const list = P.plan.companies.filter((c) => c[0].toLowerCase().includes(q) && (filter === 'all' || (filter === 'open' && c[2] > 0) || (filter === 'quiet' && c[7] >= 30)));
    const val = (c) => (sort[0] === 0 ? c[0] : sort[0] === 4 ? +c[4] || 0 : c[sort[0]]);
    const sorted = [...list].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort[1]);
    const news = added.map((n) => `<tr><td class="wide">${P.esc(n)}</td><td class="n">0</td><td class="n">0</td><td class="n">0</td><td></td><td></td><td class="right">just now</td></tr>`).join('');
    if (!sorted.length) return `<tr><td colspan="7" class="wide">${filter === 'quiet' ? 'None of the five companies drawn here has been quiet for 30 days.' : 'No companies match.'} <button class="link" data-act="coFilter" data-f="all">Clear filters</button></td></tr>`;
    return news + sorted.map((c) => `<tr><td class="wide">${c[0] === 'Acme' ? P.go('O2', 'Acme', 'open') : c[0]}</td><td class="n" data-l="Jobs">${c[1]}</td><td class="n" data-l="Open">${c[2]}</td><td class="n" data-l="Sent">${P.gap(c[3], c[3] + ' students sent to ' + c[0])}</td><td class="n" data-l="Offers">${c[4]}</td><td class="n" data-l="Days to shortlist">${c[5].toFixed(1)}</td><td class="right" data-l="Last">${c[6]}</td></tr>`).join('');
  };
  P.screens.O1 = { title: 'Companies', role: 'officer', render: () => P.officer('O1', `
    ${P.head('Companies <span class="muted">14</span>', { tools: '<button class="btn fill" data-act="addCompany">Add company</button>' })}
    ${adding ? '<form data-form="company" class="filters"><input type="text" aria-label="Company name" placeholder="Company name" id="newco"><button class="btn">Add</button><button type="button" class="link" data-act="addCompany">Cancel</button></form>' : ''}
    <div class="filters"><input type="search" id="cq" data-search aria-label="Search companies" placeholder="Search companies">
      <div class="pick" role="group" aria-label="Show">${[['all', 'All'], ['open', 'Open jobs'], ['quiet', 'Quiet for 30 days']].map(([k, t]) => `<button data-act="coFilter" data-f="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div></div>
    <div class="tw" style="margin-top:14px"><table class="stack"><thead><tr>${cols.map(([t, i], j) => `<th scope="col" class="${j ? (j === 6 ? 'right' : 'n') : ''}" ${sort[0] === i ? `aria-sort="${sort[1] > 0 ? 'ascending' : 'descending'}"` : ''}><button class="sort" data-act="coSort" data-i="${i}">${t}${sort[0] === i ? (sort[1] > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody id="co">${rows()}</tbody></table></div>
    <p class="note">5 of 14 companies. The plan draws these five.</p>`),
  mount: (root) => { P.$('#cq', root).oninput = () => { P.$('#co').innerHTML = rows(); }; } };
  Object.assign(P.acts, {
    coFilter: (el) => { filter = el.dataset.f; P.render(); },
    coSort: (el) => { const i = +el.dataset.i; sort = [i, sort[0] === i ? -sort[1] : 1]; P.render(); P.$(`[data-act=coSort][data-i="${i}"]`).focus(); },
    addCompany: () => { adding = !adding; P.render(); P.$('#newco')?.focus(); },
  });
  P.forms.company = (f) => { const v = P.$('input', f).value.trim(); if (!v) return P.$('input', f).focus(); adding = false; added = [v, ...added]; P.render(); P.toast(v + ' added'); };

  let uploading = '';
  P.screens.O2 = { title: 'Company: Acme', role: 'officer', render: () => P.officer('O1', `
    ${P.head(P.crumb('O1', 'Companies', 'Acme'), { sub: `3 jobs, ${P.gap('31 students sent', '31 students sent to Acme')}, ${P.gap('17 interviewed', '17 students interviewed by Acme')}, ${P.gap('11 offers', '11 students with an offer from Acme')}`, tools: '<button class="btn fill" data-act="uploadJd">Upload JD (PDF)</button>' })}
    <div class="block">${P.table(['Job', 'Roles', 'Stage', { t: 'Eligible', c: 'n' }, { t: 'Good', c: 'n' }, { t: 'Sent', c: 'n' }, { t: 'Offers', c: 'n' }], [
      ...(uploading ? [`<tr><td class="wide">new_jd.pdf</td><td></td><td colspan="5" class="wide" role="status">${P.st(uploading === 'Ready to review' ? 'ok' : 'mute', uploading === 'Ready to review' ? 'ok' : 'wait', uploading)}</td></tr>`] : []),
      ...[['AI Engineer Intern', 'AI, SDE', 'Reviewing', 71, 36, '-', '-'], ['Backend Engineer', 'SDE', 'Closed', 142, 51, 19, 8], ['Data Intern', 'DATA', 'Closed', 96, 22, 12, 3]].map((r, i) => `<tr><td class="wide">${i ? r[0] : P.go('O3', r[0], 'open')}</td><td data-l="Roles">${r[1]}</td><td>${r[2]}</td><td class="n" data-l="Eligible">${i ? r[3] : P.num(71, 'eligible')}</td><td class="n" data-l="Good">${i ? r[4] : P.num(36, 'good')}</td><td class="n" data-l="Sent">${r[5]}</td><td class="n" data-l="Offers">${r[6]}</td></tr>`)], 'stack')}</div>
    <div class="block cols even">
      <section><h2>What Acme tends to want</h2><ul class="plain"><li>Asked for in 3 of 3 jobs: <strong>Python, SQL</strong></li><li>Asked for in 2 of 3 jobs: <strong>Docker, REST APIs</strong></li><li>Lowest CGPA cutoff 7.0, highest 8.0</li></ul></section>
      <section><h2>What stops our students</h2>${P.table(['Stopped', { t: 'Students', c: 'n' }], [['After the test', 9], ['After the interview', 6], ['Withdrew', 5]].map((r) => `<tr><td>${r[0]}</td><td class="n">${P.gap(r[1], r[1] + ' students')}</td></tr>`))}</section>
    </div>
    <section class="block"><h2>Notes</h2><p style="margin-top:6px" id="conote">"Prefers people who can explain one project in depth." <button class="link" data-act="editNote">Edit</button></p></section>`) };
  P.acts.uploadJd = () => { ['Reading the form', 'Drafting the checklist', 'Ready to review'].forEach((t, i) => setTimeout(() => { uploading = t; if (P.id === 'O2') P.render(true); }, i * 1400)); };
  P.acts.editNote = () => { P.$('#conote').innerHTML = '<textarea aria-label="Notes about Acme" rows="2" style="width:min(520px,100%)">Prefers people who can explain one project in depth.</textarea><br><button class="btn" data-act="saveNote" style="margin-top:6px">Save note</button>'; P.$('#conote textarea').focus(); };
  P.acts.saveNote = () => { P.toast('Note saved'); P.render(); };
})();
