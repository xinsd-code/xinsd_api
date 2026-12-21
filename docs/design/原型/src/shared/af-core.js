
(function () {
'use strict';
const AF = window.AF = window.AF || {};
AF.screens = {}; AF.modals = {}; AF.drawers = {}; AF.actions = {};

/* ---------- 图标：内联 SVG，1.6 描边 ---------- */
const I = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  box: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0V8zM12 16v5"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  flow: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h5a4 4 0 0 1 4 4v5"/>',
  message: '<path d="M4 5h16v11H9l-5 4V5z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4V3z"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12 20 3M16 7l3 3M13 10l2 2"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
  bot: '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 8V4M8.5 4h7M9 13h.01M15 13h.01M9.5 16h5"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6L12 3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15V5h10"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  play: '<path d="M7 5v14l12-7-12-7z"/>',
  send: '<path d="M21 3 3 11l7 3 3 7 8-18zM10 14l4-4"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
  link: '<path d="M10 14a4 4 0 0 1 0-5.7l3-3a4 4 0 0 1 5.7 5.7l-1.5 1.5M14 10a4 4 0 0 1 0 5.7l-3 3a4 4 0 0 1-5.7-5.7l1.5-1.5"/>',
  upload: '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
  download: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert: '<path d="M12 4 2.5 20h19L12 4z"/><path d="M12 10v4M12 17h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01"/>',
  file: '<path d="M7 3h7l5 5v13H7V3z"/><path d="M14 3v5h5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  more: '<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>',
  terminal: '<path d="m5 8 4 4-4 4M12 17h7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16.5 5a3.5 3.5 0 0 1 0 6.5M21.5 20a6.5 6.5 0 0 0-4.5-6"/>',
  zap: '<path d="M13 3 4 14h7l-1 7 9-11h-7l1-7z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5M12 8v4l3 2"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 10h18M9 4v16"/>',
  chain: '<path d="M9 15a4 4 0 0 1-5.7-5.7l3-3a4 4 0 0 1 5.7 0M15 9a4 4 0 0 1 5.7 5.7l-3 3a4 4 0 0 1-5.7 0M8 12h8"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 12.5 9 5 9-5M3 16.5l9 5 9-5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'
};
function ic(n, s) {
  if (!I[n]) throw new Error('未定义的图标：' + n);
  return '<svg class="ic" width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[n] + '</svg>';
}

/* ---------- 基础助手 ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const escC = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
let uidN = 0;
const uid = p => p + '-' + (++uidN);
function getPath(o, p) { return p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o); }
function setPath(o, p, v) { const ks = p.split('.'); let x = o; for (let i = 0; i < ks.length - 1; i++) { if (x[ks[i]] == null) x[ks[i]] = {}; x = x[ks[i]]; } x[ks[ks.length - 1]] = v; }

/* 语法高亮：只认设计系统里的深底代码色 */
function hl(src, lang) {
  const s = escC(src), sp = (c, t) => '<span class="' + c + '">' + t + '</span>';
  if (lang === 'json') {
    return s.replace(/("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}[\],:])|(\s+|$)/g,
      (m, str, colon, kw, num, pun) => str ? (colon ? sp('k', str) + colon : sp('s', str)) : kw ? sp('kw', kw) : num ? sp('n', num) : pun ? sp('p', pun) : m);
  }
  if (lang === 'sql') {
    return s.replace(/(--[^\n]*)|('(?:[^'\\]|\\.)*')|(\{\{\w+\}\})|\b(\d+(?:\.\d+)?)\b|\b(SELECT|FROM|WHERE|AND|OR|GROUP BY|ORDER BY|LIMIT|OFFSET|JOIN|LEFT JOIN|INNER JOIN|ON|AS|COUNT|DISTINCT|SUM|AVG|MIN|MAX|DESC|ASC|BETWEEN|IN|IS|NOT|NULL|CASE|WHEN|THEN|ELSE|END|HAVING|CURRENT_DATE|INTERVAL)\b|([(),;=<>])|(\s+|$)/gi,
      (m, com, str, v, num, kw, pun) => com ? sp('c', com) : str ? sp('s', str) : v ? sp('kw', v) : num ? sp('n', num) : kw ? sp('kw', kw) : pun ? sp('p', pun) : m);
  }
  if (lang === 'yaml') {
    return s.replace(/^([ \t]*)([\w.-]+)(:)(?=\s)|("(?:[^"\\]|\\.)*"|'[^']*')|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)|(#[^\n]*)|(\s+|$)/gm,
      (m, ind, key, colon, str, kw, num, com) => key ? ind + sp('k', key) + colon : str ? sp('s', str) : kw ? sp('kw', kw) : num ? sp('n', num) : com ? sp('c', com) : m);
  }
  if (lang === 'http') {
    return s.replace(/("(?:[^"\\]|\\.)*"|'[^']*')|(^[ \t]*#[^\n]*)|((?:^|\s)--?[\w-]+)|(\\$\n)|(\s+|$)/gm,
      (m, str, com, flag, cont) => str ? sp('s', str) : com ? sp('c', com) : flag ? flag.replace(/(--?[\w-]+)$/, x => sp('kw', x)) : cont ? sp('p', cont) : m);
  }
  return s;
}

function code(src, o) {
  o = o || {};
  const bar = o.bar ? '<div class="codebar"><span>' + esc(o.bar) + '</span><button type="button" class="btn" data-act="copy" data-val="' + esc(o.copy || src) + '" data-k="copy:' + esc(o.bar) + '">' + ic('copy', 14) + '<span>复制</span></button></div>' : '';
  return '<div class="codebox">' + bar + '<pre class="code"' + (o.id ? ' id="' + o.id + '"' : '') + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + ' tabindex="0">' + hl(src, o.lang) + '</pre></div>';
}

