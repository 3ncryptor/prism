// The prototype bar. It is not part of the design.
(function () {
  const DIRS = {
    register: ['Register', 'A college register: a book serif, ruled lines, and dots set in tens so you can count them.'],
    bench: ['Bench', 'An instrument: small type, neutral greys and tight square marks, to fit the most on one screen.'],
    courtyard: ['Courtyard', 'Roomy and warm: larger type, space instead of lines, big round dots. Easy to read between meetings.'],
  };
  const GROUPS = [['Before signing in', /^A/], ['Officer', /^O/], ['Officer: Insights', /^I/], ['Student', /^S/]];
  const ORDER = 'A1 A2 A3 A4 A5 A6 A7 O0 O1 O2 O3 O4 O5 O6 O11 O9 O10 I1 I2 I3 I4 I5 O7 O8 S1 S2 S3 S4'.split(' ');
  P.framed = new URLSearchParams(location.search).has('frame');
  let phone = false, open = false;
  const seg = (name, act, list, on) => `<div class="pseg" role="group" aria-label="${name}">${list.map(([k, t]) => `<button data-act="${act}" data-v="${k}" aria-pressed="${k === on}">${t}</button>`).join('')}</div>`;
  P.protoBar = () => {
    const el = P.$('#proto'); if (P.framed) { el.hidden = true; return; }
    el.innerHTML = `<div class="prow"><strong>Prototype</strong>
      <span class="pscreen"><button data-act="pstep" data-v="-1" aria-label="Previous screen">←</button><select id="pgo" aria-label="Go to screen">${GROUPS.map(([g, re]) => `<optgroup label="${g}">${ORDER.filter((id) => re.test(id)).map((id) => `<option value="${id}" ${id === P.id ? 'selected' : ''}>${id} ${P.screens[id].title}</option>`).join('')}</optgroup>`).join('')}</select><button data-act="pstep" data-v="1" aria-label="Next screen">→</button></span>
      <button class="pmore" data-act="pmore" aria-expanded="${open}">Options</button>
      <span class="popts ${open ? 'open' : ''}">
        ${seg('Signed in as', 'prole', [['officer', 'Officer'], ['student', 'Student']], P.role)}
        ${seg('Direction', 'pdir', Object.entries(DIRS).map(([k, v]) => [k, v[0]]), P.dir)}
        ${seg('Theme', 'pmode', [['light', 'Light'], ['dark', 'Dark']], P.mode)}
        <label>State <select id="pstate" ${P.hasStates(P.id) ? '' : 'disabled'}>${['ready', 'empty', 'loading', 'error'].map((s) => `<option ${s === P.state ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <button data-act="pphone" aria-pressed="${phone}">390 px</button><button data-act="pnotes">Notes</button></span></div>
      <p><b>${DIRS[P.dir][0]}.</b> ${DIRS[P.dir][1]} <span>All people, companies and numbers are made up.</span></p>`;
    P.$('#pgo').onchange = (e) => { P.state = 'ready'; P.nav(e.target.value); };
    P.$('#pstate').onchange = (e) => { P.state = e.target.value; P.nav(P.id + (P.param ? ':' + P.param : '')); };
    document.documentElement.style.setProperty('--proto-h', getComputedStyle(el).position === 'sticky' ? el.offsetHeight + 'px' : '0px');
  };
  P.phoneView = () => {
    if (!phone) return false;
    P.$('#app').innerHTML = `<div class="phone"><iframe title="This screen at 390 pixels wide" src="index.html?frame=1${location.hash}"></iframe></div>`;
    return true;
  };
  addEventListener('message', (e) => { // the phone preview tells the bar which screen it is on
    if (!phone || typeof e.data !== 'string' || !/^#[A-Z]\d+/.test(e.data) || e.source !== P.$('.phone iframe')?.contentWindow) return;
    history.replaceState(null, '', e.data); P.read(); P.protoBar();
  });
  const again = () => P.nav(P.id + (P.param ? ':' + P.param : ''));
  Object.assign(P.acts, {
    pstep: (el) => { const i = ORDER.indexOf(P.id); P.state = 'ready'; P.nav(ORDER[(i + +el.dataset.v + ORDER.length) % ORDER.length]); },
    prole: (el) => { P.role = el.dataset.v; P.state = 'ready'; P.nav(P.role === 'student' ? 'S1' : 'O0'); },
    pdir: (el) => { P.dir = el.dataset.v; again(); P.$(`[data-act=pdir][data-v=${P.dir}]`)?.focus(); }, pmode: (el) => { P.mode = el.dataset.v; again(); P.$(`[data-act=pmode][data-v=${P.mode}]`)?.focus(); },
    pphone: () => { phone = !phone; P.show(); }, pmore: () => { open = !open; P.protoBar(); P.$('.pmore').focus(); },
    pnotes: () => P.drawer('Notes on this prototype', `<div class="pnotes">
      <h3>What is real here</h3><p>The numbers come from section 8 of the build plan. Only student names were added. When a figure has no names behind it in the plan, the number opens a short message.</p>
      <h3>Keys</h3><p>J and K move, Enter opens, S shortlists, C compares, / searches, Cmd K goes anywhere, Esc closes.</p></div>`),
  });
})();
