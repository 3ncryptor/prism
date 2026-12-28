// Small helpers used by every screen
P.$ = (sel, root = document) => root.querySelector(sel);
P.$$ = (sel, root = document) => [...root.querySelectorAll(sel)];
P.esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Dots within a step are in no particular order. Sorted by branch, a drag would always "find" a branch.
P.mixed = (s) => (s.i * 211) % 503;
P.plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
P.css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const ICONS = {
  ok: '<path d="M2 6.5 4.8 9.3 10 3.2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  half: '<circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor"/>',
  none: '<circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  warn: '<path d="M6 1.2 11.3 10.8H.7z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M6 4.6v3M6 8.6v1" stroke="currentColor" stroke-width="1.4"/>',
  bad: '<path d="m2.5 2.5 7 7m0-7-7 7" stroke="currentColor" stroke-width="1.8"/>',
  wait: '<circle cx="6" cy="6" r="4.8" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 3.2V6l2 1.3" fill="none" stroke="currentColor" stroke-width="1.4"/>',
};
P.icon = (name) => `<svg viewBox="0 0 12 12" aria-hidden="true">${ICONS[name]}</svg>`;
// Status is always an icon and a word
P.st = (kind, icon, word) => `<span class="st ${kind}">${P.icon(icon)}<span>${word}</span></span>`;
P.mark = {
  used: (more = '') => P.st('ok', 'ok', 'Used' + more),
  listed: () => P.st('warn', 'half', 'Only listed'),
  none: () => P.st('mute', 'none', 'Not shown'),
};
P.sure = (level) => ({ High: P.st('ok', 'ok', 'High'), Medium: P.st('warn', 'half', 'Medium') }[level] || '');

// A number that opens its students
P.num = (n, spec, label) => `<button class="count" data-list="${spec}" aria-label="${label || n}, open the list">${n}</button>`;
// A number the plan states without saying who is behind it
P.gap = (n, what) => `<button class="count" data-gap="${P.esc(what)}">${n}</button>`;
P.go = (screen, text, cls = 'link') => `<button class="${cls}" data-go="${screen}">${text}</button>`;
P.student = (name) => { const s = P.byName(name); return s ? `<button class="open" data-go="O10:${s.i}">${name}</button>` : name; };

P.logo = '<svg width="17" height="17" viewBox="0 0 17 17" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="2"/><circle cx="8.5" cy="3" r="2"/><circle cx="14" cy="3" r="2"/><circle cx="3" cy="8.5" r="2"/><circle cx="8.5" cy="8.5" r="2"/><circle cx="3" cy="14" r="2"/></g><g fill="none" stroke="currentColor"><circle cx="14" cy="8.5" r="1.6"/><circle cx="8.5" cy="14" r="1.6"/><circle cx="14" cy="14" r="1.6"/></g></svg>';

P.table = (head, rows, cls = '') => `<div class="tw"><table class="${cls}"><thead><tr>${head.map((h) => (typeof h === 'string' ? `<th scope="col">${h}</th>` : `<th scope="col" class="${h.c || ''}">${h.t}</th>`)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
P.twin = (head, rows, label = 'Show as a table') => `<details class="twin"><summary>${label}</summary>${P.table(head, rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'n' : ''}">${c}</td>`).join('')}</tr>`))}</details>`;

const NAV = [['O0', 'Today'], ['O1', 'Companies'], ['O9', 'Students'], ['I1', 'Insights'], ['O7', 'Quality', 1], ['O8', 'Settings']];
P.officer = (active, body, panel = '') => `
  <div class="mobilebar"><span class="brand">${P.logo}Prism</span><button class="btn" data-act="menu" aria-expanded="false" aria-controls="side">Menu</button></div>
  <div class="shell">
    <div class="side" id="side"><div class="side-in">
      <span class="brand">${P.logo}Prism</span>
      <nav class="nav" aria-label="Main">${NAV.map(([id, label, up]) => `<button data-go="${id}" class="${up ? 'up' : ''}" ${id === active ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</nav>
    </div></div>
    <main class="main" id="main">${panel ? `<div class="withpanel"><div>${body}</div>${panel}</div>` : body}</main>
  </div>`;

P.head = (title, { sub = '', tools = '' } = {}) => `<div class="top"><div><h1 tabindex="-1">${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${tools ? `<div class="right-tools">${tools}</div>` : ''}</div>`;
P.crumb = (go, parent, here) => `<span class="crumb"><button data-go="${go}">${parent}</button> /</span> ${here}`;

const INSIGHTS = [['I1', 'Season'], ['I2', 'Left behind'], ['I3', 'Skills'], ['I4', 'Outcomes'], ['I5', 'Explore']];
P.insights = (id, body, filters) => P.officer('I1', `
  ${P.head('Insights')}
  <nav class="tabs" aria-label="Insights">${INSIGHTS.map(([k, t]) => `<button data-go="${k}" ${k === id ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>
  ${filters === false ? '' : `<div class="filters">${filters || P.filters()}</div>`}
  ${body}`);
const only = (label, all, rest) => `<select aria-label="${label}"><option>${all}</option>${rest.map((r) => `<option disabled>${r} (no figures in the plan)</option>`).join('')}</select>`;
P.filters = (branch) => `<span>2028 season</span>${branch || only('Branch', 'All branches', P.plan.branches)}${only('Role', 'All roles', ['AI', 'SDE', 'DATA', 'PRODUCT'])}${only('Company', 'All companies', ['Acme', 'Northwind', 'Helio'])}`;