function btn(label, o) {
  o = o || {};
  const k = o.k || (o.act ? o.act + ':' + (o.val == null ? '' : o.val) : null);
  const a = ' class="btn btn--' + (o.variant || 'ghost') + (o.size ? ' btn--' + o.size : '') + '"' + (k ? ' data-k="' + esc(k) + '"' : '') +
    (o.act ? ' data-act="' + o.act + '"' : '') + (o.val != null ? ' data-val="' + esc(o.val) + '"' : '') + (o.param ? ' data-param="' + esc(o.param) + '"' : '') + (o.attr ? ' ' + o.attr : '') + (o.disabled ? ' disabled' : '');
  const inner = (o.icon ? ic(o.icon) : '') + '<span>' + label + '</span>';
  return o.go ? '<a href="#' + o.go + '" data-go="' + o.go + '"' + a + '>' + inner + '</a>' : '<button type="button"' + a + '>' + inner + '</button>';
}
function iconBtn(icon, act, label, val) {
  return '<button type="button" class="iconbtn" data-act="' + act + '"' + (val != null ? ' data-val="' + esc(val) + '"' : '') + ' data-k="' + act + ':' + (val == null ? '' : val) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + ic(icon) + '</button>';
}
const tag = (text, tone) => '<span class="tag' + (tone ? ' tag--' + tone : '') + '">' + text + '</span>';
const method = m => { const v = String(m || 'GET').toUpperCase(); return '<span class="method method--' + v.toLowerCase() + '">' + v + '</span>'; };
const pathOf = t => '<span class="path">' + esc(t) + '</span>';

function table(cols, rows, o) {
  o = o || {};
  let h = '<div class="tablewrap"><table class="tbl"' + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + '><thead><tr>';
  cols.forEach(c => { const r = typeof c === 'string' ? {} : c; h += '<th scope="col"' + (r.r ? ' class="r"' : '') + '>' + (typeof c === 'string' ? c : c.label) + '</th>'; });
  h += '</tr></thead>';
  if (rows.length) {
    h += '<tbody>';
    rows.forEach((row, i) => {
      const cells = o.cells ? o.cells(row, i) : row;
      h += '<tr' + (o.rowAttr ? o.rowAttr(row, i) : '') + '>' + cells.map((c, j) => { const col = typeof cols[j] === 'string' ? {} : cols[j]; return '<td' + (col.r ? ' class="r"' : '') + '>' + c + '</td>'; }).join('') + '</tr>';
    });
    h += '</tbody>';
  }
  return h + '</table></div>';
}

