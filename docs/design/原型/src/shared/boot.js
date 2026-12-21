(function () {
  const root = document.getElementById('af');
  const r = AF.parseHash(location.hash);
  AF.mount(root, { live: true, route: r.route, param: r.param });
  const sync = () => {
    const st = AF.app && AF.app.st;
    if (!st) return;
    document.querySelectorAll('.af-demo [data-demo="first-run"]').forEach(b => b.setAttribute('aria-pressed', String(!!st.firstRun)));
    document.querySelectorAll('.af-demo [data-demo="model"]').forEach(b => b.setAttribute('aria-pressed', String(!st.modelReady)));
  };
  document.querySelectorAll('.af-demo [data-demo]').forEach(b => b.addEventListener('click', () => {
    const app = AF.app, kind = b.getAttribute('data-demo');
    if (!app) return;
    if (kind === 'first-run') app.st.firstRun = !app.st.firstRun;
    if (kind === 'model') app.st.modelReady = !app.st.modelReady;
    if (kind === 'reset') {
      const fresh = AF.initState();
      Object.keys(app.st).forEach(k => { delete app.st[k]; });
      Object.assign(app.st, fresh);
      app._lastRoute = null;
      root.classList.remove('show-alias');
      document.querySelectorAll('.af-demo [data-demo-check]').forEach(c => { c.checked = false; });
      AF.h.renderApp(app);
      history.replaceState(null, '', '#workbench');
      app.main.focus({ preventScroll: true });
      sync();
      return;
    }
    app.st.modal = null; app.st.drawer = null; app.st.palette = null;
    AF.h.renderApp(app);
    app.main.focus({ preventScroll: true });
    sync();
  }));
  document.querySelectorAll('.af-demo [data-demo-check]').forEach(c => c.addEventListener('change', () => {
    if (c.getAttribute('data-demo-check') === 'alias') root.classList.toggle('show-alias', c.checked);
  }));
  sync();
})();
