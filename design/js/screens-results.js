// O4 Results and O6 Ask panel
(function () {
  const A = P.plan.acme;
  P.shortlist = new Set(['Sara Khan', 'Kabir Sethi', 'Arjun Nair', 'Zoya Ali']);
  let group = 'g1', open = null, cur = 0, ticked = new Set(), compare = false, settled = [], asked = null;

  const names = () => (group === 'g1' ? P.strong : P.query('fate:' + group).list.sort((a, b) => (b.cgpa == null) - (a.cgpa == null))).filter((s) => !settled.includes(s));
  const info = (s) => { const r = A.strong.find((x) => x[0] === s.name); return r ? { role: r[1], sure: r[2], proof: r[3] } : { role: '', sure: '', proof: '' }; };
  const plus = (s) => (P.shortlist.has(s.name) ? '<span class="st ok" title="On the shortlist">' + P.icon('ok') + '<span class="sr">On the shortlist</span></span>' : '');

  const strip = () => `<div class="groups">
    <div class="glabels">${A.groups.map((g) => `<button data-act="group" data-g="${g.key}" aria-pressed="${g.key === group}"><i class="key k-${g.key}"></i>${g.label} <b class="num">${g.key === 'look' ? 9 - settled.length : g.n}</b></button>`).join('')}</div>
    <div id="gfield"></div></div>`;
  const mountStrip = (root) => {
    const f = P.$('#gfield', root); if (!f) return;
    const elig = A.groups.slice(0, 5).flatMap((g) => (g.key === 'g1' ? P.strong : P.query('fate:' + g.key).list).map((s) => ({ s, k: g.key })));
    const rest = ['cgpa', 'branch', 'both'].flatMap((k) => P.query('fate:' + k).list.map((s) => ({ s, k: 'ne' })));
    f.innerHTML = P.dots({ items: elig, always: true, fit: true, scale: 1.7, label: '71 eligible students by group', tip: (x) => P.fateName(x.k), hi: null, pick: (x) => { group = x.k; open = x.k === 'look' ? null : x.s; P.render(true); } })
      + `<div class="ne">${P.dots({ items: rest, label: '391 students who are not eligible', scale: 0.72, tip: (x) => 'Not eligible: ' + P.fateName(x.s.fate) })}</div>`;
    P.mountDots(f);
  };

  const list = () => {
    const all = names(), head = all.filter((s) => info(s).role), tail = all.filter((s) => !info(s).role);
    const label = A.groups.find((g) => g.key === group).label;
    const rows = head.map((s, i) => { const x = info(s); return `<tr data-row="${i}" data-s="${s.i}" aria-selected="${i === cur}">
      <td class="n idx">${i + 1}</td><td><input type="checkbox" data-tick="${s.name}" aria-label="Compare ${s.name}" ${ticked.has(s.name) ? 'checked' : ''}></td>
      <td><button class="open" data-act="openStudent" data-i="${i}">${s.name}</button> ${plus(s)}${s.name === 'Meera Joshi' ? ' <span class="muted small">new</span>' : ''}</td><td data-l="Resume">${x.role}</td><td class="num" data-l="Core">2 of 2</td><td>${P.sure(x.sure)}</td><td class="wide muted proof">"${x.proof}"</td></tr>`; });
    const others = tail.length ? `<h3 class="rgroup">${head.length ? `${tail.length} more ${label}, 2 of 2 core` : `${label}: ${tail.length}`}</h3>
      <ul class="namegrid">${tail.map((s, i) => `<li data-row="${head.length + i}" data-s="${s.i}" class="${head.length + i === cur ? 'rowsel' : ''}"><button class="open" data-act="openStudent" data-i="${head.length + i}">${s.name}</button> ${plus(s)}</li>`).join('')}</ul>` : '';
    const next = { g1: ['g2', 'Show Good, 22'], g2: ['g3', 'Show Partial, 19'], g3: ['g4', 'Show Few, 7'] }[group];
    return `${head.length ? `<div class="block">${P.table([{ t: '', c: 'idx' }, '<span class="sr">Compare</span>', 'Student', 'Resume', 'Core', 'Confidence', 'Best proof'], rows, 'stack results')}</div>` : ''}${others}
      <p class="headrow" style="margin-top:16px"><span class="muted">${group === 'ne' ? '' : `${all.length} ${label} shown`}</span>${next ? `<button class="btn" data-act="group" data-g="${next[0]}">${next[1]}</button>` : ''}</p>
      <p class="keys"><span><kbd>J</kbd> <kbd>K</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>S</kbd> shortlist</span><span><kbd>C</kbd> compare ticked</span><span><kbd>/</kbd> search</span></p>`;
  };

  const REQ = [
    ['Building LLM apps', 'core', P.mark.used(', with a result'), '"Fine-tuned a support model, 31% fewer tickets"', 'Project: HelpDesk'],
    ['FastAPI or Django', 'core', P.mark.used(), '"Served it with FastAPI"', 'Project: HelpDesk'],
    ['SQL', 'must', P.mark.used(), '"Wrote the reporting queries"', 'Job: 2 months'],
    ['Docker', 'must', P.mark.listed(), '"Python, Docker, Git"', 'Skills list'],
  ];
  const quote = (q, src) => `<button class="q" data-act="pdf" data-q="${P.esc(q)}">${q}</button> <span class="muted small">${src}</span>`;
  const proof = (s) => {
    const x = info(s), pos = names().indexOf(s) + 1, on = P.shortlist.has(s.name), sara = s.name === 'Sara Khan';
    const word = P.fateName(s.fate);
    return `<article class="proofs1" aria-label="${s.name}">
      <div class="headrow"><div><h2 tabindex="-1" id="who">${s.name}</h2><p class="muted">${s.branch}, CGPA ${s.cgpaText}, 2028</p></div>
        <button class="btn ${on ? '' : 'fill'}" data-act="short" data-name="${s.name}">${on ? 'Remove from shortlist' : 'Add to shortlist'}</button></div>
      <p><strong>${word}${sara ? ', 81' : ''}</strong>${group === 'g1' ? `, position ${pos}` : ''}${x.sure ? `, ${x.sure.toLowerCase()} confidence` : ''}</p>
      ${sara ? `<p class="muted">Used the AI resume. It beat SDE by 12. <button class="link" data-act="pdf" data-q="">Open resume</button></p>
        <dl class="marks">${REQ.map(([n, need, mark, q, src]) => `<dt><span>${n} <span class="muted small">${need}</span></span>${mark}</dt><dd>${quote(q, src)}</dd>`).join('')}
        <dt><span>Kubernetes, React, Open source work <span class="muted small">nice</span></span>${P.mark.none()}</dt></dl>
        <p style="margin-top:14px"><strong>Medium confidence:</strong> Docker is unclear.</p><p>Ask: "Where have you used Docker?" <button class="link" data-act="copyQ">Copy</button></p>`
      : `${x.proof ? `<dl class="marks"><dt><span>Best proof</span>${P.mark.used()}</dt><dd>${quote('"' + x.proof + '"', 'Resume')}</dd></dl>` : ''}
        <p class="note">Every requirement is listed here with its quote. The plan writes this out for ${s.name === 'Sara Khan' ? 'Sara' : `<button class="link" data-act="sara">Sara Khan</button>`}.</p>
        <p style="margin-top:10px">${P.go('O10:' + s.i, 'See the whole season for ' + s.name)}</p>`}
    </article>`;
  };
  const split = () => `<div class="split block"><div class="narrow"><button class="link" data-act="backList">Back to the full list</button>
      <ol>${names().map((s, i) => `<li data-row="${i}" data-s="${s.i}" class="${s === open ? 'rowsel' : ''}"><button data-act="openStudent" data-i="${i}" ${s === open ? 'aria-current="true"' : ''}><span class="n">${i + 1}</span><span>${s.name} ${plus(s)}</span><span class="muted num">${group === 'g1' ? '2 of 2' : ''}</span></button></li>`).join('')}</ol></div>${proof(open)}</div>`;

  const WHY = (s) => (s.cgpa == null ? ['CGPA unknown', ['It meets the cutoff', 'It does not', 'Ask the student']] : ['Hidden text found', ['Read it without the hidden text', 'Ask for a new resume']]);
  const queue = () => {
    const left = names(); if (!left.length) return `<div class="state"><h2>All 9 are settled</h2><p>Results now include them.</p><button class="btn" data-act="group" data-g="g1">Back to Strong</button></div>`;
    const s = left[0], [why, answers] = WHY(s);
    return `<section class="block queue"><p class="muted" role="status">${settled.length + 1} of 9</p><h2 tabindex="-1" id="who">${s.name}: ${why}</h2><p class="muted">${s.branch}, 2028. ${why === 'CGPA unknown' ? 'The cutoff is 8.0. Unknown is never a fail.' : 'Some text in this PDF is the same colour as the page.'}</p>
      <p class="filters">${answers.map((a) => `<button class="btn" data-act="settle">${a}</button>`).join('')}<button class="link" data-act="settle" data-skip="1">Leave for later</button></p></section>`;
  };
  const outside = () => `<div class="block">${P.table(['Not eligible because of', { t: 'Students', c: 'n' }], [['CGPA only', 'cgpa', 343], ['Branch only', 'branch', 6], ['CGPA and branch', 'both', 42]].map((r) => `<tr><td>${r[0]}</td><td class="n">${P.num(r[2], 'fate:' + r[1])}</td></tr>`))}<p style="margin-top:12px">${P.go('O11', 'See what would change it')}</p></div>`;
  const comparing = () => {
    const c = [...ticked].map(P.byName), facts = [['Resume used', (x) => x.role], ['Confidence', (x) => x.sure], ['Core requirements', () => '2 of 2'], ['Best proof', (x) => '"' + x.proof + '"']];
    const rows = facts.map(([n, f]) => ({ n, v: c.map((s) => f(info(s))) })).map((r) => ({ ...r, same: r.v.every((v) => v === r.v[0]) })).sort((a, b) => a.same - b.same);
    return `<section class="block"><div class="headrow"><h2>Compare</h2><button class="btn" data-act="compare">Back to the list</button></div>
      ${P.table(['', ...c.map((s) => s.name)], rows.map((r) => `<tr><th scope="row">${r.n}${r.same ? ' <span class="muted small">same</span>' : ''}</th>${r.v.map((v) => `<td>${v}</td>`).join('')}</tr>`))}<p class="note">Rows that differ come first.</p></section>`;
  };

  const body = () => {
    const mid = compare ? comparing() : open ? split() : group === 'look' ? queue() : group === 'ne' ? outside() : list();
    return `${P.job('O4', 'Acme', 'AI Engineer Intern', 'All 71 read, 3 new since Monday')}${open ? '' : strip()}${mid}`;
  };
  const enter = (param) => { if (param === 'look') { group = 'look'; open = null; compare = false; } if (param === 'sara') { group = 'g1'; open = P.byName('Sara Khan'); } };
  P.screens.O4 = { title: 'Acme: Results', role: 'officer', enter, render: () => P.officer('O1', body()), mount: (root) => {
    mountStrip(root);
    P.$$('[data-tick]', root).forEach((c) => { c.onchange = () => { if (c.checked && ticked.size >= 3) { c.checked = false; return P.toast('Compare up to three students'); } ticked[c.checked ? 'add' : 'delete'](c.dataset.tick); }; });
  }, keys: (k) => {
    if (compare || group === 'look' || group === 'ne') return k === 'c' && compare ? P.acts.compare() : undefined;
    const all = names();
    if (k === 'j' || k === 'k') {
      cur = Math.max(0, Math.min(all.length - 1, (open ? all.indexOf(open) : cur) + (k === 'j' ? 1 : -1)));
      if (open) { open = all[cur]; return P.render(true); }
      P.$$('[data-row]').forEach((r) => { const on = +r.dataset.row === cur; if (r.tagName === 'TR') r.setAttribute('aria-selected', on); else r.classList.toggle('rowsel', on); if (on) r.scrollIntoView({ block: 'nearest' }); });
      P.$('#live').textContent = all[cur].name;
    }
    if (k === 'Enter') { open = all[cur]; P.render(true); }
    if (k === 's') P.acts.short({ dataset: { name: (open || all[cur]).name } });
    if (k === 'c') P.acts.compare();
    if (k === 'Escape' && open) P.acts.backList();
  } };

  // O6
  const TRY = ['What if Docker becomes good to have?', 'Why is Asha above Dev?'];
  const start = { q: "Who has shipped something with RAG but doesn't list it as a skill?", a: `<p>Three students show it in a project:</p><ul>${[['Meera Joshi', 'Search over 2,000 lectures'], ['Rohan Das', 'Answers from hostel rules'], ['Nila Varma', 'Chat with lab manuals']].map(([n, q]) => `<li>${n}<br>${`<button class="q" data-act="pdf" data-q="&quot;${q}&quot;">"${q}"</button>`}</li>`).join('')}</ul><details class="small"><summary class="muted">Checked 71 eligible students in 2 steps</summary><p class="muted">1. Searched the resumes for RAG. 2. Left out those who list it as a skill.</p></details>` };
  const answer = (q) => {
    const t = q.toLowerCase();
    if (t.includes('docker') && (t.includes('good') || t.includes('nice') || t.includes('what if'))) return `<p>8 more students would be good matches. No one new becomes eligible.</p><p><button class="btn" data-act="tryDocker">Open this change in the checklist</button></p><p class="muted small">Nothing changes until you approve it.</p>`;
    if (t.includes('asha') && t.includes('dev')) return `<p>Both have 2 of 2 core requirements and high confidence. Asha's proof is "Built a RAG chatbot used...", Dev's is "Deployed an LLM service...".</p><p><button class="btn" data-act="cmpAD">Compare them</button></p>`;
    if (t.includes('rag')) return start.a;
    return '<p>Nothing in these resumes answers that. This prototype knows the three questions drawn in the plan.</p>';
  };
  const panel = () => { const x = asked || start; return `<aside class="ask" aria-label="Ask about this job"><div class="headrow"><h2>Ask about this job</h2><button class="btn" data-go="O4">Close</button></div>
    <p class="you">${P.esc(x.q)}</p><div class="said" id="said" aria-live="polite">${x.a}</div>
    <p class="muted small">Try</p>${TRY.map((t) => `<p><button class="link" data-act="ask" data-q="${t}">${t}</button></p>`).join('')}
    <form data-form="ask" class="askform"><input type="text" aria-label="Ask about these students" placeholder="Ask about these students"><button class="btn">Send</button></form>
    <p class="note">Answers use this job's resumes only. 41 questions left today.</p></aside>`; };
  P.screens.O6 = { title: 'Acme: Ask panel', role: 'officer', render: () => P.officer('O1', body(), panel()), mount: P.screens.O4.mount, keys: P.screens.O4.keys };
  const ask = (q) => { asked = { q, a: '<p class="muted">Searching resumes...</p>' }; P.render(true); setTimeout(() => { asked = { q, a: answer(q) }; if (P.id === 'O6') P.render(true); }, 700); };
  P.forms.ask = (f) => { const v = P.$('input', f).value.trim(); if (v) ask(v); };

  Object.assign(P.acts, {
    ask: (el) => ask(el.dataset.q),
    tryDocker: () => { P.setDockerNice(true); P.nav('O3'); P.toast('Docker is now good to have, in the draft only'); },
    cmpAD: () => { ticked = new Set(['Asha Rao', 'Dev Malhotra']); compare = true; group = 'g1'; open = null; P.nav('O4'); },
    group: (el) => { group = el.dataset.g; open = null; compare = false; cur = 0; P.render(true); },
    openStudent: (el) => { cur = +el.dataset.i; open = names()[cur]; P.render(true); if (innerWidth < 881) P.$('#who').focus(); },
    backList: () => { open = null; P.render(true); },
    sara: () => { open = P.byName('Sara Khan'); P.render(true); },
    compare: () => { if (!compare && ticked.size < 2) return P.toast('Tick two or three students first'); compare = !compare; open = null; P.render(true); },
    short: (el) => { const n = el.dataset.name, on = P.shortlist.has(n); P.shortlist = new Set([...P.shortlist].filter((x) => x !== n).concat(on ? [] : [n])); P.render(true); P.toast(`${n} ${on ? 'removed from' : 'added to'} the shortlist`); },
    settle: (el) => { if (el.dataset.skip) return P.acts.group({ dataset: { g: 'g1' } }); settled = [...settled, names()[0]]; P.render(true); P.$('#who')?.focus(); },
    copyQ: () => P.copy('Where have you used Docker?', 'Question copied'),
    pdf: (el) => {
      const q = el.dataset.q, line = (t) => `<p class="${q && q.includes(t) ? 'hit' : ''}">${t}</p>`;
      const known = ['Fine-tuned a support model, 31% fewer tickets', 'Served it with FastAPI', 'Wrote the reporting queries', 'Python, Docker, Git'].some((t) => q.includes(t)) || !q;
      P.drawer(known ? "Sara Khan's AI resume" : 'Resume', `<div class="page">${known ? `<h3>Projects</h3><p><strong>HelpDesk</strong></p>${line('Fine-tuned a support model, 31% fewer tickets')}${line('Served it with FastAPI')}<h3>Work</h3><p><strong>2 months</strong></p>${line('Wrote the reporting queries')}<h3>Skills</h3>${line('Python, Docker, Git')}` : `<p class="hit">${P.esc(q.replace(/^"|"$/g, ''))}</p>`}</div><p class="note">In the product the PDF opens here, scrolled to the marked line.</p>`);
    },
  });
})();