function inp(o) {
  o = o || {};
  return '<input class="input" id="' + uid('in') + '" type="text"' + (o.model ? ' data-model="' + o.model + '" data-k="model:' + o.model + '"' : '') + (o.value != null ? ' value="' + esc(o.value) + '"' : '') +
    (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.readonly ? ' readonly' : '') + (o.invalid ? ' aria-invalid="true"' : '') + (o.attr ? ' ' + o.attr : '') + '>';
}
function sel(opts, o) {
  o = o || {};
  return '<select class="select" id="' + uid('sel') + '"' + (o.model ? ' data-model="' + o.model + '" data-k="model:' + o.model + '"' : '') + (o.attr ? ' ' + o.attr : '') + '>' +
    opts.map(x => { const v = Array.isArray(x) ? x[0] : x, t = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(v) + '"' + (o.value != null && o.value === v ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select>';
}
function ta(o) {
  o = o || {};
  return '<textarea class="textarea" id="' + uid('ta') + '" rows="' + (o.rows || 3) + '"' + (o.model ? ' data-model="' + o.model + '" data-k="model:' + o.model + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.attr ? ' ' + o.attr : '') + '>' + esc(o.value) + '</textarea>';
}
function field(label, control, o) {
  o = o || {};
  const m = control.match(/ id="([^"]+)"/);
  const name = '<' + (m ? 'label class="field-label" for="' + m[1] + '"' : 'span class="field-label"') + '>' + label + (o.req ? '<span class="opt">必填</span>' : o.opt ? '<span class="opt">选填</span>' : '') + (m ? '</label>' : '</span>');
  return '<div class="field' + (o.span2 ? ' span2' : '') + '">' + name + control + (o.hint ? '<p class="field-hint">' + o.hint + '</p>' : '') + '</div>';
}
const check = (label, model, on) => '<label class="check"><input type="checkbox" data-check="' + model + '" data-k="check:' + model + '"' + (on ? ' checked' : '') + '>' + label + '</label>';
const sw = (model, on, label) => '<label class="switch"><input type="checkbox" role="switch" data-check="' + model + '" data-k="check:' + model + '" aria-label="' + esc(label) + '"' + (on ? ' checked' : '') + '><span></span></label>';

function seg(items, active, act, o) {
  o = o || {};
  return '<div class="seg" role="group" aria-label="' + esc(o.label || '') + '">' + items.map(it => '<button type="button" data-act="' + act + '" data-val="' + esc(it[0]) + '" data-k="' + act + ':' + esc(it[0]) + '" aria-pressed="' + (it[0] === active) + '">' + it[1] + '</button>').join('') + '</div>';
}
function tabs(items, active, act, o) {
  o = o || {};
  return '<div class="tabs" role="tablist"' + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + '>' + items.map(it =>
    '<button type="button" class="tab" role="tab" id="tab-' + esc(it[0]) + '" aria-selected="' + (it[0] === active) + '" aria-controls="panel-' + esc(it[0]) + '" tabindex="' + (it[0] === active ? '0' : '-1') + '" data-act="' + act + '" data-val="' + esc(it[0]) + '" data-k="' + act + ':' + esc(it[0]) + '">' + it[1] + (it[2] != null ? '<span class="count">' + it[2] + '</span>' : '') + '</button>').join('') + '</div>';
}
const panelBody = (body, flush) => flush ? '<div class="panel-body--flush">' + body + '</div>' : '<div class="panel-body">' + body + '</div>';
function panel(title, body, o) {
  o = o || {};
  return '<section class="panel"' + (o.label ? ' aria-label="' + esc(o.label) + '"' : '') + '>' +
    (title || o.actions ? '<div class="panel-head"><h2>' + (title || '') + (o.meta ? '<span class="meta">' + o.meta + '</span>' : '') + '</h2>' + '<div class="row">' + (o.actions || '') + '</div></div>' : '') + panelBody(body, o.flush) + '</section>';
}
const band = items => '<dl class="databand">' + items.map(it => '<div><dt>' + it[0] + '</dt><dd>' + it[1] + (it[2] ? '<small>' + it[2] + '</small>' : '') + '</dd></div>').join('') + '</dl>';
const empty = (icon, title, text, action) => '<div class="empty"><div class="empty-ic">' + ic(icon, 20) + '</div><h2>' + title + '</h2><p>' + text + '</p>' + (action || '') + '</div>';
const banner = (tone, icon, text, action) => '<div class="banner banner--' + tone + '" role="' + (tone === 'danger' ? 'alert' : 'status') + '">' + ic(icon) + '<div>' + text + '</div>' + (action || '') + '</div>';
const pageHead = (title, alias, desc, actions) => '<header class="pagehead"><div><h1>' + title + (alias ? '<span class="alias">' + alias + '</span>' : '') + '</h1>' + (desc ? '<p class="desc">' + desc + '</p>' : '') + '</div>' + (actions ? '<div class="actions">' + actions + '</div>' : '') + '</header>';

/* 流程条：定义 → 试运行 → 存为版本 → 上线 → 交给调用方 */
const LIFE = ['定义', '试运行', '存为版本', '上线', '交给调用方'];
function life(stage) {
  return '<ol class="life" aria-label="上线进度">' + LIFE.map((n, i) => '<li class="life-step' + (i < stage ? ' done' : '') + '"' + (i === stage ? ' aria-current="step"' : '') + '><span class="life-dot" aria-hidden="true">' + (i < stage ? ic('check', 12) : i + 1) + '</span>' + n + '</li>').join('') + '</ol>';
}

/* 由返回字段表生成示例响应 */
function parseSample(s) { try { return JSON.parse(s); } catch (e) { return s; } }
function sampleOf(outputs) {
  const obj = {};
  (outputs || []).forEach(o => {
    const m = o.name.match(/^(\w+)\[\]\.(\w+)$/);
    if (m) { if (!obj[m[1]]) obj[m[1]] = [{}, {}]; obj[m[1]].forEach(r => { r[m[2]] = parseSample(o.sample); }); }
    else obj[o.name] = parseSample(o.sample);
  });
  return obj;
}

function modal(o) {
  return '<div class="scrim" data-act="modal-close"><div class="modal' + (o.wide ? ' modal--wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + o.id + '" tabindex="-1">' +
    '<div class="modal-head"><h2 id="' + o.id + '">' + o.title + '</h2>' + iconBtn('x', 'modal-close', '关闭') + '</div><div class="modal-body">' + o.body + '</div>' +
    (o.foot ? '<div class="modal-foot">' + o.foot + '</div>' : '') + '</div></div>';
}
function drawer(o) {
  return '<div class="drawer-scrim" data-act="drawer-close"></div><aside class="drawer' + (o.sm ? ' drawer--sm' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + o.id + '" tabindex="-1">' +
    '<div class="drawer-head"><div><h2 id="' + o.id + '">' + o.title + '</h2>' + (o.desc ? '<p class="hint">' + o.desc + '</p>' : '') + '</div>' + iconBtn('x', 'drawer-close', '关闭') + '</div><div class="drawer-body">' + o.body + '</div></aside>';
}

/* ---------- 示例数据（界面内全部为示例） ---------- */
const out = (name, type, sample, note) => ({ name, type, sample, note });
const inp3 = (name, where, required, desc) => ({ name, in: where, required, desc });
AF.DEMO = {
  items: [
    { id: 'm1', kind: 'mock', name: '订单详情', desc: '按订单号返回订单状态、金额与收货信息', method: 'GET', path: '/orders/{id}', group: '交易', stage: 4, version: 3, updated: '10 分钟前', trial: { status: 200, ms: 23 },
      inputs: [inp3('id', 'path', true, '订单号')],
      outputs: [out('id', 'string', '"A20261217001"', '订单号'), out('status', 'string', '"已发货"', '订单状态'), out('amount', 'number', '299', '实付金额（元）'), out('items[].sku', 'string', '"KB-87-W"', '商品编码'), out('items[].qty', 'number', '2', '数量')],
      scenarios: [{ when: '订单不存在', where: '参数', key: 'id', val: '0', status: '404', body: '{"code":"NOT_FOUND"}' }, { when: '订单已取消', where: '参数', key: 'id', val: 'A20261217009', status: '200', body: '{"id":"A20261217009","status":"已取消"}' }], stream: false },
    { id: 'm2', kind: 'mock', name: '用户登录', desc: '手机号验证码登录，返回访问令牌', method: 'POST', path: '/users/login', group: '用户', stage: 2, version: 1, updated: '2 小时前', trial: { status: 200, ms: 41 },
      inputs: [inp3('phone', 'body', true, '手机号'), inp3('code', 'body', true, '6 位验证码')],
      outputs: [out('token', 'string', '"eyJhbGciOi…"', '访问令牌'), out('expiresIn', 'number', '7200', '有效期（秒）')],
      scenarios: [{ when: '验证码错误', where: '请求体', key: 'code', val: '000000', status: '401', body: '{"code":"CODE_INVALID"}' }], stream: false },
    { id: 'm3', kind: 'mock', name: '商品列表', desc: '按分类返回商品，支持分页', method: 'GET', path: '/products', group: '商品', stage: 0, version: 0, updated: '昨天', trial: null,
      inputs: [inp3('category', 'query', false, '商品分类，留空返回全部'), inp3('page', 'query', false, '页码，默认 1')],
      outputs: [out('list[].id', 'string', '"P10086"', '商品编号'), out('list[].title', 'string', '"无线机械键盘"', '商品名称'), out('list[].price', 'number', '399', '售价（元）'), out('total', 'number', '57', '商品总数')], scenarios: [], stream: false },
    { id: 'm4', kind: 'mock', name: '实时通知流', desc: '以 SSE 持续推送通知', method: 'GET', path: '/stream/notifications', group: '消息', stage: 4, version: 2, updated: '12 月 15 日', trial: { status: 200, ms: 18 },
      inputs: [inp3('since', 'query', false, '从哪条通知开始推送')],
      outputs: [out('event', 'string', '"notification"', '事件名'), out('data.id', 'string', '"N3001"', '通知编号')], scenarios: [], stream: true, blocks: [{ content: 'event: notification\ndata: {"id":"N3001"}', interval: '1000' }, { content: 'event: notification\ndata: {"id":"N3002"}', interval: '1000' }] },
    { id: 'm5', kind: 'mock', name: '退款申请', desc: '提交退款申请，返回受理编号', method: 'POST', path: '/refunds', group: '交易', stage: 1, version: 0, updated: '昨天', trial: { status: 200, ms: 57 },
      inputs: [inp3('orderId', 'body', true, '订单号'), inp3('reason', 'body', true, '退款原因')],
      outputs: [out('refundId', 'string', '"R20261217009"', '受理编号'), out('status', 'string', '"审核中"', '处理状态')], scenarios: [], stream: false },
    { id: 'c1', kind: 'client', name: '用户信息', desc: '转发到用户中心的用户信息接口', method: 'GET', path: '/users/{id}', url: 'https://user.example.com/api/v1/users/{id}', headers: [{ name: 'X-Api-Key', value: '#USER_API_KEY' }], query: [], group: '用户', stage: 4, version: 2, updated: '昨天', trial: { status: 200, ms: 132 },
      inputs: [inp3('id', 'path', true, '用户编号')], outputs: [out('id', 'string', '"U1024"', '用户编号'), out('nickname', 'string', '"示例用户"', '昵称'), out('vip', 'boolean', 'true', '是否会员')] },
    { id: 'c2', kind: 'client', name: '发送短信', desc: '调用短信服务发送验证码', method: 'POST', path: '/sms/send', url: 'https://sms.example.com/v1/send', headers: [{ name: 'Authorization', value: 'Bearer #SMS_TOKEN' }], query: [], body: '{\n  "phone": "{{phone}}",\n  "template": "{{template}}"\n}', group: '消息', stage: 2, version: 1, updated: '昨天', trial: { status: 200, ms: 210 },
      inputs: [inp3('phone', 'body', true, '手机号'), inp3('template', 'body', true, '模板编号')], outputs: [out('messageId', 'string', '"SM20931"', '短信流水号'), out('accepted', 'boolean', 'true', '是否受理')] },
    { id: 'c3', kind: 'client', name: '风控评分', desc: '调用风控服务返回订单风险分', method: 'POST', path: '/risk/score', url: 'https://risk.example.com/score', headers: [{ name: 'X-Api-Key', value: '#RISK_API_KEY' }], query: [], body: '{\n  "orderId": "{{orderId}}",\n  "amount": {{amount}}\n}', group: '交易', stage: 4, version: 3, updated: '12 月 12 日', trial: { status: 200, ms: 96 },
      inputs: [inp3('orderId', 'body', true, '订单号'), inp3('amount', 'body', true, '金额')], outputs: [out('score', 'number', '12', '风险分，0–100'), out('level', 'string', '"低"', '风险等级')] },
    { id: 'd1', kind: 'dbapi', name: '近 7 天日活统计', desc: '按天统计活跃用户数', method: 'GET', path: '/dau', instance: '订单库（只读）', group: '报表', stage: 4, version: 4, updated: '12 月 15 日', trial: { status: 200, ms: 38 },
      sql: 'SELECT login_day AS day, COUNT(DISTINCT user_id) AS dau\nFROM login_logs\nWHERE login_day >= CURRENT_DATE - INTERVAL 7 DAY\nGROUP BY day\nORDER BY day;',
      inputs: [], outputs: [out('day', 'date', '"2026-12-15"', '日期'), out('dau', 'number', '12873', '活跃用户数')] },
    { id: 'd2', kind: 'dbapi', name: '订单分页查询', desc: '按状态分页查询订单', method: 'GET', path: '/orders', instance: '订单库（只读）', group: '交易', stage: 3, version: 2, updated: '12 月 14 日', trial: { status: 200, ms: 52 },
      sql: 'SELECT id, status, amount, paid_at\nFROM orders\nWHERE status = {{status}}\nORDER BY paid_at DESC\nLIMIT {{limit}} OFFSET {{offset}};', bind: { limit: { from: '__static__', value: '20' } },
      inputs: [inp3('status', 'query', true, '订单状态'), inp3('limit', 'query', false, '每页条数，默认 20'), inp3('offset', 'query', false, '偏移量，默认 0')],
      outputs: [out('list[].id', 'string', '"A20261217001"', '订单号'), out('list[].status', 'string', '"已发货"', '订单状态'), out('list[].amount', 'number', '299', '实付金额（元）')] },
    { id: 'd3', kind: 'dbapi', name: '用户会话查询', desc: '从 Redis 读取用户会话', method: 'GET', path: '/redis-session', instance: '会话缓存（Redis）', group: '用户', stage: 2, version: 1, updated: '12 月 13 日', trial: { status: 200, ms: 4 },
      sql: 'GET session:{{userId}}', inputs: [inp3('userId', 'query', true, '用户编号')], outputs: [out('token', 'string', '"eyJhbGciOi…"', '会话令牌'), out('expiresAt', 'number', '1765977600', '过期时间戳')] },
    { id: 'f1', kind: 'forward', name: '订单详情聚合', desc: '查订单并带上用户信息，一次返回', method: 'GET', path: '/order-detail', group: '交易', stage: 3, version: 2, updated: '12 月 15 日', trial: { status: 200, ms: 187 },
      inputs: [inp3('id', 'path', true, '订单号')],
      steps: [{ type: 'service', name: '调用后端服务', uses: '订单详情（模拟数据 · v3）', with: '入参 id → 订单号', out: '订单数据 order' },
        { type: 'fetch', name: '数据源转发', uses: '用户信息（接入外部接口 · v2）', with: 'order.userId → 用户编号', out: '用户数据 user' },
        { type: 'output', name: '结果组装', uses: '直接组装', with: '—', out: 'order 与 user 合并输出' }],
      outputs: [out('order.id', 'string', '"A20261217001"', '订单号'), out('order.amount', 'number', '299', '实付金额（元）'), out('user.nickname', 'string', '"示例用户"', '下单用户昵称')] },
    { id: 'f2', kind: 'forward', name: '下单风控通知', desc: '下单后先做风控评分，高风险才发通知', method: 'POST', path: '/risk-notify', group: '交易', stage: 1, version: 0, updated: '昨天', trial: { status: 200, ms: 301 },
      inputs: [inp3('orderId', 'body', true, '订单号'), inp3('amount', 'body', true, '金额')],
      steps: [{ type: 'service', name: '调用后端服务', uses: '风控评分（接入外部接口 · v3）', with: '入参 orderId、amount', out: '风险分 score、等级 level' },
        { type: 'compute', name: '字段新增', uses: '直接计算', with: 'score > 80 记为「高」', out: '新增 riskLevel' },
        { type: 'output', name: '结果组装', uses: '直接组装', with: '—', out: 'score、riskLevel' }],
      outputs: [out('score', 'number', '12', '风险分'), out('riskLevel', 'string', '"低"', '风险等级')] }
  ],
  official: [
    { id: 'o1', name: '订单详情', method: 'GET', path: '/open/orders/{id}', source: 'mock', sourceName: '订单详情', version: 3, latest: 3, on: true, group: '交易', desc: '按订单号返回订单状态、金额与收货信息', updated: '12 月 16 日 14:20' },
    { id: 'o2', name: '实时通知流', method: 'GET', path: '/open/stream/notifications', source: 'mock', sourceName: '实时通知流', version: 2, latest: 2, on: true, group: '消息', desc: '以 SSE 持续推送通知', updated: '12 月 15 日 09:12' },
    { id: 'o3', name: '近 7 天日活统计', method: 'GET', path: '/open/dau', source: 'dbapi', sourceName: '近 7 天日活统计', version: 4, latest: 4, on: true, group: '报表', desc: '按天统计活跃用户数', updated: '12 月 15 日 18:40' },
    { id: 'o4', name: '用户信息', method: 'GET', path: '/open/users/{id}', source: 'client', sourceName: '用户信息', version: 2, latest: 2, on: true, group: '用户', desc: '转发到用户中心的用户信息接口', updated: '12 月 14 日 11:05' },
    { id: 'o5', name: '风控评分', method: 'POST', path: '/open/risk/score', source: 'client', sourceName: '风控评分', version: 2, latest: 3, on: false, group: '交易', desc: '调用风控服务返回订单风险分', updated: '12 月 12 日 16:30' },
    { id: 'o6', name: '订单详情聚合', method: 'GET', path: '/open/order-detail', source: 'forward', sourceName: '订单详情聚合', version: 2, latest: 2, on: true, group: '交易', desc: '查订单并带上用户信息，一次返回', updated: '12 月 15 日 10:48' }
  ],
  notes: {
    m1: ['首次发布', '新增收货信息字段', '订单不存在时返回 404'], m2: ['首次发布'], m4: ['首次发布', '数据块间隔调整为 1 秒'],
    c1: ['首次发布', '补充会员标识字段'], c2: ['首次发布'], c3: ['首次发布', '入参增加金额', '风险等级改为直接取服务返回'],
    d1: ['首次发布', '改为按自然日统计', '去掉测试账号', '缓存过期时间调为 10 分钟'], d2: ['首次发布', '支持每页条数和偏移量'], d3: ['首次发布'], f1: ['首次发布', '带上用户信息']
  },
  tokens: [
    { id: 't1', name: '订单联调助手', resources: ['mocks', 'db-apis'], actions: ['trial', 'write'], expiresAt: 0 },
    { id: 't2', name: '数据看板 Agent', resources: ['datasources', 'db-apis'], actions: ['trial'], expiresAt: '2027 年 1 月 1 日 00:00' }
  ],
  agentLog: [
    { time: '12 月 17 日 14:02', token: '订单联调助手', op: '试运行 · 数据接口 d2', result: '成功' },
    { time: '12 月 17 日 13:58', token: '订单联调助手', op: '创建 · 模拟数据 m5', result: '成功' },
    { time: '12 月 17 日 11:20', token: '数据看板 Agent', op: '查询 · 数据库源 schema', result: '成功' },
    { time: '12 月 16 日 18:44', token: '数据看板 Agent', op: '写配置 · 数据接口 d1', result: '拒绝' }
  ]
};
AF.RES = { datasources: '数据库源', mocks: 'Mock', clients: 'API 接入', 'db-apis': 'DB API', forwards: 'API 编排' };
AF.ACT = { trial: '试运行', write: '写配置', publish: '发布及创建可调用路由' };
/* 编排节点：与前端 OrchestrationEditor 的 NODE_TYPE_META 一致 */
AF.NODES = [['service', '调用后端服务'], ['fetch', '数据源转发'], ['filter', '数据筛选'], ['map', '字段映射'], ['compute', '字段新增'], ['sort', '排序限制'], ['join', '按键关联'], ['output', '结果组装']];

AF.KIND = {
  mock: { label: '模拟数据', one: '模拟数据接口', alias: '原 Mock 接口', icon: 'box', list: 'mocks', guide: 'mock-guide', expert: 'mock-expert', what: '还没有后端时，先造一份假数据给前端和 Agent 用', prefix: '/mock', src: 'Mock' },
  client: { label: '接入外部接口', one: '外部接口', alias: '原 API 接入', icon: 'plug', list: 'clients', guide: 'client-guide', expert: 'client-expert', what: '把第三方的 HTTP 接口登记进来，密钥放在平台上，不暴露给调用方', prefix: '', src: 'API 接入' },
  dbapi: { label: '数据接口', one: '数据接口', alias: '原 DB API', icon: 'database', list: 'dbapis', guide: 'dbapi-guide', expert: 'dbapi-expert', what: '把一条只读 SQL 变成带鉴权、可缓存的接口', prefix: '/db', src: 'DB API' },
  forward: { label: '组合接口', one: '组合接口', alias: '原 API 编排', icon: 'flow', list: 'forwards', guide: 'forward-guide', expert: 'forward-expert', what: '绑定一个后端服务，再加几步处理，调用方只发一次请求', prefix: '/forward', src: 'API 编排' }
};
AF.nav = [
  ['开始', [['workbench', '工作台', 'grid']]],
  ['做接口', [['mocks', '模拟数据', 'box'], ['clients', '接入外部接口', 'plug'], ['dbapis', '数据接口', 'database'], ['forwards', '组合接口', 'flow']]],
  ['取数与数据', [['nl2data', '自然语言取数', 'message'], ['library', '查询模板与指标', 'bookmark'], ['instances', '数据库实例', 'server']]],
  ['上线与运行', [['official', '已上线接口', 'globe'], ['apps', '调用方与密钥', 'key'], ['trace', '调用追踪', 'activity'], ['tasks', '定时任务', 'clock'], ['tests', '自动化测试', 'check-circle']]],
  ['平台设置', [['models', 'AI 模型', 'cpu'], ['agent', 'Agent 接入', 'bot'], ['webhooks', 'Webhook 通知', 'bell'], ['audit', '审计日志', 'shield']]]
];
const PARENT = { 'mock-guide': 'mocks', 'mock-expert': 'mocks', 'client-guide': 'clients', 'client-expert': 'clients', 'dbapi-guide': 'dbapis', 'dbapi-expert': 'dbapis', 'dbapi-sql': 'dbapis', 'forward-guide': 'forwards', 'forward-expert': 'forwards', 'official-detail': 'official', new: 'workbench' };
AF.PARENT = PARENT;
AF.parseHash = h => { const s = String(h || '').replace(/^#\/?/, ''), i = s.indexOf('/'); return i < 0 ? { route: s || 'workbench', param: null } : { route: s.slice(0, i), param: s.slice(i + 1) }; };

AF.initState = function () {
  return {
    route: 'workbench', param: null, ask: '', firstRun: false, modelReady: true,
    items: clone(AF.DEMO.items), official: clone(AF.DEMO.official), tokens: clone(AF.DEMO.tokens), notes: clone(AF.DEMO.notes), agentLog: clone(AF.DEMO.agentLog),
    projects: [
      { id: 'p1', name: '移动端', enabled: true, apis: 3, desc: 'App 与小程序', created: '2026-11-02 10:12' },
      { id: 'p2', name: '运营后台', enabled: true, apis: 2, desc: '内部运营系统', created: '2026-11-20 15:40' },
      { id: 'p3', name: '数据看板 Agent', enabled: false, apis: 0, desc: 'BI 看板与取数 Agent', created: '2026-12-01 09:05' }
    ],
    mode: {}, tab: {}, pageTab: {}, group: {}, query: {}, sample: {},
    wizard: null, nl: { turns: [], busy: false, question: '', result: null, history: [], ds: '订单库（只读）' },
    agent: { step: 0, token: null, skill: 'platform', client: 'shell', verified: null, projectId: 'p1', name: '', res: { mocks: true, 'db-apis': true }, act: { trial: true, write: true } },
    officialDetail: 'o1', detailTab: 'doc',
    modal: null, drawer: null, toast: null, palette: null, dirty: false, navOpen: null
  };
};

function findItem(app, id) {
  const it = app.st.items.find(x => x.id === id);
  if (!it) throw new Error('找不到接口：' + id);
  return it;
}
const statusOf = it => it.stage >= 4 ? tag('已交给调用方', 'success') : it.stage === 3 ? tag('已上线', 'success') : it.stage === 2 ? tag('v' + it.version + ' · 待上线', 'warning') : it.stage === 1 ? tag('已试运行 · 待存版本', 'info') : tag('草稿', 'neutral');
const nextLabel = it => it.stage === 0 ? '去试运行' : it.stage === 1 ? '存为版本' : it.stage === 2 ? '上线' : it.stage === 3 ? '交给调用方' : '';
const mini = it => '<span class="mini" aria-label="已完成 ' + it.stage + ' / 4 步">' + [0, 1, 2, 3].map(i => '<i class="' + (i < it.stage ? 'on' : '') + '"></i>').join('') + '</span>';

/* ---------- 外壳与事件 ---------- */
const NAV_PRIMARY_IDS = ['workbench', 'nl2data', 'official', 'agent'];
const NAV_RENAME = { '取数与数据': '用数据' };
const navLink = (n, active) => '<a class="af-navlink" href="#' + n[0] + '" data-go="' + n[0] + '" data-k="nav:' + n[0] + '" title="' + esc(n[1]) + '"' + (n[0] === active ? ' aria-current="page"' : '') + '>' + ic(n[2]) + '<span>' + n[1] + '</span></a>';
function navHTML(app, active) {
  const st = app.st, open = st.navOpen === true;
  const primary = [];
  AF.nav.forEach(g => g[1].forEach(n => { if (NAV_PRIMARY_IDS.indexOf(n[0]) >= 0) primary.push(n); }));
  const primaryOrder = NAV_PRIMARY_IDS.map(id => primary.find(n => n[0] === id)).filter(Boolean);
  const rest = AF.nav.map(g => [NAV_RENAME[g[0]] || g[0], g[1].filter(n => NAV_PRIMARY_IDS.indexOf(n[0]) < 0)]).filter(g => g[1].length);
  const restCount = rest.reduce((n, g) => n + g[1].length, 0);
  return '<div role="group" aria-label="常用"><div class="af-navgroup-label">常用</div>' +
    '<a class="nav-new" href="#new" data-go="new" data-k="nav:new" title="新建接口">' + ic('plus') + '<span>新建接口</span></a>' +
    primaryOrder.map(n => navLink(n, active)).join('') + '</div>' +
    '<div><button type="button" class="nav-toggle" data-act="nav-more" aria-expanded="' + open + '" data-k="nav-more" title="全部能力">' + ic('layers') + '<span>全部能力</span><span class="nav-count">' + restCount + '</span><span class="chev">' + ic('chevron', 12) + '</span></button>' +
    (open ? '<div class="nav-more">' + rest.map(g => '<div><div class="af-navgroup-label">' + g[0] + '</div>' + g[1].map(n => navLink(n, active)).join('') + '</div>').join('') + '</div>' : '') + '</div>';
}
function toast(app, text, tone) {
  const st = app.st, n = (st.toast ? st.toast.n : 0) + 1;
  st.toast = { text, tone: tone || 'success', n };
  renderLayer(app);
  setTimeout(() => { if (st.toast && st.toast.n === n) { st.toast = null; renderLayer(app); } }, 2800);
}
function renderLayer(app, focusSel) {
  const s = app.st; let h = '';
  if (s.modal) { const fn = AF.modals[s.modal.type]; if (!fn) throw new Error('未注册的弹窗：' + s.modal.type); h += fn(app, s.modal); }
  if (s.drawer) { const fn = AF.drawers[s.drawer.type]; if (!fn) throw new Error('未注册的抽屉：' + s.drawer.type); h += fn(app, s.drawer); }
  if (s.palette) h += paletteHTML(app);
  if (s.toast) h += '<div class="toast toast--' + s.toast.tone + '" role="' + (s.toast.tone === 'danger' ? 'alert' : 'status') + '">' + ic(s.toast.tone === 'danger' ? 'alert' : s.toast.tone === 'info' ? 'info' : 'check-circle') + '<div>' + s.toast.text + '</div></div>';
  app.layer.innerHTML = h;
  if (focusSel) { const el = app.layer.querySelector(focusSel); if (el) el.focus(); }
}
function renderApp(app) {
  const st = app.st, container = app.root;
  const top = app.main ? app.main.scrollTop : 0;
  const activeEl = document.activeElement;
  const focusKey = activeEl && container.contains(activeEl) && !(app.layer && app.layer.contains(activeEl)) ? activeEl.getAttribute('data-k') : null;
  const route = Object.prototype.hasOwnProperty.call(AF.screens, st.route) ? st.route : 'workbench';
  const active = PARENT[route] || route;
  const routeChanged = app._lastRoute !== route;
  if (routeChanged) {
    app._lastRoute = route;
    if (NAV_PRIMARY_IDS.indexOf(active) < 0 && st.navOpen == null) st.navOpen = true;
  }
  container.innerHTML =
    '<a class="skip-link" href="#af-main" data-act="skip">跳至主要内容</a>' +
    '<header class="af-header"><a class="af-brand" href="#workbench" data-go="workbench" data-k="brand" aria-label="API Forge 工作台"><span class="af-brand-mark" aria-hidden="true">/</span><span>API Forge</span></a>' +
    '<span class="af-context">接口工作台</span><span class="af-header-spacer"></span>' +
    '<button type="button" class="af-search" data-act="palette-open" data-k="palette-open">' + ic('search', 14) + '<span>搜索接口、页面或操作</span><kbd>⌘K</kbd></button>' +
    '<button type="button" class="btn" data-act="help-open" data-k="help-open">' + ic('help', 14) + '<span>平台问答</span></button></header>' +
    '<div class="af-body"><nav class="af-side" aria-label="主导航">' + navHTML(app, active) + '</nav>' +
    '<main class="af-main' + (routeChanged ? ' af-route-enter' : '') + '" id="af-main" tabindex="-1">' + AF.screens[route](app) + '</main></div><div class="af-layer"></div>';
  app.main = container.querySelector('.af-main');
  app.layer = container.querySelector('.af-layer');
  renderLayer(app);
  app.main.scrollTop = top;
  if (focusKey) { const el = container.querySelector('[data-k="' + focusKey + '"]'); if (el) el.focus({ preventScroll: true }); }
}
function openModal(app, type, payload, el, focusSel) {
  app.st.modal = Object.assign({ type, trigger: el ? el.getAttribute('data-k') : null }, payload || {});
  renderLayer(app, focusSel || '.modal input, .modal textarea, .modal button:not(.iconbtn)');
}
function closeModal(app) {
  const trig = app.st.modal && app.st.modal.trigger;
  app.st.modal = null; renderLayer(app); refocus(app, trig);
}
function openDrawer(app, type, payload, el, focusSel) {
  app.st.drawer = { type, trigger: el ? el.getAttribute('data-k') : null, payload: payload || {} };
  renderLayer(app, focusSel || '.drawer input, .drawer textarea, .drawer button');
}
function closeDrawer(app) {
  const trig = app.st.drawer && app.st.drawer.trigger;
  app.st.drawer = null; renderLayer(app); refocus(app, trig);
}
function refocus(app, trig) {
  if (trig) { const el = app.root.querySelector('[data-k="' + trig + '"]'); if (el) { el.focus(); return; } }
  if (app.main) app.main.focus({ preventScroll: true });
}

/* ⌘K */
function paletteHits(app) {
  const q = (app.st.palette.q || '').trim().toLowerCase();
  const all = AF.commands(app);
  return q ? all.filter(c => (c.label + ' ' + (c.sub || '')).toLowerCase().includes(q)) : all;
}
function paletteList(app) {
  const hits = app.st.palette.hits, i = app.st.palette.i;
  if (!hits.length) return '<div class="empty"><h2>没有匹配的结果</h2><p>换个关键词试试，比如接口名称、页面名或“新建”。</p></div>';
  let h = '', last = null;
  hits.forEach((c, j) => {
    if (c.group !== last) { h += '<div class="cmd-group">' + c.group + '</div>'; last = c.group; }
    h += '<button type="button" class="cmd-item" role="option" aria-selected="' + (j === i) + '" data-go="' + c.go + '"' + (c.param ? ' data-param="' + esc(c.param) + '"' : '') + '>' + ic(c.icon || 'chevron') + '<span>' + esc(c.label) + '</span><span class="sub">' + esc(c.sub || '') + '</span></button>';
  });
  return h;
}
function paletteHTML(app) {
  const p = app.st.palette;
  p.hits = paletteHits(app); p.i = Math.min(p.i, Math.max(p.hits.length - 1, 0));
  return '<div class="cmd-scrim" data-act="palette-close"></div><div class="cmd" role="dialog" aria-modal="true" aria-label="全局搜索">' +
    '<input class="cmd-input" data-model="palette.q" aria-label="搜索接口、页面或操作" placeholder="搜索接口、页面或操作" autocomplete="off" value="' + esc(p.q || '') + '">' +
    '<div class="cmd-list" role="listbox" aria-label="搜索结果">' + paletteList(app) + '</div>' +
    '<div class="cmd-foot"><span>↑↓ 选择</span><span>回车 打开</span><span>esc 关闭</span></div></div>';
}
AF.commands = function (app) {
  const out = [];
  AF.nav.forEach(g => g[1].forEach(n => out.push({ group: '页面', label: n[1], sub: '跳转到页面', icon: n[2], go: n[0] })));
  out.push({ group: '操作', label: '新建接口', sub: '用一句话描述需求', icon: 'spark', go: 'new' });
  app.st.items.forEach(it => out.push({ group: '接口', label: it.name, sub: AF.KIND[it.kind].label + ' · ' + it.method + ' ' + AF.KIND[it.kind].prefix + it.path, icon: AF.KIND[it.kind].icon, go: AF.KIND[it.kind].guide, param: it.id }));
  return out;
};
function closePalette(app) { const trig = 'palette-open'; app.st.palette = null; renderLayer(app); refocus(app, trig); }

function trapTab(app, e, sel) {
  const box = app.layer.querySelector(sel); if (!box) return;
  const f = box.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),pre[tabindex]');
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function bind(container, app) {
  container.addEventListener('click', e => {
    const el = e.target.closest('[data-go],[data-act]');
    if (!el || !container.contains(el)) return;
    if (el.tagName === 'A') e.preventDefault();
    if (el.dataset.go) { app.go(el.dataset.go, el.dataset.param || null); return; }
    const fn = AF.actions[el.dataset.act];
    if (!fn) throw new Error('未注册的操作：' + el.dataset.act);
    if (el.classList.contains('scrim') && e.target.closest('.modal')) return;
    fn(app, el.dataset.val == null ? null : el.dataset.val, el, e);
  });
  container.addEventListener('input', e => {
    const m = e.target.closest('[data-model]');
    if (!m) return;
    setPath(app.st, m.dataset.model, m.value);
    if (m.dataset.model === 'palette.q') { app.st.palette.i = 0; app.layer.querySelector('.cmd-list').innerHTML = paletteList(app); return; }
    if (m.dataset.model.indexOf('items.') === 0) markDirty(app);
    if (m.hasAttribute('data-rerender') && !e.isComposing) renderApp(app);
  });
  container.addEventListener('change', e => {
    const c = e.target.closest('[data-check]');
    if (c) { setPath(app.st, c.dataset.check, c.checked); renderApp(app); return; }
    const s = e.target.closest('select[data-model]');
    if (s && s.hasAttribute('data-rerender')) renderApp(app);
  });
  container.addEventListener('keydown', e => {
    const st = app.st;
    if (e.key === 'Escape') {
      if (st.palette) { e.preventDefault(); closePalette(app); } else if (st.modal) { e.preventDefault(); closeModal(app); } else if (st.drawer) { e.preventDefault(); closeDrawer(app); }
      return;
    }
    if (st.palette) {
      const n = st.palette.hits.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); st.palette.i = n ? (st.palette.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n : 0; app.layer.querySelector('.cmd-list').innerHTML = paletteList(app); }
      else if (e.key === 'Enter') { e.preventDefault(); const hit = st.palette.hits[st.palette.i]; if (hit) app.go(hit.go, hit.param || null); }
      return;
    }
    if (st.modal && e.key === 'Tab') { trapTab(app, e, '.modal'); return; }
    if (st.drawer && e.key === 'Tab') { trapTab(app, e, '.drawer'); return; }
    const t = e.target.closest('[role="tab"]');
    if (t && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const list = Array.from(t.parentNode.querySelectorAll('[role="tab"]')), j = list.indexOf(t), nx = list[(j + (e.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
      e.preventDefault(); nx.focus(); nx.click();
    }
  });
}
function markDirty(app) {
  if (app.st.dirty) return;
  app.st.dirty = true;
  const slot = app.main.querySelector('[data-dirty-slot]');
  if (slot) { slot.hidden = false; slot.innerHTML = dirtyBanner(app); }
}
function dirtyBanner(app) {
  const it = findItem(app, app.st.param), later = it.stage >= 3;
  return banner(later ? 'warning' : 'info', later ? 'alert' : 'info',
    later ? '线上生效的是 v' + it.version + '，这次的修改要存为新版本后才会体现在调用方拿到的内容里。' : '有未保存的修改。',
    btn(later ? '存为新版本' : '保存', { variant: 'secondary', act: later ? 'primary' : 'save-item', size: 'sm' }));
}

AF.mount = function (container, opts) {
  opts = opts || {};
  const app = { root: container, opts: opts, st: AF.initState(), main: null, layer: null };
  if (opts.state) Object.keys(opts.state).forEach(k => { app.st[k] = opts.state[k]; });
  if (opts.route) app.st.route = opts.route;
  if (opts.param) app.st.param = opts.param;
  container.classList.add('af', 'af-scope');
  app.later = (fn, ms) => { if (opts.static) fn(); else setTimeout(fn, ms); };
  app.go = (route, param) => {
    param = param || null;
    if (!Object.prototype.hasOwnProperty.call(AF.screens, route)) throw new Error('未注册的界面：' + route);
    if (AF.beforeGo && AF.beforeGo(app, route, param) === false) return false;
    app.st.route = route; app.st.param = param || null; app.st.modal = null; app.st.drawer = null; app.st.palette = null;
    if (app.opts.live) history.pushState(null, '', '#' + route + (param ? '/' + param : ''));
    renderApp(app); app.main.scrollTop = 0;
    return true;
  };
  bind(container, app);
  if (opts.live) {
    AF.app = app;
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (app.st.palette) closePalette(app); else { app.st.palette = { q: '', i: 0 }; renderLayer(app, '.cmd-input'); } }
    });
    window.addEventListener('popstate', () => {
      const r = AF.parseHash(location.hash);
      if (r.route !== app.st.route || r.param !== (app.st.param || null)) { app.st.route = r.route; app.st.param = r.param; app.st.modal = null; app.st.drawer = null; app.st.palette = null; renderApp(app); }
    });
  }
  renderApp(app);
  return app;
};

Object.assign(AF.actions, {
  skip: app => app.main.focus(),
  'modal-close': app => closeModal(app),
  'drawer-close': app => closeDrawer(app),
  'palette-open': app => { app.st.palette = { q: '', i: 0 }; renderLayer(app, '.cmd-input'); },
  'palette-close': app => closePalette(app),
  'help-open': app => openDrawer(app, 'help', {}, null),
  copy: (app, val) => { if (app.opts.static) return; navigator.clipboard.writeText(val).then(() => toast(app, '已复制'), () => toast(app, '复制失败，请手动选择文本复制', 'danger')); },
  stub: (app, val) => toast(app, '原型只演示界面，没有接入「' + val + '」的真实行为', 'info'),
  'go-item': (app, id) => { const it = findItem(app, id); app.go(app.st.mode[id] === 'expert' ? AF.KIND[it.kind].expert : AF.KIND[it.kind].guide, id); },
  'save-item': app => { app.st.dirty = false; renderApp(app); toast(app, '已保存'); }
});

AF.h = { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, check, sw, seg, tabs, panel, panelBody, band, empty, banner, pageHead, life, code, modal, drawer, sampleOf, clone, getPath, setPath, uid, statusOf, nextLabel, mini, findItem, toast, renderApp, renderLayer, openModal, closeModal, openDrawer, closeDrawer, markDirty, dirtyBanner };
})();
