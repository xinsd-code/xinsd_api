/* ==========================================================================
   评审看板 v2 交互层：顶栏 / 目录 / 搜索 / 缩略图 / 批注 / 快捷键 / 视口记忆
   ========================================================================== */
(function () {
  const B = window.AF_BOARD;
  if (!B || !window.__boardView) return;
  const pages = B.pages;
  const vp = document.getElementById('viewport');
  const view = window.__boardView;
  const STORE_VIEW = 'af-board-v2-view';
  const STORE_ANN = 'af-board-v2-ann';
  let activeNum = null;
  let saveTimer = null;

  /* ---------- 顶栏 ---------- */
  const top = document.createElement('header');
  top.className = 'b2-top';
  top.innerHTML =
    '<div class="b2-brand"><span class="b2-mark" aria-hidden="true">/</span><span>API Forge</span><span class="b2-sub">改版评审看板 · v2 · 33 页</span></div>' +
    '<div class="b2-actions">' +
      '<label class="b2-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
        '<input id="b2-search" type="search" placeholder="搜索页面 / 路由 / 批注（/）" aria-label="搜索页面、路由或批注" autocomplete="off"></label>' +
      '<button type="button" class="b2-btn" id="b2-index-btn" aria-expanded="false" aria-controls="b2-index">目录</button>' +
      '<button type="button" class="b2-btn" id="b2-ann-btn" aria-pressed="false" title="显示每页的 v2 改动批注">批注</button>' +
      '<button type="button" class="b2-btn" id="b2-fit-btn" title="按宽度铺满，便于从上往下逐页评审">适应宽度</button>' +
    '</div>';
  document.body.appendChild(top);

  /* ---------- 目录 ---------- */
  const index = document.createElement('aside');
  index.className = 'b2-index';
  index.id = 'b2-index';
  index.setAttribute('aria-label', '页面目录');
  index.hidden = true;
  index.innerHTML = '<div class="b2-index-head"><b>目录</b><span>四段旅程 · 33 页</span></div><div class="b2-index-body" id="b2-index-body"></div>';
  document.body.appendChild(index);
  const indexBody = index.querySelector('#b2-index-body');
  const searchInput = top.querySelector('#b2-search');
  const indexBtn = top.querySelector('#b2-index-btn');
  const annBtn = top.querySelector('#b2-ann-btn');
  const fitBtn = top.querySelector('#b2-fit-btn');

  function renderIndex(q) {
    const qq = (q || '').trim().toLowerCase();
    let h = '', count = 0;
    B.groups.forEach(g => {
      const score = m => { const head = [m.num, m.title, m.route, m.param || ''].join(' ').toLowerCase(); return qq && !head.includes(qq) ? 1 : 0; };
      const items = g.pages.filter(m => !qq || [m.num, m.title, m.route, m.param || '', (m.issues || []).join(' ')].join(' ').toLowerCase().includes(qq)).sort((a, b) => score(a) - score(b));
      if (!items.length) return;
      h += '<div class="b2-index-group"><div class="b2-index-gname">' + g.name + '</div>' +
        items.map(m => '<button type="button" class="b2-index-item' + (m.num === activeNum ? ' is-active' : '') + '" data-focus="' + m.num + '"><span class="n">' + m.num + '</span><span class="t">' + m.title + '</span><span class="g g-' + (m.type === 'A' ? 'a' : m.type === 'B' ? 'b' : 'layer') + '">' + (m.type === 'A' ? 'A' : m.type === 'B' ? 'B' : '浮层') + '</span></button>').join('') + '</div>';
      count += items.length;
    });
    indexBody.innerHTML = h || '<div class="b2-index-empty">没有匹配的页面，换个关键词试试。</div>';
    indexBody.querySelectorAll('[data-focus]').forEach(b => b.addEventListener('click', () => {
      const m = pages.find(p => p.num === b.dataset.focus);
      if (m) focusPage(m);
    }));
  }
  function setIndex(open) {
    index.hidden = !open;
    indexBtn.setAttribute('aria-expanded', String(open));
    indexBtn.setAttribute('aria-pressed', String(open));
    if (open) renderIndex(searchInput.value);
  }
  indexBtn.addEventListener('click', () => setIndex(index.hidden));

  /* ---------- 聚焦页面 ---------- */
  function focusPage(m) {
    if (!m) return;
    m.ensure();
    activeNum = m.num;
    const vw = window.innerWidth, vh = window.innerHeight;
    const idxOpen = !index.hidden && vw > 900;
    const left = idxOpen ? 344 : 0;
    const availW = vw - left - 32;
    const availH = vh - 64 - 28;
    const z = Math.min(1, Math.max(0.45, Math.min(availW / m.w, availH / m.h) * 0.97));
    const panX = left + (availW - m.w * z) / 2 - m.x * z;
    const panY = 64 + (availH - m.h * z) / 2 - m.y * z;
    view.set(panX, panY, z);
    if (index.hidden || vw <= 900) setIndex(false);
    renderIndex(searchInput.value);
    try { localStorage.setItem(STORE_VIEW, JSON.stringify({ x: panX, y: panY, z })); } catch (e) {}
  }

  function fitAll() {
    /* 按宽度铺满两列页面，从顶部开始往下看；全貌交给缩略图与目录 */
    const b = B.bounds;
    const vw = window.innerWidth;
    const bw = b.maxX - b.minX;
    const z = Math.min(1, Math.max(0.2, (vw - 48) / bw));
    const panX = (vw - bw * z) / 2 - b.minX * z;
    const panY = 66 - b.minY * z;
    view.set(panX, panY, z);
    activeNum = null;
    renderIndex(searchInput.value);
  }
  fitBtn.addEventListener('click', fitAll);

  /* ---------- 搜索 ---------- */
  searchInput.addEventListener('input', () => {
    if (index.hidden) setIndex(true);
    renderIndex(searchInput.value);
  });
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const first = indexBody.querySelector('[data-focus]');
      if (first) { const m = pages.find(p => p.num === first.dataset.focus); if (m) focusPage(m); }
    }
  });

  /* ---------- 批注 ---------- */
  function setAnn(on) {
    document.body.classList.toggle('show-ann', on);
    annBtn.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(STORE_ANN, on ? '1' : '0'); } catch (e) {}
  }
  annBtn.addEventListener('click', () => setAnn(!document.body.classList.contains('show-ann')));

  /* ---------- 缩略图 ---------- */
  const mini = document.createElement('div');
  mini.className = 'b2-minimap';
  mini.innerHTML = '<div class="b2-minimap-map" id="b2-mini-map"></div><div class="b2-minimap-cap"><span>缩略图 · 点击定位</span><span id="b2-mini-count">0 / ' + pages.length + '</span></div>';
  document.body.appendChild(mini);
  const map = mini.querySelector('#b2-mini-map');
  const b = B.bounds;
  const MW = 200, MH = 120;
  const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
  const ms = Math.min((MW - 8) / bw, (MH - 8) / bh);
  const ox = (MW - bw * ms) / 2, oy = (MH - bh * ms) / 2;
  const toMini = (wx, wy) => [ox + (wx - b.minX) * ms, oy + (wy - b.minY) * ms];
  pages.forEach(m => {
    const i = document.createElement('i');
    i.className = 'b2-mm-g' + (m.groupIndex || 0);
    const p = toMini(m.x, m.y);
    i.style.left = p[0].toFixed(1) + 'px'; i.style.top = p[1].toFixed(1) + 'px';
    i.style.width = Math.max(2, m.w * ms).toFixed(1) + 'px'; i.style.height = Math.max(2, m.h * ms).toFixed(1) + 'px';
    i.title = m.num + ' · ' + m.title;
    i.addEventListener('click', () => focusPage(m));
    map.appendChild(i);
  });
  const vpRect = document.createElement('div');
  vpRect.className = 'b2-minimap-vp';
  map.appendChild(vpRect);
  const countEl = mini.querySelector('#b2-mini-count');

  function syncView(persist) {
    const v = view.get();
    const x0 = -v.panX / v.zoom, y0 = -v.panY / v.zoom;
    const w0 = window.innerWidth / v.zoom, h0 = window.innerHeight / v.zoom;
    const p = toMini(x0, y0);
    const rx = Math.max(0, Math.min(MW, p[0])), ry = Math.max(0, Math.min(MH, p[1]));
    const rw = Math.max(6, Math.min(MW - rx, w0 * ms)), rh = Math.max(5, Math.min(MH - ry, h0 * ms));
    vpRect.style.left = rx.toFixed(1) + 'px'; vpRect.style.top = ry.toFixed(1) + 'px';
    vpRect.style.width = rw.toFixed(1) + 'px'; vpRect.style.height = rh.toFixed(1) + 'px';
    let vis = 0;
    pages.forEach(m => { if (m.x < x0 + w0 && m.x + m.w > x0 && m.y < y0 + h0 && m.y + m.h > y0) vis++; });
    countEl.textContent = vis + ' / ' + pages.length;
    if (persist) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { try { localStorage.setItem(STORE_VIEW, JSON.stringify({ x: v.panX, y: v.panY, z: v.zoom })); } catch (e) {} }, 350);
    }
  }
  view.onChange = () => syncView(true);

  /* ---------- 键盘 ---------- */
  document.addEventListener('keydown', e => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
      if (e.key === 'Escape') { e.target.blur(); }
      return;
    }
    if (e.key === '/') { e.preventDefault(); if (index.hidden) setIndex(true); searchInput.focus(); searchInput.select(); return; }
    if (e.key === 'Escape') { if (!index.hidden) setIndex(false); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      let cur = pages.findIndex(p => p.num === activeNum);
      if (cur < 0) {
        const v = view.get(), cx = (window.innerWidth / 2 - v.panX) / v.zoom, cy = (window.innerHeight / 2 - v.panY) / v.zoom;
        let best = 0, bestD = Infinity;
        pages.forEach((p, i) => { const d = Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy); if (d < bestD) { bestD = d; best = i; } });
        cur = best;
      }
      const nx = pages[Math.max(0, Math.min(pages.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1)))];
      if (nx) focusPage(nx);
    }
  });

  /* ---------- 色彩分组：卡片 / 设计系统卡 / 批注 / 章节色相 ---------- */
  document.querySelectorAll('.context-card').forEach((c, i) => c.classList.add('tint-' + (i % 4)));
  document.querySelectorAll('.ds-card').forEach((c, i) => c.classList.add('tint-' + (i % 4)));
  document.querySelectorAll('.canvas-note').forEach((c, i) => c.classList.add('tint-' + (i % 4)));
  document.querySelectorAll('.section-header').forEach(h => {
    const txt = h.textContent || '';
    let hue = 'blue';
    if (txt.indexOf('03.2') >= 0) hue = 'teal';
    else if (txt.indexOf('03.3') >= 0) hue = 'violet';
    else if (txt.indexOf('03.4') >= 0) hue = 'amber';
    else if (txt.indexOf('02') >= 0) hue = 'violet';
    h.dataset.hue = hue;
  });

  /* ---------- 初始视图：恢复上次 / 默认回到开头 ---------- */
  renderIndex('');
  let restored = false;
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_VIEW) || 'null');
    if (saved && typeof saved.x === 'number' && typeof saved.y === 'number' && typeof saved.z === 'number') {
      view.set(saved.x, saved.y, saved.z);
      restored = true;
    }
    if (localStorage.getItem(STORE_ANN) === '1') setAnn(true);
  } catch (e) {}
  if (!restored) { view.set(0, 0, 1); }
  syncView(false);

  /* ---------- 键盘提示改写 ---------- */
  const kh = document.getElementById('kbdHint');
  if (kh) kh.innerHTML = '<span><kbd>拖拽</kbd> 平移画布</span><span><kbd>⌘ / Ctrl + 滚轮</kbd> 缩放</span><span><kbd>/</kbd> 搜索页面</span><span><kbd>← →</kbd> 上一页 / 下一页</span><span><kbd>⌘ Z</kbd> 撤销拖拽</span>';
  /* 首次进入把前两页（工作台）先挂载，避免空白 */
  if (pages[0]) pages[0].ensure();
})();
