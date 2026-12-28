// O7 Quality and O8 Settings
(function () {
  const meter = (name, left, of) => `<div class="meter"><span>${name}</span><span class="num">${left.toLocaleString('en-IN')} of ${of.toLocaleString('en-IN')} left</span><span class="track" role="img" aria-label="${left} of ${of} left"><span class="bar" style="width:${(left / of) * 100}%"></span></span></div>`;
  P.screens.O7 = { title: 'Quality', role: 'officer', render: () => P.officer('O7', `
    ${P.head('Quality', { tools: P.st('ok', 'ok', 'All working, checked 2 minutes ago') })}
    <div class="cols even block">
      <section><h2>Free requests left today</h2>${meter('Resume reading', 7840, 8000)}${meter('JD drafts', 412, 450)}${meter('Ask panel', 41, 120)}<p class="note">Resets in 6 h 12 min.</p></section>
      <section><h2>Waiting to be read</h2>${P.table(['What', { t: 'Resumes', c: 'n' }, { t: 'Time left', c: 'n' }], ['<tr><td>Helio, SDE 1</td><td class="n">228</td><td class="n">14 min</td></tr>', '<tr><td>New uploads</td><td class="n">3</td><td class="n">1 min</td></tr>'])}</section>
    </div>
    <section class="block"><h2>Problems this week</h2>${P.table(['Problem', { t: 'Times', c: 'n' }, 'Reason', 'Last seen', '<span class="sr">Open</span>'], [
      ['Resume could not be read', 4, 'scanned PDF', 'today', '4 resumes that could not be read'], ['AI answer rejected by our checks', 2, 'proof not found', '2 days ago', '2 rejected answers'],
    ].map((r) => `<tr><td class="wide">${r[0]}</td><td class="n" data-l="Times">${r[1]}</td><td>${r[2]}</td><td data-l="Last">${r[3]}</td><td class="right"><button class="btn" data-gap="the ${r[4]}" aria-label="See: ${r[0]}">See</button></td></tr>`), 'stack')}</section>
    <section class="block"><h2>Storage and backup</h2><ul class="plain"><li>61 of 512 MB used</li><li>Last backup last night. Restore tested 12 days ago</li></ul></section>`) };

  const SKILLS = [['Kubernetes', 'k8s, kube', 'Docker', 6], ['FastAPI', 'fast api', 'Python, REST', 5], ['PostgreSQL', 'postgres, psql', 'SQL', 7]];
  const TABS = { skills: 'Skills', roles: 'Roles', scoring: 'Scoring', officers: 'Officers' };
  let words = [['LangGraph', 11], ['Supabase', 9]], extra = [];
  const list = (q = '') => { const r = [...extra.map((x) => [x, '', '', 0]), ...SKILLS].filter((s) => s.join(' ').toLowerCase().includes(q.toLowerCase())); return r.length ? r.map((s) => `<tr><td><strong>${s[0]}</strong></td><td data-l="Also">${s[1]}</td><td data-l="Implies">${s[2]}</td><td class="n" data-l="Jobs">${s[3]}</td></tr>`).join('') : '<tr><td colspan="4" class="wide">None of the skills drawn here match.</td></tr>'; };
  const body = {
    skills: () => `<div class="filters"><input type="search" id="sk" data-search aria-label="Search 214 skills" placeholder="Search 214 skills"><button class="btn fill" data-act="addSkill">Add a skill</button></div>
      <div class="tw" style="margin-top:14px"><table class="stack"><thead><tr><th scope="col">Skill</th><th scope="col">Also written as</th><th scope="col">Implies</th><th scope="col" class="n">Used in jobs</th></tr></thead><tbody id="skl">${list()}</tbody></table></div><p class="note">3 of 214. The plan draws these three.</p>
      <section class="block"><h2>Unknown words in recent resumes</h2>${words.length ? `<ul class="rows two">${words.map(([w, n]) => `<li><strong>${w}</strong><span class="muted">seen ${n} times</span><span class="filters" style="margin:0"><button class="btn" data-act="word" data-w="${w}" data-add="1" aria-label="Add ${w}">Add</button><button class="btn" data-act="word" data-w="${w}" aria-label="Skip ${w}">Skip</button></span></li>`).join('')}</ul>` : '<p class="muted" style="margin-top:6px">None left. A new alias works on the next run.</p>'}</section>`,
    roles: () => '<div class="state"><h2>AI, SDE, DATA and PRODUCT</h2><p>These four role tags appear in the plan. A tag sets the reading order and never excludes a student.</p></div>',
    scoring: () => '<div class="state"><h2>Read-only</h2><p>Scoring changes only through a tested release, so there is nothing to edit here. Requirements count for 90 to 100% of the final score.</p></div>',
    officers: () => '<div class="block" style="max-width:520px"><p>Priya</p><form data-form="invite" class="filters"><input type="email" aria-label="Email of the officer to invite" placeholder="Email"><button class="btn fill">Invite officer</button></form><p class="note">Nobody can sign up as an officer.</p></div>',
  };
  P.screens.O8 = { title: 'Settings', role: 'officer', render: () => { const t = TABS[P.param] ? P.param : 'skills'; return P.officer('O8', `${P.head('Settings')}<nav class="tabs" aria-label="Settings">${Object.entries(TABS).map(([k, n]) => `<button data-go="O8:${k}" ${k === t ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav>${body[t]()}`); },
    mount: (root) => { const i = P.$('#sk', root); if (i) i.oninput = () => { P.$('#skl').innerHTML = list(i.value); }; } };
  P.forms.invite = (f) => { const i = P.$('input', f); if (!i.value.includes('@')) return i.focus(); P.toast('In the product this sends the invitation.'); i.value = ''; };
  P.acts.word = (el) => { words = words.filter(([w]) => w !== el.dataset.w); if (el.dataset.add) extra = [...extra, el.dataset.w]; P.render(true); P.toast(el.dataset.add ? `${el.dataset.w} added. It counts from the next run.` : `${el.dataset.w} skipped`); };
  P.acts.addSkill = () => P.toast('In the product this adds an empty row to type in.');
})();
