
/* ===== 通用弹窗、抽屉与配套动作 ===== */
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, check, sw, panel, band, code, modal, drawer, empty, banner, sampleOf } = H;
const API_BASE = 'https://api-forge.example.com';

function cur(app) { return H.findItem(app, app.st.param); }
function findOff(app, id) { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到正式接口：' + id); return o; }
function nextOfficialId(st) { let n = 1; while (st.official.some(o => o.id === 'o' + n)) n++; return 'o' + n; }
function verTime(it, v) { return '12 月 ' + (18 - Math.max(0, it.version - v) * 2) + ' 日'; }
function curlItem(it) {
  const path = '/open' + it.path.replace(/\{(\w+)\}/g, (m, k) => (it.inputs || []).some(x => x.name === k) ? 'A20261217001' : k);
  let s = (it.method === 'GET' ? 'curl \\' : 'curl -X ' + it.method + ' ') + '\\\n  ' + API_BASE + path + ' \\\n  -H "api-forge-key: <你的密钥>"';
  if (it.method !== 'GET') {
    const body = {};
    (it.inputs || []).filter(x => x.in === 'body').forEach(x => { body[x.name] = /amount|qty|price/.test(x.name) ? 299 : x.name === 'code' ? '123456' : x.name === 'phone' ? '13800000000' : '示例值'; });
    if (Object.keys(body).length) s += ' \\\n  -H "Content-Type: application/json" \\\n  -d \'' + JSON.stringify(body) + '\'';
  }
  return s;
}
const HELP = [
  { re: /上线|发布/, a: '在接口的引导页一路「下一步」：确认字段 → 试运行 → 「存为版本」填版本说明 → 「上线」填发布说明。上架后把 /open 调用地址发给调用方就算完成。' },
  { re: /版本/, a: '每次「存为版本」都会冻结当前配置为一个版本；组合接口等引用处可以选择固定某个版本或跟随最新，改动不会悄悄影响调用方。' },
  { re: /令牌|agent|Agent/i, a: '在「Agent 接入」给 Agent 签发管理令牌：勾选资源范围和允许操作，令牌只在签发后显示一次，随时可以在列表里撤销。' },
  { re: /密钥|api-forge-key/i, a: '调用 /open 地址要带 api-forge-key 请求头。密钥按项目在「调用方与密钥」里签发，明文只显示一次，丢了就重置。' },
  { re: /sql|SQL|取数|查询/, a: '「自然语言取数」里直接用中文提问，平台生成只读 SQL 并返回结果；确认没问题可以一键「把这次取数变成接口」。' }
];

/* ---------- 弹窗 ---------- */
Object.assign(AF.modals, {
  version: (app, m) => {
    const it = H.findItem(app, m.id);
    return modal({ id: 'm-version', title: '发布新版本 v' + (it.version + 1),
      body: '<p class="hint">将冻结当前已保存的配置，引用处按所选版本快照执行。</p>' +
        field('版本说明', ta({ model: 'modal.note', value: m.note || '', rows: 3, ph: '例如：新增返回字段、修正 SQL、调整超时时间' }), { opt: true }) +
        '<p class="hint">先保存当前改动再生成版本，或直接发布。内容一致时不会产生新版本。</p>',
      foot: btn('取消', { act: 'modal-close' }) + '<div class="row">' + btn('直接发布', { act: 'pub-ok', val: 'direct' }) + btn('保存并发布', { act: 'pub-ok', val: 'save', variant: 'primary' }) + '</div>' });
  },
  online: (app, m) => {
    const it = H.findItem(app, m.id);
    return modal({ id: 'm-online', title: '上线「' + esc(it.name) + '」',
      body: '<p class="hint">上线后调用方通过 <code class="inline">' + pathOf('/open' + it.path) + '</code> 访问。发布说明会写进版本记录，调用方在文档里能看到。</p>' +
        field('发布说明', ta({ model: 'modal.note', value: m.note || '', rows: 3, ph: '例如：首次上线 / 修复返回结构' }), { req: true }) +
        '<p class="hint">调用方需要 api-forge-key 密钥，在「调用方与密钥」按项目签发。</p>',
      foot: btn('取消', { act: 'modal-close' }) + btn('确认上线', { act: 'online-ok', variant: 'primary' }) });
  },
  confirm: (app, m) => modal({ id: 'm-confirm', title: m.title, body: '<p class="hint">' + esc(m.text) + '</p>',
    foot: btn('取消', { act: 'modal-close' }) + btn(m.ok || '确认', { act: 'confirm-ok', val: m.val, variant: m.danger ? 'danger' : 'primary' }) }),
  unsaved: (app, m) => modal({ id: 'm-unsaved', title: '未保存的修改',
    body: banner('warning', 'alert', '当前页面有未保存的修改。离开前可以保存，或放弃修改。'),
    foot: btn('继续编辑', { act: 'modal-close' }) + '<div class="row">' + btn('放弃并离开', { act: 'unsaved-leave' }) + btn('保存并离开', { act: 'unsaved-save', variant: 'primary' }) + '</div>' }),
  'import-openapi': () => modal({ id: 'm-import', title: '导入 OpenAPI',
    body: '<p class="hint">选择 OpenAPI 3.0 的 .json / .yaml 文件。导入后每个路径生成一个接口草稿，可以在引导模式里继续完善。</p>' +
      field('文件', inp({ value: '尚未选择文件（原型不读取本地文件）', readonly: true })) + '<p class="hint">也可以回到工作台用一句话描述需求，AI 同样能生成草稿。</p>',
    foot: btn('取消', { act: 'modal-close' }) + btn('开始导入', { act: 'import-run', variant: 'primary' }) }),
  'to-api': (app, m) => {
    const r = app.st.nl.result;
    if (!r) throw new Error('没有可用的取数结果');
    return modal({ id: 'm-toapi', title: '把这次取数变成接口',
      body: '<p class="hint">把这条 SQL 存成一个数据接口草稿：调用方传参数，平台执行只读查询返回结果。创建后到引导页继续完善。</p>' +
        '<div class="formgrid">' + field('接口名称', inp({ model: 'modal.apiName', value: m.apiName || r.q, attr: 'aria-label="接口名称"' }), { req: true }) +
        field('路径', inp({ model: 'modal.apiPath', value: m.apiPath || '/nl/' + Date.now().toString(36).slice(-5), attr: 'aria-label="路径"' }), { req: true, hint: '实际调用地址为 /db + 路径' }) + '</div>' +
        code(r.sql, { lang: 'sql', bar: 'SQL · 只读' }),
      foot: btn('取消', { act: 'modal-close' }) + btn('创建接口草稿', { act: 'to-api-ok', variant: 'primary', icon: 'plus' }) });
  },
  'official-put-on': (app, m) => {
    const kind = m.src || 'mock';
    const cands = app.st.items.filter(it => it.kind === kind && it.version >= 1);
    const it = cands.find(x => x.id === m.oid);
    const vers = it ? Array.from({ length: it.version }, (_, i) => [String(i + 1), 'v' + (i + 1) + (i + 1 === it.version ? '（最新）' : '')]) : [];
    return modal({ id: 'm-puton', title: '上架正式接口',
      body: '<div class="formgrid">' +
        field('来源类型', sel([['mock', '模拟数据'], ['client', '接入外部接口'], ['dbapi', '数据接口'], ['forward', '组合接口']], { model: 'modal.src', value: kind, attr: 'data-rerender aria-label="来源类型"' })) +
        (cands.length ? field('选择接口', sel(cands.map(x => [x.id, x.name + ' · v' + x.version]), { model: 'modal.oid', value: m.oid || cands[0].id, attr: 'data-rerender aria-label="选择接口"' })) : '<p class="hint">该类型还没有存过版本的接口。先去做完并「存为版本」。</p>') +
        (vers.length ? field('上架哪个版本', sel(vers, { model: 'modal.ver', value: m.ver || String(it.version), attr: 'aria-label="上架版本"' }), { hint: 'DB API、接入外部接口、组合接口上架的是固定版本快照。' }) : '') +
        field('版本说明', ta({ model: 'modal.note', value: m.note || '', rows: 2, ph: '例如：首次上架 / 修复返回结构' }), { req: true }) + '</div>',
      foot: btn('取消', { act: 'modal-close' }) + (cands.length ? btn('上架', { act: 'put-on-ok', variant: 'primary', icon: 'globe' }) : '') });
  },
  'export-doc': (app, m) => modal({ id: 'm-export', title: '批量导出接口文档',
    body: field('格式', sel([['openapi', 'OpenAPI 3.0 (.json)'], ['md', 'Markdown (.md)']], { model: 'modal.fmt', value: m.fmt || 'openapi' })) +
      '<p class="hint">导出当前「开放中」的接口；含请求参数、返回示例与调用示例。</p>',
    foot: btn('取消', { act: 'modal-close' }) + btn('导出', { act: 'export-run', variant: 'primary', icon: 'download' }) }),
  'new-app': (app, m) => modal({ id: 'm-newapp', title: '新建项目应用',
    body: '<div class="formgrid">' + field('项目名称', inp({ model: 'modal.name', value: m.name || '', ph: '例如 移动端' }), { req: true }) +
      field('说明', ta({ model: 'modal.desc', value: m.desc || '', rows: 2, ph: '给谁用、接哪些接口' }), { opt: true }) + '</div>' +
      '<p class="hint">创建后立即签发 api-forge-key，明文只显示一次。</p>',
    foot: btn('取消', { act: 'modal-close' }) + btn('创建并签发密钥', { act: 'new-app-ok', variant: 'primary' }) }),
  'app-add-api': (app, m) => {
    const st = app.st;
    const pid = m.pid || st.pageTab['app'] || (st.projects[0] || {}).id;
    const list = st.bind && st.bind[pid] ? st.bind[pid] : [];
    const cands = st.official.filter(o => o.on && !list.includes(o.id));
    return modal({ id: 'm-addapi', title: '添加正式接口',
      body: cands.length ? field('选择接口', sel(cands.map(o => [o.id, o.name + ' · v' + o.version + '（' + o.method + ' ' + o.path + '）']), { model: 'modal.oid', value: m.oid || cands[0].id, attr: 'aria-label="选择接口"' }), { hint: '只有「开放中」的接口能授权给项目。' }) : '<p class="hint">没有可授权的接口：先把接口上架并开放。</p>',
      foot: btn('取消', { act: 'modal-close' }) + (cands.length ? btn('添加', { act: 'app-add-ok', val: pid, variant: 'primary' }) : '') });
  },
  'new-instance': (app, m) => modal({ id: 'm-inst', title: '新建数据库实例',
    body: '<div class="formgrid">' + field('实例名称', inp({ model: 'modal.name', value: m.name || '', ph: '例如 报表库（只读）' }), { req: true }) +
      field('实例类型', sel([['MySQL', 'MySQL'], ['PostgreSQL', 'PostgreSQL'], ['MongoDB', 'MongoDB'], ['Redis', 'Redis']], { model: 'modal.instType', value: m.instType || 'MySQL' })) +
      field('连接地址', inp({ model: 'modal.addr', value: m.addr || '', ph: 'host:port' }), { req: true }) +
      field('用户名', inp({ model: 'modal.user', value: m.user || '' }), { req: true }) +
      field('密码', inp({ model: 'modal.pwd', value: '', attr: 'type="password"' }), { req: true, hint: '仅用于验证连接，保存后加密存储，不进入接口配置。' }) + '</div>',
    foot: btn('取消', { act: 'modal-close' }) + btn('验证并保存', { act: 'inst-ok', variant: 'primary' }) }),
  'new-webhook': (app, m) => modal({ id: 'm-wh', title: '新建 Webhook',
    body: '<div class="formgrid">' + field('名称', inp({ model: 'modal.name', value: m.name || '', ph: '例如：运维群机器人' }), { req: true }) +
      field('回调地址', inp({ model: 'modal.url', value: m.url || '', ph: 'https://…' }), { req: true }) +
      field('签名密钥', inp({ model: 'modal.secret', value: m.secret || '' }), { opt: true, hint: '设置后用 HMAC-SHA256 签名推送。' }) + '</div>' +
      '<div class="checks">' + check('定时任务完成', 'modal.evTask', m.evTask !== false) + check('正式接口 5xx 失败', 'modal.ev5xx', m.ev5xx !== false) + '</div>',
    foot: btn('取消', { act: 'modal-close' }) + btn('创建', { act: 'wh-ok', variant: 'primary' }) }),
  'revoke-token': (app, m) => {
    const t = app.st.tokens.find(x => x.id === m.id); if (!t) throw new Error('找不到令牌：' + m.id);
    return modal({ id: 'm-revoke', title: '撤销「' + esc(t.name) + '」', body: '<p class="hint">撤销「' + esc(t.name) + '」后，使用它的 agent 将失去访问权限。继续撤销？</p>',
      foot: btn('取消', { act: 'modal-close' }) + btn('撤销', { act: 'revoke-ok', val: m.id, variant: 'danger' }) });
  }
});

/* ---------- 抽屉 ---------- */
Object.assign(AF.drawers, {
  share: (app, d) => {
    const it = H.findItem(app, d.payload.id);
    return drawer({ id: 'dw-share', title: '交给调用方', desc: '复制调用地址和示例，发给前端或 Agent 即可开始联调。',
      body: '<div class="stack">' +
        panel('调用地址', '<div class="row">' + pathOf('/open' + it.path) + btn('复制', { act: 'copy', val: API_BASE + '/open' + it.path, size: 'sm', icon: 'copy', variant: 'secondary' }) + '</div>' +
          '<p class="hint">请求头带 api-forge-key：' + esc(API_BASE + '/open' + it.path) + '</p>') +
        code(curlItem(it), { lang: 'http', bar: 'cURL 调用示例' }) +
        panel('给 AI Agent 用', code('export XINSD_API_URL=' + API_BASE + '\nexport XINSD_PROJECT_KEY=<项目密钥>', { lang: 'other', bar: '环境变量' }) +
          '<p class="hint">下载项目应用 Skill 放进 Agent，配置这两个环境变量即可调用本项目全部已上架接口。</p>' +
          '<div class="row">' + btn('打开 Agent 接入', { go: 'agent', variant: 'secondary', size: 'sm' }) + '</div>') +
        '<div class="row">' + btn('完成', { act: 'share-done', variant: 'primary' }) + '<span class="hint">上线流程最后一步：调用方拿到地址和密钥就能调用。</span></div></div>' });
  },
  help: (app) => {
    const st = app.st;
    if (!st.help) st.help = { turns: [], busy: false };
    const h = st.help;
    const thread = h.turns.length
      ? h.turns.map(t => '<div class="msg ' + (t.role === 'q' ? 'msg-q' : '') + '"><p>' + esc(t.text) + '</p></div>').join('')
      : '<p class="hint">你想了解哪个操作？</p>';
    return drawer({ id: 'dw-help', title: '平台问答', desc: '当前页面 · ' + esc(AF.ROUTE_LABEL[st.route] || st.route),
      body: '<div class="nl-thread" role="log" aria-label="问答记录">' + thread + (h.busy ? '<p class="hint" role="status">正在查阅手册并生成回答…</p>' : '') + '</div>' +
        '<div class="composer"><label class="skip-link" for="help-q">平台使用问题</label>' +
        ta({ model: 'help.q', value: '', rows: 2, ph: '询问平台操作，或继续追问…', attr: 'id="help-q" aria-label="平台使用问题"' }) +
        '<div class="row">' + btn('提问', { act: 'help-send', variant: 'primary', icon: 'send' }) + '</div></div>' });
  },
  curl: (app, d) => {
    const o = findOff(app, d.payload.id);
    return drawer({ id: 'dw-curl', title: 'cURL 调用示例', desc: o.name + ' · v' + o.version,
      body: '<div class="stack">' + code(curlForOff(o), { lang: 'http', bar: 'cURL' }) +
        '<p class="hint">把 &lt;你的密钥&gt; 换成项目的 api-forge-key；密钥在「调用方与密钥」里签发，明文只显示一次。</p></div>' });
  },
  'trace-detail': (app, d) => {
    const r = AF.TRACE[d.payload.i];
    if (!r) throw new Error('找不到调用记录：' + d.payload.i);
    const slow = Math.max.apply(null, r.nodes.map(n => n[1]));
    return drawer({ id: 'dw-trace', title: '调用链路（' + r.nodes.length + ' 个节点，总耗时 ' + r.ms + ' ms）', desc: r.t + ' · ' + r.name,
      body: '<div class="stack">' + (!r.ok ? banner('danger', 'alert', esc(r.err)) : '') +
        band([['结果', r.ok ? '成功' : '失败'], ['总耗时', r.ms + ' ms'], ['来源 IP', r.ip]]) +
        r.nodes.map((n, i) => '<div class="listrow"><span class="mono">' + (i + 1).toString().padStart(2, '0') + '</span><div class="grow"><div class="title">' + esc(n[0]) + '</div></div>' +
          (!r.ok && n[1] === slow ? tag('出错', 'danger') : '') + '<span class="mono">' + n[1] + ' ms</span></div>').join('') + '</div>' });
  },
  'ver-view': (app, d) => {
    const it = cur(app), n = Number(d.payload.n);
    const note = (app.st.notes[it.id] || [])[n - 1] || '—';
    return drawer({ id: 'dw-ver', title: '版本详情 v' + n, desc: it.name,
      body: '<div class="stack">' + band([['版本', 'v' + n], ['状态', n === it.version ? '生效中' : '历史版本'], ['发布时间', verTime(it, n)]]) +
        panel('版本说明', '<p>' + esc(note) + '</p>') + '</div>' });
  },
  'ver-diff': (app, d) => {
    const it = cur(app), n = Number(d.payload.n);
    if (n <= 1) return drawer({ id: 'dw-verdiff', title: '版本差异', desc: it.name, body: '<p class="hint">这是第一个版本，没有可对比的上一版。</p><p class="hint">' + esc(((app.st.notes[it.id] || [])[0]) || '首次发布') + '</p>' });
    const notes = app.st.notes[it.id] || [];
    return drawer({ id: 'dw-verdiff', title: '版本差异 v' + (n - 1) + ' → v' + n, desc: it.name,
      body: table(['字段', 'v' + (n - 1), 'v' + n], [['版本说明', notes[n - 2] || '—', notes[n - 1] || '—'], ['返回字段', (n - 1) + ' 个字段', n + ' 个字段'], ['调用方引用', '不变', '不变']], { label: '版本差异' }) });
  },
  'item-view': (app, d) => {
    const it = H.findItem(app, d.payload.id), K = AF.KIND[it.kind];
    return drawer({ id: 'dw-item', title: it.name, desc: K.label + ' · v' + it.version,
      body: '<div class="stack">' + band([['方法', it.method], ['路径', K.prefix + it.path], ['分组', it.group || '—'], ['状态', it.stage >= 4 ? '已上线' : it.stage >= 2 ? '待上线' : '草稿']]) +
        '<p class="hint">' + esc(it.desc || '') + '</p>' +
        '<div class="row">' + btn('打开编辑页', { go: K.guide, param: it.id, variant: 'primary', size: 'sm' }) + btn('关闭', { act: 'drawer-close' }) + '</div></div>' });
  }
});
function curlForOff(o) {
  let s = (o.method === 'GET' ? 'curl \\' : 'curl -X ' + o.method + ' ') + '\\\n  ' + API_BASE + o.path.replace(/\{id\}/, 'A20261217001') + ' \\\n  -H "api-forge-key: <你的密钥>"';
  if (o.method === 'POST') s += ' \\\n  -H "Content-Type: application/json" \\\n  -d \'{"orderId":"A20261217001","amount":299}\'';
  return s;
}

/* ---------- 动作 ---------- */
Object.assign(AF.actions, {
  'pub-ok': (app, mode) => {
    const m = app.st.modal, it = H.findItem(app, m.id);
    const note = (m.note || '').trim();
    if (!app.st.notes[it.id]) app.st.notes[it.id] = [];
    app.st.notes[it.id].push(note || '更新配置');
    it.version += 1; it.stage = Math.max(it.stage, 2); it.updated = '刚刚';
    if (mode === 'save') app.st.dirty = false;
    H.closeModal(app); H.renderApp(app); H.toast(app, '已存为版本 v' + it.version + (mode === 'save' ? '，改动已保存' : ''));
  },
  'online-ok': app => {
    const m = app.st.modal, it = H.findItem(app, m.id);
    const note = (m.note || '').trim();
    if (!note) { H.toast(app, '请填写发布说明', 'danger'); return; }
    const st = app.st;
    st.official.push({ id: nextOfficialId(st), name: it.name, method: it.method, path: '/open' + it.path, source: it.kind, sourceName: it.name, version: it.version, latest: it.version, on: true, group: it.group, desc: it.desc, updated: '刚刚' });
    it.stage = 4; it.updated = '刚刚';
    H.closeModal(app); H.renderApp(app); H.toast(app, '已上线，把调用信息发给调用方');
    H.openDrawer(app, 'share', { id: it.id });
  },
  'confirm-ok': (app, val, el) => {
    const m = app.st.modal;
    if (!m || !m.act || !AF.actions[m.act]) throw new Error('确认动作未注册：' + (m && m.act));
    AF.actions[m.act](app, m.val, el, {});
    if (app.st.modal) H.closeModal(app);
  },
  'unsaved-leave': app => { const m = app.st.modal; app.st.dirty = false; H.closeModal(app); app.go(m.go, m.param); },
  'unsaved-save': app => { const m = app.st.modal; app.st.dirty = false; H.closeModal(app); app.go(m.go, m.param); H.toast(app, '已保存'); },
  'import-run': app => { H.closeModal(app); H.toast(app, '原型不解析文件。试试工作台的「一句话新建」，同样能得到草稿。', 'info'); },
  'export-run': app => { const f = app.st.modal.fmt || 'openapi'; H.toast(app, '原型不生成文件；正式版会下载 ' + (f === 'md' ? 'Markdown 文档' : 'OpenAPI JSON') + '。', 'info'); },
  'to-api-ok': app => {
    const st = app.st, m = st.modal, r = st.nl.result;
    if (!r) throw new Error('没有可用的取数结果');
    const name = (m.apiName || '').trim(); if (!name) { H.toast(app, '请填写接口名称', 'danger'); return; }
    const path = (m.apiPath || '').trim(); if (!path.startsWith('/')) { H.toast(app, '路径要以 / 开头', 'danger'); return; }
    const id = AF.nextId('dbapi');
    st.items.push({ id, kind: 'dbapi', name, desc: '来自自然语言取数：' + r.q, method: 'GET', path, group: '报表', stage: 0, version: 0, updated: '刚刚', trial: null, instance: st.nl.ds, sql: r.sql, inputs: [], outputs: r.cols.map(c => ({ name: c, type: 'string', sample: '示例值', note: '示例列，请在引导页核对类型' })) });
    H.closeModal(app); app.go('dbapi-guide', id); H.toast(app, '已创建接口草稿，到引导页核对字段');
  },
  'put-on-ok': app => {
    const st = app.st, m = st.modal;
    const it = st.items.find(x => x.id === m.oid); if (!it) throw new Error('请选择要上架的接口');
    const note = (m.note || '').trim(); if (!note) { H.toast(app, '请填写版本说明', 'danger'); return; }
    const ver = Number(m.ver || it.version) || it.version;
    const id = nextOfficialId(st);
    st.official.push({ id, name: it.name, method: it.method, path: '/open' + it.path, source: it.kind, sourceName: it.name, version: ver, latest: ver, on: true, group: it.group, desc: it.desc, updated: '刚刚' });
    H.closeModal(app); H.renderApp(app); H.toast(app, '已上架 ' + it.name + ' v' + ver);
    app.go('official-detail', id);
  },
  'new-app-ok': app => {
    const st = app.st, m = st.modal;
    const name = (m.name || '').trim(); if (!name) { H.toast(app, '请填写项目名称', 'danger'); return; }
    let n = 1; while (st.projects.some(p => p.id === 'p' + n)) n++;
    const p = { id: 'p' + n, name, enabled: true, apis: 0, desc: (m.desc || '').trim(), created: '刚刚' };
    st.projects.push(p);
    if (!st.appkey) st.appkey = {};
    let s = ''; for (let i = 0; i < 16; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)];
    st.appkey[p.id] = 'afk_live_' + s;
    st.pageTab['app'] = p.id;
    H.closeModal(app); H.renderApp(app); H.toast(app, '已创建项目并签发密钥，明文仅展示一次');
  },
  'app-add-ok': (app, pid) => {
    const st = app.st, m = st.modal, oid = m.oid;
    if (!oid) { H.toast(app, '请选择接口', 'danger'); return; }
    if (!st.bind) st.bind = {};
    if (!st.bind[pid]) st.bind[pid] = [];
    if (st.bind[pid].includes(oid)) { H.toast(app, '该接口已绑定', 'info'); return; }
    st.bind[pid].push(oid);
    const p = st.projects.find(x => x.id === pid); if (p) p.apis += 1;
    H.closeModal(app); H.renderApp(app); H.toast(app, '已授权给项目');
  },
  'inst-ok': app => {
    const st = app.st, m = st.modal;
    const name = (m.name || '').trim(), addr = (m.addr || '').trim();
    if (!name || !addr) { H.toast(app, '请填写实例名称和连接地址', 'danger'); return; }
    if (!st.instExtra) st.instExtra = [];
    let n = st.instExtra.length + 1;
    st.instExtra.push({ id: 'x' + n, type: m.instType || 'MySQL', name, addr, user: (m.user || '').trim() || '—', ok: true });
    H.closeModal(app); H.renderApp(app); H.toast(app, '实例已保存（示例连接验证通过）');
  },
  'wh-ok': app => {
    const st = app.st, m = st.modal;
    const name = (m.name || '').trim(), url = (m.url || '').trim();
    if (!name || !url) { H.toast(app, '请填写名称和回调地址', 'danger'); return; }
    if (!st.webExtra) st.webExtra = [];
    const events = []; if (m.evTask !== false) events.push('定时任务完成'); if (m.ev5xx !== false) events.push('正式接口 5xx');
    if (!events.length) { H.toast(app, '至少订阅一种事件', 'danger'); return; }
    let n = st.webExtra.length + 1;
    st.webExtra.push({ id: 'w' + n, name, url, secret: !!(m.secret || '').trim(), events, on: true });
    H.closeModal(app); H.renderApp(app); H.toast(app, 'Webhook 已创建');
  },
  'new-app-open': (app, v, el) => H.openModal(app, 'new-app', {}, el, '.modal input'),
  'share-open': (app, id, el) => { H.findItem(app, id); H.openDrawer(app, 'share', { id }, el); },
  'import-openapi': (app, v, el) => H.openModal(app, 'import-openapi', {}, el, '.modal input'),
  'revoke-ok': (app, id) => {
    const st = app.st, i = st.tokens.findIndex(x => x.id === id); if (i < 0) throw new Error('找不到令牌：' + id);
    st.tokens.splice(i, 1);
    H.closeModal(app); H.renderApp(app); H.toast(app, '令牌已撤销');
  },
  'share-done': app => { H.closeDrawer(app); H.toast(app, '调用信息已就绪，发给调用方即可'); },
  'help-send': app => {
    const st = app.st;
    if (!st.help) st.help = { turns: [], busy: false };
    const h = st.help, q = (st.help && st.help.q || '').trim();
    if (!q) { H.toast(app, '先输入问题', 'info'); return; }
    h.turns.push({ role: 'q', text: q }); h.busy = true; h.q = '';
    H.renderLayer(app);
    app.later(() => {
      const hit = HELP.find(x => x.re.test(q));
      h.turns.push({ role: 'a', text: hit ? hit.a : '手册里没有覆盖到这个问题。你可以换个说法，或到真实环境的「平台问答」再问一次。' });
      h.busy = false; H.renderLayer(app);
    }, 600);
  },
});
})();
