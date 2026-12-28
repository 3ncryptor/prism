// S1 to S4. One column, plain words, no scores and no other students.
(function () {
  const NAV = [['S1', 'My resumes'], ['S2', 'My facts'], ['S3', 'My results']];
  P.studentShell = (active, body) => `<header class="stop"><span class="brand">${P.logo}Prism</span><nav class="tabs" aria-label="Main">${NAV.map(([k, t]) => `<button data-go="${k}" ${k === active ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav><button class="link" data-go="A7">Account</button></header><main class="smain" id="main">${body}</main>`;
  let resumes = [['SDE', 'order_app.pdf, updated 3 weeks ago', 'ok'], ['AI', 'ai_resume.pdf, uploaded just now', 'reading']];
  let form = false, available = true;
  P.screens.S1 = { title: 'My resumes', role: 'student', render: () => P.studentShell('S1', `
    ${P.head('My resumes', { sub: `${P.plural(resumes.length, 'resume')}. Companies can be shown ${resumes.length === 2 ? 'both' : resumes.length > 2 ? 'any of them' : 'it'}.` })}
    <ul class="srows">${resumes.map(([role, file, st], i) => `<li><div><h2>${role}</h2><p class="muted">${file}</p>${i === 0 ? `<p style="margin-top:6px">2 skills have no proof yet. ${P.go('S4', 'See which')}</p>` : ''}</div><div class="right">${st === 'ok' ? P.st('ok', 'ok', 'In use') : P.st('mute', 'wait', 'Reading, 20 s')}${i === 0 ? `<p style="margin-top:8px">${P.go('S4', 'Open', 'btn')}</p>` : ''}</div></li>`).join('')}</ul>
    ${form ? `<form data-form="upload" class="up"><h2>Upload a resume</h2><label class="field"><span>PDF with real text, up to 4 MB</span><input type="file" accept="application/pdf"></label>
      <label class="field"><span>Role</span><select>${['SDE', 'AI', 'DATA', 'PRODUCT'].map((r) => `<option>${r}</option>`).join('')}</select><span class="hint">Prism suggests one after reading the file.</span></label><p class="err" role="alert" hidden></p><p class="filters"><button class="btn fill">Upload</button><button type="button" class="link" data-act="upForm">Cancel</button></p></form>`
    : '<p style="margin-top:22px"><button class="btn fill" data-act="upForm">Upload a resume</button></p><p class="hint">PDF with real text, up to 4 MB</p>'}`) };
  P.screens.S4 = { title: 'One resume', role: 'student', render: () => P.studentShell('S1', `
    ${P.head(P.crumb('S1', 'My resumes', 'SDE'), { sub: 'This is what Prism read.' })}
    <section class="block"><h2>Shown in your work</h2><p style="margin-top:6px">${P.st('ok', 'ok', '<strong>React, Node.js, SQL</strong>')}</p><p class="muted">Canteen app</p></section>
    <section class="block"><h2>Listed, but no proof</h2><p style="margin-top:6px">${P.st('warn', 'half', '<strong>Docker, Kubernetes</strong>')}</p><p>Add where you used them, or companies may not count them.</p></section>
    <p class="block"><button class="btn fill" data-go="S1" data-then="upload">Replace</button> <button class="btn" data-act="stopUse">Stop using</button></p>
    <p style="margin-top:18px">Read wrongly? <button class="link" data-act="report">Report it</button></p><div id="rep"></div>`) };
  P.screens.S2 = { title: 'My facts', role: 'student', render: () => P.studentShell('S2', `
    ${P.head('My facts')}
    <dl class="facts"><dt>Branch</dt><dd>CSE</dd><dt>Graduating</dt><dd>2028</dd></dl>
    <form data-form="facts" novalidate><label class="field"><span>CGPA</span><input type="text" inputmode="decimal" id="cg" value="8.4" style="max-width:120px"><span class="hint">Missing CGPA means "unknown", not zero.</span></label>
      <label class="field"><span>Phone</span><input type="text" inputmode="tel" style="max-width:260px"></label>
      <label class="check"><input type="checkbox" ${available ? 'checked' : ''} id="av"> <span>I'm available for placement<br><span class="hint">Turn this off to be left out of new jobs.</span></span></label>
      <p class="err" role="alert" hidden></p><button class="btn fill" style="margin-top:18px">Save facts</button></form>`) };
  P.screens.S3 = { title: 'My results', role: 'student', render: () => P.studentShell('S3', `
    ${P.head('My results')}
    <section class="result"><h2>Acme, AI Engineer Intern</h2><p>${P.st('ok', 'ok', 'Good match')}</p>
      <dl class="facts"><dt>Shown</dt><dd>Python, FastAPI</dd><dt>Not clear</dt><dd>Docker<br><span class="muted">You listed it. Add where you used it.</span> ${P.go('S1', 'Update my resume')}</dd></dl></section>
    <section class="result"><h2>Helio, SDE 1</h2><p>${P.st('mute', 'none', 'Not eligible')}</p><p>Needs CGPA 8.5 or more</p></section>`) };
  const err = (f, text) => { const e = P.$('.err', f); e.textContent = text; e.hidden = false; };
  P.forms.facts = (f) => { const v = P.$('#cg').value.trim(); if (v && !(+v >= 0 && +v <= 10)) { P.$('#cg').setAttribute('aria-invalid', 'true'); P.$('#cg').focus(); return err(f, 'CGPA is a number from 0 to 10.'); } available = P.$('#av').checked; P.toast(v ? 'Facts saved' : 'Saved. Your CGPA is unknown until you add it.'); };
  P.forms.upload = (f) => { const file = P.$('input', f).files[0]; if (!file) return err(f, 'Choose a PDF first.'); if (!/\.pdf$/i.test(file.name)) return err(f, 'That is not a PDF. Export your resume as a PDF and try again.'); if (file.size > 4e6) return err(f, 'That file is over 4 MB. Export a smaller one.'); resumes = [...resumes, [P.$('select', f).value, P.esc(file.name) + ', uploaded just now', 'reading']]; form = false; P.render(true); P.toast('Added to this prototype only. The file stayed on your computer.'); };
  Object.assign(P.acts, {
    upForm: () => { form = !form; P.render(true); if (form) P.$('.up input').focus(); },
    stopUse: () => P.toast('In the product, companies stop being shown this resume.'),
    report: () => { P.$('#rep').innerHTML = '<form data-form="report"><label class="field"><span>What did Prism get wrong?</span><textarea rows="3" style="width:100%"></textarea></label><button class="btn" style="margin-top:8px">Send report</button></form>'; P.$('#rep textarea').focus(); },
  });
  P.forms.report = () => { P.$('#rep').innerHTML = `<p style="margin-top:8px">${P.st('ok', 'ok', 'Thanks. Your placement officer will see this.')}</p>`; };
})();
