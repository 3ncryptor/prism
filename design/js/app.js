// Address, rendering, clicks and keys. Address form: #SCREEN:param/direction/theme/state
(function () {
  const root = document.documentElement;
  P.role = 'officer';
  P.read = () => {
    const [where = '', dir, mode, state] = decodeURIComponent(location.hash.slice(1)).split('/'), [id, param = ''] = where.split(':');
    const old = P.id;
    P.id = P.screens[id] ? id : 'O0'; P.param = param;
    if (['register', 'bench', 'courtyard'].includes(dir)) P.dir = dir;
    if (['light', 'dark'].includes(mode)) P.mode = mode;
    P.state = ['empty', 'loading', 'error'].includes(state) && P.hasStates(P.id) ? state : 'ready';
    const r = P.screens[P.id].role; if (r === 'officer' || r === 'student') P.role = r;
    return old !== P.id;
  };
  const address = (where) => `#${where}/${P.dir}/${P.mode}/${P.state}`;
  P.nav = (where) => { if (where.split(':')[0] !== P.id) P.state = 'ready'; const to = address(where); if (location.hash === to) P.show(true); else location.hash = to; };
  const wrap = (html) => (P.role === 'student' ? P.studentShell(P.id === 'S4' ? 'S1' : P.id, html) : P.officer({ I: 'I1' }[P.id[0]] || { O2: 'O1', O3: 'O1', O4: 'O1', O5: 'O1', O6: 'O1', O11: 'O1', O10: 'O9' }[P.id] || P.id, html));

  // keep: same screen, something changed. Scroll and focus stay put.
  P.render = (keep) => {
    const screen = P.screens[P.id], app = P.$('#app'), y = scrollY;
    const f = keep && document.activeElement, again = f && f.dataset && f.dataset.act ? `[data-act="${f.dataset.act}"]${['i', 'g', 'name', 'q', 'd'].filter((k) => f.dataset[k] != null).map((k) => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('')}` : '';
    P.resetDots(); P.hideTip();
    const ready = P.state === 'ready';
    app.innerHTML = ready ? screen.render() : wrap(P.stateBody(P.id, P.state, screen.title));
    P.mountDots(app);
    if (ready && screen.mount) screen.mount(app);
    P.$$('.tabs [aria-current]', app).forEach((t) => { const bar = t.parentElement; bar.scrollLeft = t.offsetLeft - bar.offsetLeft - 40; });
    if (keep) { scrollTo(0, y); if (again) app.querySelector(again)?.focus({ preventScroll: true }); }
  };
  let first = true;
  P.show = (same) => {
    const moved = P.read() || first;
    root.dataset.dir = P.dir; root.dataset.mode = P.mode;
    document.title = `${P.screens[P.id].title} - Prism prototype`;
    P.clearSelection(); P.closeDrawer();
    P.protoBar();
    if (P.phoneView()) return;
    const s = P.screens[P.id]; if (s.enter) s.enter(P.param);
    P.render(same === true || !moved);
    if (moved && !first) { scrollTo(0, 0); P.$('#app h1')?.focus({ preventScroll: true }); }
    first = false;
    if (P.framed) parent.postMessage(address(P.id + (P.param ? ':' + P.param : '')), '*');
  };
  addEventListener('hashchange', () => P.show());

  Object.assign(P.acts, {
    menu: (el) => { const on = P.$('#side').classList.toggle('open'); el.setAttribute('aria-expanded', on); },
    skip: (el, e) => { e.preventDefault(); P.$('#app h1')?.focus(); },
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act],[data-go],[data-list],[data-gap]');
    if (el) {
      if (el.dataset.act) return P.acts[el.dataset.act](el, e);
      if (el.dataset.go) { P.closeDrawer(); if (P.id !== el.dataset.go.split(':')[0]) P.state = 'ready'; return P.nav(el.dataset.go); }
      if (el.dataset.list) { const q = P.query(el.dataset.list); return P.listDrawer(q.title, q.list); }
      return P.drawer('Not drawn in the plan', `<p>In the product this opens ${P.esc(el.dataset.gap)}.</p><p class="note">The plan gives the figure without the names, so the prototype does not make them up.</p>`);
    }
    const tr = e.target.closest('tr[data-row]');
    if (tr && !e.target.closest('input,select,label')) P.$('.open', tr)?.click();
  });
  document.addEventListener('submit', (e) => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); P.forms[f.dataset.form](f); });

  // Tooltips for definitions and bars, on hover and on focus
  const show = (e) => { const el = e.target.closest?.('[data-tip]'); if (!el) return; const r = el.getBoundingClientRect(); P.tip(r.left, r.top, '', el.dataset.tip); };
  document.addEventListener('mouseover', show);
  document.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) show(e); });
  ['mouseout', 'focusout'].forEach((t) => document.addEventListener(t, (e) => { if (e.target.closest?.('[data-tip]')) P.hideTip(); }));

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return P.openPalette(); }
    if (P.$('#palette').open) return;
    if (e.key === 'Escape') { P.hideTip(); if (!P.$('#drawer').hidden) return P.closeDrawer(); if (P.clearSelection()) return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input:not([type=checkbox]),select,textarea')) return;
    if (e.key === '/') { const s = P.$('#app [data-search]'); e.preventDefault(); return s && s.offsetParent ? s.focus() : P.openPalette(); }
    if (e.key === 'Enter' && e.target.closest('button,a,summary,input')) return;
    const keys = P.state === 'ready' && P.screens[P.id].keys; if (keys) keys(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  P.show();
})();
