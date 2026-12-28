// O3 Checklist: the effect sits beside the rule
(function () {
  const A = P.plan.acme;
  let cutoff = '8.0', me = false, approved = false, picked = 1;
  const reqs = [
    { name: 'Building LLM apps', need: 'Must', core: true }, { name: 'FastAPI or Django', need: 'Must', core: true, any: true },
    { name: 'SQL', need: 'Must' }, { name: 'Docker', need: 'Must' }, { name: 'Kubernetes', need: 'Nice' }, { name: 'React', need: 'Nice' }, { name: 'Open source work', need: 'Nice' },
  ];
  P.job = (tab, company, role, status) => {
    const lumen = company === 'Lumen';
    const tabs = [['O3', 'Checklist'], ['O4', 'Results'], ['O5:acme', `Shortlist ${lumen ? 12 : P.shortlist.size}`], ['O11', 'Why']];
    return `${P.head(P.crumb(lumen ? 'O1' : 'O2', company, role), { tools: lumen ? '' : `<button class="btn" data-go="${P.id === 'O6' ? 'O4' : 'O6'}" aria-pressed="${P.id === 'O6'}">Ask</button>` })}
    <div class="tabrow"><nav class="tabs" aria-label="Job">${tabs.map(([k, t]) => `<button ${lumen && k !== 'O5:acme' ? 'data-act="lumenTab"' : `data-go="${lumen ? 'O5' : k}"`} ${k.startsWith(tab) ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav><span class="status muted">${status || ''}</span></div>`;
  };
  P.acts.lumenTab = () => P.toast('The plan draws this tab for Acme only. Open Acme from Companies.');

  const row = (r) => { const i = reqs.indexOf(r); return `<li class="${i === picked ? 'rowsel' : ''}">
    <button class="req" data-act="pickReq" data-i="${i}" aria-pressed="${i === picked}">${r.name}${r.any ? ' <span class="muted small">any one of</span>' : ''}</button>
    <span class="moves"><button data-act="moveReq" data-i="${i}" data-d="-1" aria-label="Move ${r.name} up" ${approved ? 'disabled' : ''}>↑</button><button data-act="moveReq" data-i="${i}" data-d="1" aria-label="Move ${r.name} down" ${approved ? 'disabled' : ''}>↓</button></span>
    <select data-need="${i}" aria-label="How much ${r.name} matters" ${approved ? 'disabled' : ''}>${['Core', 'Must', 'Nice'].map((x) => `<option ${x === (r.core ? 'Core' : r.need) ? 'selected' : ''}>${x}</option>`).join('')}</select></li>`; };
  const group = (title, hint, list) => `<h3 class="rgroup">${title} <span class="muted small">${hint}</span></h3><ul class="reqs">${list.map(row).join('')}</ul>`;

  // 462 with a resume. Filled can apply; the accent dots are the ones this change lets in
  const items = () => {
    const base = P.query('eligible').list, gain75 = P.query('flag:at75').list, gain70 = P.query('flag:at70').list.filter((s) => !s.at75), extra = me ? P.query('flag:addMe').list : [];
    const inside = [...base, ...(cutoff !== '8.0' ? gain75 : []), ...(cutoff === '7.0' ? gain70 : []), ...extra], set = new Set(inside);
    return [...inside.map((s) => ({ s, k: base.includes(s) ? 'on' : 'new' })), ...P.query('stage:1').list.filter((s) => !set.has(s)).map((s) => ({ s, k: 'lost' }))];
  };
  const effect = () => {
    const c = A.cutoffs[cutoff], n = c.eligible + (me ? 6 : 0), line = (v, plus) => `<li class="${cutoff === v ? 'strong' : ''}"><button class="link" data-act="setCut" data-v="${v}">${v}</button> ${plus}</li>`;
    return `<p class="lead" role="status"><strong>${n}</strong> of ${P.num(462, 'stage:1')} with a resume can apply</p>
      <p class="muted small">${n > 71 ? `${n - 71} more than at 8.0 without ME` : 'Filled dots can apply. Rings are shut out.'}</p>`;
  };
  const losses = () => {
    const c = A.cutoffs[cutoff], only = me ? 385 : c.cgpaOnly;
    const rows = cutoff === '8.0' && !me ? [['Only CGPA stops', P.num(343, 'fate:cgpa')], ['Only branch stops', P.num(6, 'fate:branch')], ['Both stop', P.num(42, 'fate:both')]]
      : [['Only CGPA stops', only], ['Branch stops, alone or with CGPA', me ? 0 : 48]];
    return `${P.table(['Shut out', { t: 'Students', c: 'n' }], rows.map((r) => `<tr><td>${r[0]}</td><td class="n">${r[1]}</td></tr>`))}`;
  };
  P.screens.O3 = { title: 'Acme: Checklist', role: 'officer', render: () => P.officer('O1', `
    ${P.job('O3', 'Acme', 'AI Engineer Intern', approved ? P.st('ok', 'ok', 'Version 2, approved') : 'Draft 2, not approved')}
    <div class="cols block">
      <section>
        <div class="headrow"><h2>Requirements <span class="muted">${reqs.length}</span></h2><span class="muted small">Use the arrows to reorder. Up to 3 can be core</span></div>
        ${group('Core', "the job can't be done without these", reqs.filter((r) => r.core))}
        ${group('Also needed', '', reqs.filter((r) => !r.core && r.need === 'Must'))}
        ${group('Good to have', '', reqs.filter((r) => !r.core && r.need === 'Nice'))}
        ${approved ? '' : '<p style="margin-top:12px"><button class="btn" data-act="addReq">Add requirement</button></p>'}
        <div class="quote" id="jd"></div>
      </section>
      <section>
        <h2>Who can apply</h2>
        <div id="effect" style="margin-top:8px"></div>
        <div id="field" style="margin:12px 0"></div>
        <label for="cut" class="cutlab"><span>CGPA at least</span><output id="cutv" class="num"><strong></strong></output></label>
        <input id="cut" type="range" min="7" max="8" step="0.5" value="${cutoff}" ${approved ? 'disabled' : ''} list="cuts" aria-describedby="cuthelp">
        <div class="ticks num"><span>7.0<br><span class="muted small">adds 113</span></span><span>7.5<br><span class="muted small">adds 48</span></span><span>8.0<br><span class="muted small">as asked</span></span></div>
        <div class="pick" role="group" aria-label="Branch" style="margin-top:16px">${['CSE', 'IT', 'ECE'].map((b) => `<button aria-pressed="true" data-act="lockedBranch">${b}</button>`).join('')}<button id="me" data-act="toggleMe">ME</button></div>
        <p class="hint" id="cuthelp">Adding ME adds 6 at CGPA 8.0. Graduating 2028.</p>
        <p style="margin:12px 0 16px">Unknown facts: ${P.go('O4:look', '6 students', 'count')} are kept, and shown in Needs a look.</p>
        <div id="losses"></div>
      </section>
    </div>
    <div class="block foot"><p><span class="muted">Can't be checked from a resume:</span> "Quick learner", "Team player"</p>
      ${approved ? '<button class="btn fill" data-go="O4">Check all students</button>' : '<button class="btn fill" data-act="approve">Approve checklist</button>'}</div>`),
  mount: (root) => {
    const field = P.$('#field', root); let el;
    const paint = () => {
      P.$('#effect').innerHTML = effect(); P.$('#losses').innerHTML = losses(); P.$('#cutv strong').textContent = cutoff;
      const change = { items: items().map((x) => (x.k === 'new' ? { ...x, k: 'on', fresh: true } : x)), hi: cutoff !== '8.0' || me ? (x) => x.fresh : null };
      if (!el) {
        field.innerHTML = P.dots({ ...change, label: '462 students with a resume, showing who can apply', scale: 0.86, always: true, tip: (x) => (x.fresh ? 'Let in by this change' : x.k === 'on' ? 'Can apply' : 'Shut out by ' + P.fateName(x.s.fate)) });
        el = field.firstChild; P.mountDots(field);
      } else P.setDots(el, change);
      const b = P.$('#me'); b.setAttribute('aria-pressed', me); b.disabled = approved || cutoff !== '8.0';
      b.title = cutoff !== '8.0' ? 'The plan gives ME figures at CGPA 8.0 only' : '';
    };
    const slide = P.$('#cut'); slide.oninput = () => { cutoff = (+slide.value).toFixed(1); if (cutoff !== '8.0') me = false; paint(); };
    P.repaintCut = () => { slide.value = cutoff; paint(); };
    P.$('#jd').innerHTML = picked === 1 ? '<p class="muted">From the JD, for "FastAPI or Django"</p><blockquote>"hands-on with a Python web framework such as FastAPI or Django"</blockquote>' : `<p class="muted">The plan quotes the JD line for "FastAPI or Django" only. Here you would see the one for "${P.esc(reqs[picked].name)}".</p>`;
    P.$$('[data-need]', root).forEach((s) => { s.onchange = () => {
      const r = reqs[+s.dataset.need];
      if (s.value === 'Core' && reqs.filter((x) => x.core && x !== r).length >= 3) { P.toast('Up to 3 can be core. Change one of the others first.'); return P.render(true); }
      r.core = s.value === 'Core'; r.need = s.value === 'Nice' ? 'Nice' : 'Must'; P.render(true);
    }; });
    paint();
  } };
  P.setCutoff = (v, withMe) => { cutoff = v; me = !!withMe; };
  P.setDockerNice = (on) => { reqs.find((r) => r.name === 'Docker').need = on ? 'Nice' : 'Must'; };
  Object.assign(P.acts, {
    pickReq: (el) => { picked = +el.dataset.i; P.render(true); },
    moveReq: (el) => { const i = +el.dataset.i, d = +el.dataset.d, me2 = reqs[i], same = reqs.filter((r) => r.core === me2.core && r.need === me2.need), to = same[same.indexOf(me2) + d]; if (!to) return; const j = reqs.indexOf(to); [reqs[i], reqs[j]] = [reqs[j], reqs[i]]; picked = j; P.render(true); },
    toggleMe: () => { me = !me; P.repaintCut(); },
    lockedBranch: () => P.toast('Acme asked for CSE, IT and ECE. The plan has no figures without them.'),
    addReq: () => P.toast('In the product this adds an empty row to type in.'),
    approve: () => { approved = true; P.render(); P.toast('Version 2 approved. Editing later makes a new draft.'); },
  });
})();
