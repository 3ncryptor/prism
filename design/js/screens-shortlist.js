// O5 Shortlist and outcomes. O5 is Lumen after sending. O5:acme is the list before it is sent.
(function () {
  const REASONS = ['Test', 'Interview depth', 'Communication', 'Withdrew', 'Role filled', 'Other'];
  const STAGES = ['Interviewed', 'Offer, waiting', 'Offer accepted', 'Not selected'];
  const row = (name, group, now, by = '', note = '') => ({ name, group, now, by, note, on: false });
  let rows = [
    row('Aarti Menon', 'Strong', 'Offer accepted'), row('Farhan Qureshi', 'Strong', 'Offer, waiting', '', 'Has 2 offers'),
    { ...row('Gita Suresh', 'Good', 'Not selected', 'Interview depth'), on: true }, { ...row('Harsh Vora', 'Good', 'Not selected'), on: true },
    row('Ila Banerjee', 'Partial', 'Interviewed', '', 'Added by you: strong SQL'),
  ];
  let paste = false, result = '', exported = false;
  const picked = () => rows.filter((r) => r.on);
  const NOW = { 'Offer accepted': ['ok', 'ok'], 'Offer, waiting': ['warn', 'wait'], Interviewed: ['mute', 'half'], 'Not selected': ['mute', 'bad'] };
  const steps = [['Sent', 12], ['Interviewed', 7], ['Offer', 3], ['Accepted', 2]];

  const lumen = () => `${P.job('O5', 'Lumen', 'Data Analyst', 'Sent to Lumen 9 days ago')}
    <div class="stages block">${steps.map(([t, n], i) => `<div><p>${t}</p><p class="v">${P.gap(n, `${n} students, ${t.toLowerCase()}`)}</p><div class="mini" role="img" aria-label="${n} of 12">${Array.from({ length: 12 }, (_, k) => `<i class="${k < n ? 'k-on' : i && k < steps[i - 1][1] ? 'k-lost' : 'k-gone'}"></i>`).join('')}</div></div>`).join('')}</div>
    <div class="block">${P.table(['<span class="sr">Select</span>', 'Student', 'Group', 'Now', 'Stopped by', 'Note'], rows.map((r, i) => `<tr aria-selected="${r.on}"><td><input type="checkbox" data-r="${i}" ${r.on ? 'checked' : ''} aria-label="Select ${r.name}"></td><td>${P.student(r.name)}</td><td data-l="Group">${r.group}</td><td>${P.st(...NOW[r.now], r.now)}</td>
      <td class="wide">${r.now !== 'Not selected' ? '' : r.by || `<select data-reason="${i}" aria-label="Why ${r.name} was not selected"><option value="">Pick a reason</option>${REASONS.map((x) => `<option>${x}</option>`).join('')}</select>`}</td><td class="wide muted">${r.note}</td></tr>`), 'stack')}
      <p class="note">5 of 12 students. The plan draws these five.</p></div>
    ${picked().length ? `<div class="filters"><span role="status">${picked().length} selected</span>
      <select id="move" aria-label="Move to"><option value="">Move to</option>${STAGES.map((s) => `<option>${s}</option>`).join('')}</select>
      <select id="setr" aria-label="Set reason"><option value="">Set reason</option>${REASONS.map((s) => `<option>${s}</option>`).join('')}</select></div>` : ''}
    <div class="filters"><button class="btn fill" data-act="paste" aria-expanded="${paste}">Paste a result</button><button class="btn" data-act="exportList">Export again</button></div>
    ${paste ? `<form data-form="paste" class="paste"><label class="field"><span>Paste the names or emails Lumen sent</span><textarea rows="4" style="width:100%">Aarti Menon\nIla Banerjee\nR. Menon</textarea></label>
      <p class="filters"><label>They are now <select id="pst">${STAGES.map((s) => `<option>${s}</option>`).join('')}</select></label><button class="btn">Match names</button></p><div role="status">${result}</div></form>` : ''}`;

  const acme = () => {
    const list = [...P.shortlist], known = P.plan.acme.strong;
    return `${P.job('O5', 'Acme', 'AI Engineer Intern', exported ? P.st('ok', 'ok', 'Exported just now') : 'Not sent yet')}
    <p class="lead block">${P.plural(list.length, 'student')} ready to send.</p>
    ${list.length ? P.table(['Student', 'Group', 'Core', 'Confidence', 'Note', '<span class="sr">Remove</span>'], list.map((n) => { const k = known.find((x) => x[0] === n), s = P.byName(n); return `<tr><td>${P.student(n)}</td><td>${P.fateName(s.fate)}</td><td class="num" data-l="Core">${k ? '2 of 2' : ''}</td><td>${k ? P.sure(k[2]) : ''}</td><td class="wide"><input type="text" aria-label="Note about ${n}" placeholder="Add a note"></td><td class="right"><button class="link" data-act="short" data-name="${n}" aria-label="Remove ${n}">Remove</button></td></tr>`; }), 'stack') : `<p>Add students from Results. ${P.go('O4', 'Open Results')}</p>`}
    <p class="filters"><button class="btn fill" data-act="exportList" ${list.length ? '' : 'disabled'}>Export</button>${P.go('O5', 'See a list after sending: Lumen, Data Analyst')}</p>
    <p class="note">Adding someone from outside Strong and Good asks for a one-line reason.</p>`;
  };
  P.screens.O5 = { title: 'Shortlist and outcomes', role: 'officer', render: () => P.officer('O1', P.param === 'acme' ? acme() : lumen()), mount: (root) => {
    const set = (test, change) => { rows = rows.map((r, i) => (test(r, i) ? { ...r, ...change } : r)); P.render(true); };
    P.$$('[data-r]', root).forEach((c) => { c.onchange = () => set((r, i) => i === +c.dataset.r, { on: c.checked }); });
    P.$$('[data-reason]', root).forEach((c) => { c.onchange = () => set((r, i) => i === +c.dataset.reason, { by: c.value }); });
    const mv = P.$('#move', root), sr = P.$('#setr', root);
    if (mv) mv.onchange = () => { const n = picked().length; set((r) => r.on, { now: mv.value }); P.toast(`${n} moved to ${mv.value}`); };
    if (sr) sr.onchange = () => { const n = picked().filter((r) => r.now === 'Not selected').length; set((r) => r.on && r.now === 'Not selected', { by: sr.value }); P.toast(`Reason saved for ${n}`); };
  } };
  P.forms.paste = (f) => {
    const lines = P.$('textarea', f).value.split('\n').map((x) => x.trim()).filter(Boolean), to = P.$('#pst').value;
    const hit = lines.filter((l) => rows.some((r) => r.name.toLowerCase() === l.toLowerCase())), miss = lines.filter((l) => !hit.includes(l));
    rows = rows.map((r) => (hit.some((h) => h.toLowerCase() === r.name.toLowerCase()) ? { ...r, now: to, by: '' } : r));
    result = `<p>${P.st('ok', 'ok', `${hit.length} matched and marked "${to}"`)}</p>${miss.length ? `<p>${P.st('warn', 'warn', `No match for ${miss.map((m) => '"' + P.esc(m) + '"').join(', ')}. Check the spelling, or pick the student in the table.`)}</p>` : ''}`;
    P.render(true);
  };
  P.acts.paste = () => { paste = !paste; result = ''; P.render(true); if (paste) P.$('.paste textarea').focus(); };
  P.acts.exportList = () => { if (P.param === 'acme') { exported = true; P.render(true); } P.toast('The file has the same rows as this screen. The prototype does not save one.'); };
})();
