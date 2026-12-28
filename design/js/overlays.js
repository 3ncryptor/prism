// Tooltip, toast, side panel, selection bar and the go-anywhere box
P.tip = (x, y, title, text) => {
  const el = P.$('#tip'); el.replaceChildren();
  if (title) { const b = document.createElement('b'); b.textContent = title; el.append(b); }
  el.append(text || ''); el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, x + 12)) + 'px';
  el.style.top = (y - r.height - 12 < 6 ? y + 16 : y - r.height - 12) + 'px';
};
P.hideTip = () => { P.$('#tip').hidden = true; };

let toastTimer;
P.toast = (text) => { const el = P.$('#toast'); el.textContent = text; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3200); };
P.copy = (text, done) => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => P.toast(done), () => P.toast('The browser blocked copying. Select the text instead.')); };

let backTo = null;
P.drawer = (title, body) => {
  const el = P.$('#drawer'); if (el.hidden) backTo = document.activeElement;
  el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="headrow"><h2>${title}</h2><button class="btn" data-act="closeDrawer">Close</button></div>${body}`;
  el.hidden = false; el.scrollTop = 0; el.focus();
};
P.closeDrawer = () => { const el = P.$('#drawer'); if (el.hidden) return; el.hidden = true; if (backTo && backTo.isConnected) backTo.focus(); };

const PAGE = 50;
P.listDrawer = (title, list, shown = PAGE) => {
  P.lastList = { title, list };
  P.drawer(`${title}: ${list.length}`, `
    <div class="filters" style="margin:0 0 10px"><button class="btn" data-act="copyEmails">Copy ${list.length} emails</button><button class="btn" data-act="explainList">Explain</button></div>
    <ul class="names">${list.slice(0, shown).map((s) => `<li><button data-go="O10:${s.i}"><span>${s.name}</span><span class="muted small">${s.branch}, ${P.furthest(s)}</span></button></li>`).join('') || '<li>No students here.</li>'}</ul>
    ${list.length > shown ? `<p class="filters"><span class="muted">${shown} of ${list.length}</span><button class="btn" data-act="moreNames" data-n="${shown + PAGE}">Show more</button></p>` : ''}`);
};
P.explainDrawer = (list, title = 'the selection') => {
  if (!list.length || list.length === P.students.length) return P.toast('Choose some of the students, not all of them, so there is someone to compare with.');
  const { small, rows } = P.explain(list);
  P.drawer(`What do these ${list.length} have in common?`, `
    <p class="muted">${P.esc(title)}, compared with the other ${P.students.length - list.length}.</p>
    ${P.table(['Fact', { t: 'These', c: 'n' }, { t: 'Others', c: 'n' }, 'Cause?'], rows.map((r) => `<tr><td>${r.label}</td><td class="n">${small ? r.a : Math.round(r.pa * 100) + '%'}</td><td class="n">${small ? '' : Math.round(r.pb * 100) + '%'}</td><td>${P.verdict(r.verdict)}</td></tr>`))}
    <p class="note">${small ? 'Fewer than 10 students, so this shows counts and draws no conclusion.' : '"Likely" means the gap is large and hard to put down to luck. It is a pattern, not proof.'} Worked out from this prototype's 500 made-up students, using branch, CGPA and resume only.</p>`);
};

let clearSel = null;
P.selection = (list, clear) => {
  if (clearSel && clearSel !== clear) { const old = clearSel; clearSel = null; if (P.selList !== list) old(); }
  clearSel = clear; P.selList = list;
  const el = P.$('#selbar'); el.hidden = false;
  el.innerHTML = `<span role="status">${P.plural(list.length, 'student')} selected</span><button class="btn" data-act="seeThem">See them</button><button class="btn" data-act="explainThem">Explain</button><button class="link" data-act="clearSel">Clear</button>`;
};
P.clearSelection = () => { const el = P.$('#selbar'); if (el.hidden) return false; el.hidden = true; const f = clearSel; clearSel = null; if (f) f(); return true; };

Object.assign(P.acts, {
  closeDrawer: P.closeDrawer,
  moreNames: (el) => P.listDrawer(P.lastList.title, P.lastList.list, +el.dataset.n),
  copyEmails: () => P.toast(`${P.lastList.list.length} email addresses would be copied. This prototype has none.`),
  explainList: () => P.explainDrawer(P.lastList.list, P.lastList.title),
  seeThem: () => P.listDrawer('Selected students', P.selList),
  explainThem: () => P.explainDrawer(P.selList, 'Selected students'),
  clearSel: P.clearSelection,
  palette: () => P.openPalette(),
});

// Cmd K. No animation: it is opened many times a day
P.openPalette = () => {
  const box = P.$('#palette'); let at = 0, found = [];
  box.innerHTML = '<input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-label="Go to a screen or a student" placeholder="Go to a screen or a student"><ul id="pal-list" role="listbox"></ul>';
  const input = P.$('input', box), ul = P.$('ul', box);
  const places = Object.entries(P.screens).filter(([, s]) => s.role === P.role).map(([id, s]) => ({ go: id, name: s.title, kind: 'Screen' }));
  const people = P.role === 'officer' ? P.students.map((s) => ({ go: 'O10:' + s.i, name: s.name, kind: `${s.branch} student` })) : [];
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    found = [...places, ...(q ? people : [])].filter((x) => x.name.toLowerCase().includes(q)).slice(0, 9);
    at = Math.min(at, Math.max(0, found.length - 1));
    ul.innerHTML = found.map((x, i) => `<li role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === at}"><span>${x.name}</span><span class="muted small">${x.kind}</span></li>`).join('') || '<li>Nothing by that name.</li>';
    input.setAttribute('aria-activedescendant', 'pal-' + at);
  };
  const choose = (i) => { if (!found[i]) return; box.close(); P.nav(found[i].go); };
  input.oninput = () => { at = 0; paint(); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % (found.length || 1); paint(); }
    if (e.key === 'Enter') { e.preventDefault(); choose(at); }
  };
  ul.onclick = (e) => { const li = e.target.closest('[data-i]'); if (li) choose(+li.dataset.i); };
  box.onclick = (e) => { if (e.target === box) box.close(); };
  if (!box.open) box.showModal();
  paint(); input.focus();
};
