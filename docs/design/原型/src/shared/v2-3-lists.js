/* ==========================================================================
   v2-3：已上线接口、调用追踪、调用方与密钥、语义配置、查询模板与指标
   ========================================================================== */
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, tabs, panel, empty, banner, pageHead, code, clone, band, drawer } = H;
const API_BASE = 'https://api-forge.example.com';

const OFF_KIND = { mock: '模拟数据', dbapi: '数据接口', client: '接入外部接口', forward: '组合接口' };
const CALLS = [286, 412, 388, 526, 460, 601, 540, 492, 633, 580, 441, 517];
const QPS = [3.2, 4.1, 3.8, 5.2, 4.6, 6.0, 5.4, 4.9, 6.3, 5.8, 4.4, 5.1];

/* ======================================================================
   已上线接口 v2
   ====================================================================== */
function offRow(o) {
  const ver = '<div class="off-ver"><span class="vercell">v' + o.version + '</span>' + (o.latest > o.version ? '<span class="vercell"><span class="new">可上架 v' + o.latest + '</span></span>' : '') + '</div>';
  const state = o.on ? tag('开放中', 'success') : tag('已下架', 'neutral');
  const acts = '<div class="rowact">' +
    btn('详情', { go: 'official-detail', param: o.id, size: 'xs', variant: 'secondary' }) +
    btn('交给 Agent', { act: 'off-handoff', val: o.id, size: 'xs', variant: 'secondary' }) +
    (o.latest > o.version ? btn('上架新版本', { act: 'official-newver', val: o.id, size: 'xs', variant: 'secondary' }) : '') +
    (o.on ? btn('下架', { act: 'off-take-down', val: o.id, size: 'xs', variant: 'secondary' }) : btn('重新上架', { act: 'off-reopen', val: o.id, size: 'xs', variant: 'secondary' })) +
    btn('删除', { act: 'off-delete', val: o.id, size: 'xs' }) + '</div>';
  return ['<span class="rowtitle">' + esc(o.name) + '</span><span class="sub">' + esc(o.desc || '') + (o.group ? ' · ' + esc(o.group) : '') + '</span>',
    pathOf(o.path), ver, '<span class="off-src">' + tag(OFF_KIND[o.source] || o.source, 'neutral') + '</span>', state, esc(o.updated), acts];
}
AF.screens.official = app => {
  const st = app.st;
  const state = st.query.offState || '', src = st.query.offSrc || '', q = (st.query.official || '').trim().toLowerCase();
  const all = st.official;
  const rows = all.filter(o => (!state || (state === 'on') === o.on) && (!src || o.source === src) && (!q || (o.name + ' ' + o.path).toLowerCase().includes(q)));
  const head = pageHead('已上线接口', '', '从模拟数据、数据接口、接入外部接口、组合接口上架，按版本快照对外服务。', btn('导出文档', { act: 'export-open', variant: 'secondary', icon: 'download' }) + btn('上架接口', { act: 'put-on-open', variant: 'primary', icon: 'globe' }));
  if (!all.length) return head + empty('globe', '还没有已上线的接口', '把做好的接口存为版本后在这里上架，调用方通过 /open 地址调用。', btn('上架第一个接口', { variant: 'primary', act: 'put-on-open', icon: 'globe' }));
  const toolbar = '<div class="toolbar">' + inp({ model: 'query.official', value: st.query.official || '', ph: '搜索名称或路径', attr: 'data-rerender aria-label="搜索名称或路径"' }) +
    seg([['', '全部'], ['on', '开放中'], ['off', '已下架']], state, 'official-state', { label: '按状态筛选' }) +
    sel([['', '全部来源'], ['mock', '模拟数据'], ['dbapi', '数据接口'], ['client', '接入外部接口'], ['forward', '组合接口']], { model: 'query.offSrc', value: src, attr: 'data-rerender aria-label="按来源筛选"' }) +
    '<span class="spacer"></span><span class="tag tag--neutral">调用日志已连接</span><span class="hint">' + rows.length + ' 个</span></div>';
  const list = rows.length ? panel('接口列表', '<div class="off-wrap">' + table(['接口', '调用地址', '版本', '来源', '状态', '更新', ''], rows.map(offRow), { label: '已上线接口列表' }) + '</div>', { flush: true, meta: '下架与删除分开操作' }) :
    empty('search', '没有匹配的接口', '换个关键词，或调整状态与来源筛选。', btn('清除筛选', { act: 'official-clear-all' }));
  const legend = '<p class="hint" style="padding:10px 2px 0">上线前会冻结来源版本快照；「下架」只暂停对外访问（可重新上架），「删除」不可恢复。</p>';
  return head + panel('', toolbar, { flush: true, label: '筛选' }) + list + legend;
};

/* 交给调用方与 Agent（抽屉） */
AF.drawers['off-handoff'] = (app, d) => {
  const o = app.st.official.find(x => x.id === d.payload.id);
  if (!o) throw new Error('找不到已上线接口：' + d.payload.id);
  const url = API_BASE + o.path;
  const curl = 'curl \\\n  ' + url + ' \\\n  -H "api-forge-key: <项目密钥>"';
  const prompt = '请调用接口「' + o.name + '」（' + o.method + ' ' + url + '）：在请求头带上 api-forge-key（环境变量 XINSD_PROJECT_KEY），按返回的字段处理结果。';
  return drawer({ id: 'dw-off-handoff', title: '交给调用方与 Agent', desc: o.name + ' · v' + o.version + ' · ' + (o.on ? '开放中' : '已下架'),
    body: '<div class="stack">' +
      panel('调用地址', '<div class="row">' + pathOf(o.path) + btn('复制地址', { act: 'copy', val: url, size: 'sm', icon: 'copy', variant: 'secondary' }) + '</div><p class="hint">请求头带 api-forge-key；密钥在「调用方与密钥」里创建项目后获取，明文只显示一次。</p>') +
      code(curl, { lang: 'http', bar: 'cURL 调用示例' }) +
      panel('给 Agent 用', code('export XINSD_API_URL=' + API_BASE + '\nexport XINSD_PROJECT_KEY=<项目密钥>', { lang: 'text', bar: '环境变量' }) +
        '<div class="row" style="margin-top:8px">' + btn('复制给 Agent 的指令', { act: 'copy', val: prompt, icon: 'copy', variant: 'secondary', size: 'sm' }) + btn('下载项目应用 Skill', { go: 'agent', icon: 'download', variant: 'secondary', size: 'sm' }) + '</div>' +
        '<p class="hint">Agent 侧使用项目应用 Skill；把这个项目当前绑定的接口与配额一起交付。</p>') +
      '<div class="row">' + btn('完成', { act: 'drawer-close', variant: 'primary' }) + '</div></div>' });
};

Object.assign(AF.actions, {
  'off-take-down': (app, id, el) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); H.openModal(app, 'confirm', { title: '下架「' + o.name + '」', text: '下架后 /open' + o.path + ' 立即不可用，调用方会收到 404；之后可以重新上架。', ok: '确认下架', act: 'off-take-down-ok', val: id, danger: true }, el); },
  'off-take-down-ok': (app, id) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); o.on = false; o.updated = '刚刚'; H.closeModal(app); H.renderApp(app); H.toast(app, '已下架，调用方会收到 404'); },
  'off-reopen': (app, id) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); o.on = true; o.updated = '刚刚'; H.renderApp(app); H.toast(app, '已重新上架'); },
  'off-delete': (app, id, el) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); H.openModal(app, 'confirm', { title: '删除「' + o.name + '」', text: '删除后不可恢复，调用方会收到 404，历史版本记录一并移除。', ok: '删除接口', act: 'off-delete-ok', val: id, danger: true }, el); },
  'off-delete-ok': (app, id) => { const st = app.st, i = st.official.findIndex(x => x.id === id); if (i < 0) throw new Error('找不到接口：' + id); st.official.splice(i, 1); H.closeModal(app); H.renderApp(app); H.toast(app, '接口已删除'); },
  'off-handoff': (app, id, el) => { H.openDrawer(app, 'off-handoff', { id }, el); },
  'trace-metric': (app, v) => { app.st.query.traceMetric = v; H.renderApp(app); },
  'trace-mode': (app, v) => { app.st.query.traceMode = v; H.renderApp(app); },
  'trace-drill': (app, name) => { app.st.query.traceApi = name; app.st.query.traceMode = 'time'; H.renderApp(app); },
  'trace-clear-api': app => { app.st.query.traceApi = ''; H.renderApp(app); },
  'trace-ai': (app, v, el) => H.openDrawer(app, 'ai-diagnose', {}, el),
  'trace-refresh': app => { H.toast(app, '已刷新（示例数据）', 'info'); H.renderApp(app); },
  'quota-save': (app, v) => H.toast(app, '配额已保存，按项目生效'),
  'app-reveal-key': (app, pid) => { app.st.keyReveal = app.st.keyReveal || {}; app.st.keyReveal[pid] = true; H.renderApp(app); },
  'app-hide-key': (app, pid) => { app.st.keyReveal = app.st.keyReveal || {}; app.st.keyReveal[pid] = false; H.renderApp(app); },
  'sem-try': app => { app.st.semTryQ = (app.st.sample.semTryQ || '').trim(); H.renderApp(app); },
  'sem-save': app => { H.toast(app, '语义配置已保存'); },
  'sem-autogen': app => { H.toast(app, '已按所选模型生成语义草稿，请逐项确认后保存', 'info'); }
});
const origAppResetOk = AF.actions['app-reset-ok'];
AF.actions['app-reset-ok'] = (app, id) => {
  origAppResetOk(app, id);
  app.st.keyReveal = app.st.keyReveal || {};
  app.st.keyReveal[id] = true;
  H.renderApp(app);
};

/* ======================================================================
   调用追踪 v2
   ====================================================================== */
function lineChart(vals, unit, name) {
  const w = 720, h = 200, l = 46, r = 14, t = 14, b = 28;
  const max = Math.max.apply(null, vals) * 1.12 || 1;
  const n = vals.length;
  const X = i => l + (w - l - r) * i / (n - 1);
  const Y = v => t + (h - t - b) * (1 - v / max);
  const pts = vals.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1));
  const area = 'M' + X(0).toFixed(1) + ',' + (h - b) + ' L' + pts.join(' L') + ' L' + X(n - 1).toFixed(1) + ',' + (h - b) + ' Z';
  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = max * i / 4, y = Y(v).toFixed(1);
    grid += '<line class="axis" x1="' + l + '" y1="' + y + '" x2="' + (w - r) + '" y2="' + y + '"/><text class="lbl" x="' + (l - 6) + '" y="' + (Number(y) + 3) + '" text-anchor="end">' + (max > 60 ? Math.round(v) : v.toFixed(1)) + '</text>';
  }
  const xl = [0, 3, 6, 9, 11].map(i => '<text class="lbl" x="' + X(i).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">T-' + (n - i) + '</text>').join('');
  const dots = vals.map((v, i) => '<circle class="dot" cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="' + (i === n - 1 ? 3.4 : 2.2) + '"/>').join('');
  const defs = '<defs><linearGradient id="v2ChartLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#255487"/><stop offset=".55" stop-color="#2F78B7"/><stop offset="1" stop-color="#0E9A94"/></linearGradient><linearGradient id="v2ChartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F78B7" stop-opacity=".26"/><stop offset=".7" stop-color="#0E9A94" stop-opacity=".06"/><stop offset="1" stop-color="#0E9A94" stop-opacity="0"/></linearGradient></defs>';
  return '<div class="trace-chart"><svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(name) + '趋势，最近一次 ' + vals[n - 1] + ' ' + esc(unit) + '">' + defs + grid + xl +
    '<path class="area" d="' + area + '"/><polyline class="line" points="' + pts.join(' ') + '"/>' + dots + '</svg></div>' +
    '<details class="chartdata"><summary>查看数据表</summary>' + table(['时间点', '数值（' + esc(unit) + '）'], vals.map((v, i) => ['T-' + (n - i), '<span class="mono">' + v + '</span>']), { label: name + '数据表' }) + '</details>';
}

AF.screens.trace = app => {
  const st = app.st, tab = st.pageTab['trace'] || 'stats';
  const okOnly = st.query.traceStatus || '';
  const mode = st.query.traceMode || 'time';
  const metric = st.query.traceMetric || 'calls';
  const drill = st.query.traceApi || '';
  const trace = AF.TRACE || [];
  const rows = trace.filter(r => (!okOnly || (okOnly === 'ok') === r.ok) && (!drill || r.name === drill));
  const stats = band([['调用量', '12,847', '次 / 24 小时'], ['失败率', '0.4%', '近 24 小时'], ['平均耗时', '86', 'ms'], ['P95', '210', 'ms'], ['P99', '340', 'ms'], ['峰值', '42', 'QPS']]);
  const head = pageHead('调用追踪', '', '已上线接口的调用量、耗时与调用链路。日志已接入 ES，保留 30 天。', btn('AI 诊断', { act: 'trace-ai', variant: 'secondary', icon: 'spark', size: 'sm' }) + btn('刷新', { act: 'trace-refresh', variant: 'secondary', size: 'sm', icon: 'refresh' }));
  const toolbar = '<div class="trace-controls">' + seg([['1h', '近 1 小时'], ['24h', '近 24 小时'], ['7d', '近 7 天'], ['all', '全部时间']], st.query.traceTime || '1h', 'trace-time', { label: '时间范围' }) +
    seg([['', '全部'], ['ok', '成功'], ['fail', '失败']], okOnly, 'trace-status', { label: '按状态筛选' }) +
    '<span class="spacer" style="flex:1"></span><span class="hint">示例数据</span></div>';
  let body;
  if (tab === 'stats') {
    const vals = metric === 'qps' ? QPS : CALLS, unit = metric === 'qps' ? 'QPS' : '次 / 5 分钟', title = metric === 'qps' ? 'QPS 峰值趋势' : '调用量趋势';
    const chart = panel(title, '<div class="trace-chart" style="padding:12px 16px 4px"><div><div style="font-size:var(--text-lg);font-weight:600">' + (metric === 'qps' ? '峰值 6.3' : '合计 6,371') + '<span class="hint" style="font-weight:400;margin-left:6px">' + (metric === 'qps' ? 'QPS' : '次 / 1 小时') + '</span></div><div class="hint">每 5 分钟一个点 · T-12 → T-1</div></div><span class="spacer"></span>' + seg([['calls', '调用量'], ['qps', 'QPS 峰值']], metric, 'trace-metric', { label: '图表指标' }) + '</div>' + lineChart(vals, unit, title) + '</div>', { flush: true, meta: '示例数据' });
    const tableBlock = table(['时间', '调用', '状态', '耗时', '错误信息', '来源 IP', ''], rows.map(r => {
      const i = trace.indexOf(r);
      return [esc(r.t), '<span class="rowtitle">' + esc(r.name) + '</span>', r.ok ? tag('成功', 'success') : tag('失败', 'danger'), '<span class="mono">' + r.ms + ' ms</span>', r.ok ? '<span class="hint">—</span>' : '<span class="sub danger-text">' + esc(r.err) + '</span>', '<span class="mono">' + esc(r.ip) + '</span>', '<div class="rowact">' + btn('链路', { act: 'trace-open', val: String(i), size: 'xs' }) + '</div>'];
    }), { label: '最近调用' });
    body = '<div class="stack">' + stats + chart + panel('最近调用', tableBlock, { flush: true, meta: rows.length + ' 条' }) + '</div>';
  } else {
    const modeSeg = seg([['time', '按时间'], ['api', '按接口']], mode, 'trace-mode', { label: '查看方式' });
    if (mode === 'api' && !drill) {
      const groups = {};
      rows.forEach(r => { const g = groups[r.name] = groups[r.name] || { calls: 0, fail: 0, ms: 0, last: r.t }; g.calls++; if (!r.ok) g.fail++; g.ms += r.ms; g.last = r.t; });
      const names = Object.keys(groups);
      body = '<div class="stack">' + panel('按接口统计', table(['接口', '调用次数', '失败', '平均耗时', '最近调用', ''], names.map(n => {
        const g = groups[n];
        return ['<span class="trace-api-name">' + esc(n) + '</span>', '<span class="mono">' + g.calls + '</span>', g.fail ? tag(g.fail + ' 次', 'danger') : tag('0 次', 'success'), '<span class="mono">' + Math.round(g.ms / g.calls) + ' ms</span>', '<span class="mono">' + esc(g.last) + '</span>', '<div class="rowact">' + btn('看调用', { act: 'trace-drill', val: n, size: 'xs' }) + '</div>'];
      }), { label: '按接口统计' }) + '<div class="panel-body"><span class="hint">按接口聚合当前时间范围内、符合状态筛选的调用；点「看调用」钻取到该接口的全部记录。</span></div>', { flush: true, meta: names.length + ' 个接口' }) + '</div>';
    } else {
      const drillBar = drill ? '<div class="trace-drill"><span class="hint">只看接口</span><span class="trace-api-name">' + esc(drill) + '</span>' + btn('查看全部接口', { act: 'trace-clear-api', size: 'xs' }) + '<span class="hint">共 ' + rows.length + ' 条调用</span></div>' : '';
      const tableBlock = table(['时间', '调用', '状态', '耗时', '错误信息', '来源 IP', ''], rows.map(r => {
        const i = trace.indexOf(r);
        return [esc(r.t), '<span class="rowtitle">' + esc(r.name) + '</span>', r.ok ? tag('成功', 'success') : tag('失败', 'danger'), '<span class="mono">' + r.ms + ' ms</span>', r.ok ? '<span class="hint">—</span>' : '<span class="sub danger-text">' + esc(r.err) + '</span>', '<span class="mono">' + esc(r.ip) + '</span>', '<div class="rowact">' + btn('链路', { act: 'trace-open', val: String(i), size: 'xs' }) + '</div>'];
      }), { label: '调用记录' });
      body = '<div class="stack">' + panel('', '<div class="row row--wrap" style="padding:10px 12px"><span class="hint">查看方式</span>' + modeSeg + '<span class="spacer" style="flex:1"></span><span class="hint">失败调用会标出第一个出错节点</span></div>' + drillBar + tableBlock, { flush: true, label: '链路追踪', meta: rows.length + ' 条' }) + '</div>';
    }
  }
  return head + tabs([['stats', '调用统计'], ['trace', '链路追踪']], tab, 'trace-tab', { label: '调用追踪' }) + toolbar +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + body + '</div>';
};
AF.drawers['ai-diagnose'] = app => drawer({ id: 'dw-ai-diag', title: 'AI 诊断', desc: '近 1 小时 · 2 次失败调用 · 示例数据',
  body: '<div class="stack">' +
    banner('warning', 'alert', '发现 2 个集中在失败调用上的问题，按影响面排序。') +
    panel('1. POST /open/risk/score · 502 Bad Gateway', '<p class="hint">14:30:44 失败，耗时 210 ms。上游风控服务返回 502；建议检查「接入外部接口 · 风控评分 v2」的地址与鉴权，或确认上游是否限流。</p><div class="row">' + btn('查看调用链路', { act: 'trace-open', val: '2', variant: 'secondary', size: 'sm' }) + btn('打开来源接口', { go: 'client-expert', param: 'c3', variant: 'secondary', size: 'sm' }) + '</div>') +
    panel('2. GET /open/dau · 数据库连接超时（5 秒）', '<p class="hint">14:24:10 失败，耗时 5005 ms。慢查询叠加连接池等待；建议检查订单库连接、为 login_day 建索引，或为该接口开启 Redis 结果缓存。</p><div class="row">' + btn('查看调用链路', { act: 'trace-open', val: '7', variant: 'secondary', size: 'sm' }) + btn('打开来源接口', { go: 'dbapi-guide', param: 'd1', variant: 'secondary', size: 'sm' }) + '</div>') +
    '<p class="hint">诊断由平台调用 /api/official-call-logs/ai-diagnose 生成；原型展示的是内置示例结论。</p></div>' });

/* ======================================================================
   调用方与密钥 v2
   ====================================================================== */
function boundOf(st, pid) {
  if (!st.bind) st.bind = {};
  if (!st.bind[pid]) { const p = st.projects.find(x => x.id === pid); st.bind[pid] = st.official.filter(o => o.on).slice(0, p ? p.apis : 0).map(o => o.id); }
  return st.bind[pid];
}
function quotaFor(st, pid, oid) {
  if (!st.quota) st.quota = {};
  if (!st.quota[pid]) st.quota[pid] = {};
  if (!st.quota[pid][oid]) st.quota[pid][oid] = { qps: '50', daily: '10000', conc: '10' };
  return st.quota[pid][oid];
}
function keyOf(st, pid) {
  if (!st.appkey) st.appkey = {};
  if (!st.appkey[pid]) { let s = ''; for (let i = 0; i < 16; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)]; st.appkey[pid] = 'afk_live_' + s; }
  return st.appkey[pid];
}
const maskKey = k => k.slice(0, 12) + '…' + k.slice(-4);

AF.screens.apps = app => {
  const st = app.st;
  const pid = st.pageTab['app'] || st.projects[0].id;
  const p = st.projects.find(x => x.id === pid);
  const q = (st.query.apps || '').trim().toLowerCase();
  const list = st.projects.filter(x => !q || x.name.toLowerCase().includes(q));
  const rail = panel('', '<div class="rail"><div class="rail-head"><h2>项目</h2></div><div class="rail-search">' + inp({ model: 'query.apps', value: st.query.apps || '', ph: '搜索项目', attr: 'data-rerender aria-label="搜索项目"' }) + '</div><div class="list">' +
    list.map(x => '<a class="rowitem" href="#apps" data-act="app-open" data-val="' + x.id + '" aria-current="' + (x.id === pid) + '"><span class="t">' + esc(x.name) + '</span><span class="tag ' + (x.enabled ? 'tag--success' : 'tag--neutral') + '">' + (x.enabled ? '已启用' : '已停用') + '</span></a>').join('') + '</div></div>', { flush: true, label: '项目列表' });
  let main;
  if (!p) {
    main = empty('key', '项目不存在', '它可能已被删除。', btn('新建项目', { variant: 'primary', act: 'new-app-open', icon: 'plus' }));
  } else {
    const bound = boundOf(st, pid);
    const reveal = !!(st.keyReveal && st.keyReveal[pid]);
    const key = keyOf(st, pid);
    const keyPanel = panel('api-forge-key', reveal
      ? '<div class="keyplate"><code class="keyval">' + esc(key) + '</code>' + btn('复制密钥', { act: 'copy', val: key, size: 'sm', icon: 'copy', variant: 'secondary' }) + btn('我已保存', { act: 'app-hide-key', val: pid, size: 'sm', variant: 'secondary' }) + '<span class="hint">明文仅在创建、重置或点「查看一次」后短暂显示；请保存到密钥管理工具，不要贴进代码仓库。</span></div>'
      : '<div class="keyplate"><code class="keyval">' + esc(maskKey(key)) + '</code>' + btn('查看一次', { act: 'app-reveal-key', val: pid, size: 'sm', icon: 'key', variant: 'secondary' }) + btn('重置密钥', { act: 'app-reset', val: pid, size: 'sm', variant: 'secondary' }) + '<span class="hint">明文默认隐藏；重置后旧密钥立即失效，正在使用的调用方会收到 401。</span></div>', { label: '项目密钥' });
    const rows = bound.map(oid => {
      const o = st.official.find(x => x.id === oid), qt = quotaFor(st, pid, oid);
      if (!o) return null;
      const qInput = (k, unit) => '<span class="quota-input">' + inp({ model: 'quota.' + pid + '.' + oid + '.' + k, value: qt[k], attr: 'aria-label="' + unit + '" inputmode="numeric"' }) + '<span class="unit">' + unit + '</span></span>';
      return ['<span class="rowtitle">' + esc(o.name) + '</span><span class="sub">今日放行 1,204 · 拦截 3</span>',
        '<span class="nowrap">' + method(o.method) + ' ' + pathOf(o.path) + '</span>',
        '<div class="quota-cell">' + qInput('qps', 'QPS') + qInput('daily', '每日') + qInput('conc', '并发') + btn('保存', { act: 'quota-save', val: pid + '.' + oid, size: 'xs', variant: 'secondary' }) + '</div>',
        '<div class="rowact">' + btn('详情', { go: 'official-detail', param: oid, size: 'xs' }) + btn('移除', { act: 'app-remove-api', val: oid, size: 'xs' }) + '</div>'];
    }).filter(Boolean);
    main = '<div class="stack">' +
      panel('项目信息', '<div class="project-head"><h2>' + esc(p.name) + '</h2>' + sw('projects.' + st.projects.indexOf(p) + '.enabled', p.enabled, '启用 ' + p.name) + '<span class="tag ' + (p.enabled ? 'tag--success' : 'tag--neutral') + '">' + (p.enabled ? '已启用' : '已停用') + '</span><span class="hint">' + (p.enabled ? '密钥有效，可调用已绑定接口' : '停用后密钥失效，调用方会收到 401') + '</span><span class="spacer" style="flex:1"></span>' + btn('添加接口', { act: 'app-add-open', val: pid, variant: 'secondary', icon: 'plus', size: 'sm' }) + btn('删除项目', { act: 'app-del', val: pid, size: 'sm' }) + '</div><p class="hint">' + esc(p.desc || '') + ' · 创建于 ' + esc(p.created) + ' · ' + esc(p.apis) + ' 个接口</p>', { label: '项目信息' }) +
      keyPanel +
      panel('已绑定接口 ' + bound.length, bound.length
        ? table(['接口', '调用地址', '调用配额（修改后点保存）', ''], rows, { label: '已绑定接口' })
        : '<div class="panel-body hint">还没有绑定接口。点「添加接口」把已上线的接口授权给这个项目。</div>', { label: '接口绑定', meta: bound.length ? '配额按项目生效' : '' }) +
      '</div>';
  }
  return pageHead('调用方与密钥', '', '给调用方或 Agent 发一把项目密钥，并限定它能调用哪些接口、每秒与每天能用多少。', btn('新建项目', { variant: 'primary', act: 'new-app-open', icon: 'plus' })) +
    '<div class="split">' + rail + main + '</div>';
};

/* ======================================================================
   语义配置 v2
   ====================================================================== */
const V2_SEM = {
  orders: { desc: '订单主表：一次交易一条记录，status 表示当前订单状态。', fields: [['id', 'varchar', '标识', '订单号', '—'], ['status', 'varchar', '维度', '订单状态', '—'], ['amount', 'decimal', '度量', '实付金额', 'SUM(amount) · 单位：元'], ['paid_at', 'datetime', '时间', '支付时间', '—']] },
  order_items: { desc: '订单明细：一单多行，qty 是购买数量。', fields: [['order_id', 'varchar', '标识', '订单号', '—'], ['sku', 'varchar', '属性', '商品编码', '—'], ['qty', 'int', '度量', '购买数量', 'SUM(qty)'], ['price', 'decimal', '度量', '单价', '—']] },
  users: { desc: '用户表：uid 是会员编号，vip 标记会员身份。', fields: [['uid', 'varchar', '标识', '用户编号', '—'], ['nickname', 'varchar', '属性', '昵称', '—'], ['vip', 'tinyint', '维度', '是否会员', '—'], ['created_at', 'datetime', '时间', '注册时间', '—']] },
  login_logs: { desc: '登录日志：一次登录一条，login_day 已按天归档。', fields: [['user_id', 'varchar', '标识', '用户编号', '—'], ['login_day', 'date', '时间', '登录日期', '—'], ['ip', 'varchar', '属性', '登录 IP', '—']] }
};
const ROLE_OPTS = [['度量', '度量（可以求和的数字）'], ['维度', '维度（用来分组/筛选）'], ['时间', '时间（日期或时间点）'], ['标识', '标识（唯一编号）'], ['属性', '属性（描述性文字）']];
AF.screens.semantics = app => {
  const st = app.st;
  const t = st.pageTab['sem'] || 'orders';
  const meta = V2_SEM[t];
  const P = 'sample.sem.' + t + '.';
  const val = (key, dflt) => { const v = H.getPath(st, 'sample.sem.' + t + '.' + key); return v != null ? v : dflt; };
  const rail = panel('', '<div class="rail"><div class="rail-head"><h2>数据库表</h2></div><div class="list">' +
    Object.keys(V2_SEM).map(x => '<a class="rowitem" href="#semantics" data-act="sem-open" data-val="' + x + '" aria-current="' + (x === t) + '"><span class="t mono">' + esc(x) + '</span><span class="tag tag--neutral">' + V2_SEM[x].fields.length + '</span></a>').join('') + '</div></div>', { flush: true, label: '选择数据库表' });

  const step1 = '<section class="sem-step"><div class="sem-step-head"><span class="no">1</span><h2>这张表是什么</h2><span class="meta">用一两句业务话说明，平台会用来理解提问背景</span></div>' +
    field('整表说明', ta({ model: P + 'desc', value: val('desc', meta.desc), rows: 2, attr: 'aria-label="整表说明"' }), { hint: '例如：订单主表，一次交易一条记录，status 表示当前订单状态。' }) + '</section>';

  const fields = meta.fields.map(f => {
    const k = P + f[0] + '.';
    const role = val(f[0] + '.role', f[2]);
    const name = val(f[0] + '.name', f[3]);
    const alias = val(f[0] + '.alias', f[4] === '—' ? '' : (f[0] === 'amount' ? '销售额、GMV、成交额' : ''));
    const metric = val(f[0] + '.metric', f[4] === '—' ? '' : f[4]);
    return '<div class="sem-fieldcard">' +
      '<div class="row"><div class="sem-fieldrow"><span class="fname">' + esc(f[0]) + '</span><span class="fmeta">' + esc(f[1]) + '</span></div><span class="spacer" style="flex:1"></span>' +
      sel(ROLE_OPTS, { model: k + 'role', value: role, attr: 'data-rerender aria-label="' + esc(f[0]) + ' 的语义角色"' }) + '</div>' +
      '<div class="formgrid" style="margin-top:8px">' + field('业务含义', inp({ model: k + 'name', value: name, attr: 'aria-label="' + esc(f[0]) + ' 的业务含义"' })) +
      field('口语别名（选填）', inp({ model: k + 'alias', value: alias, ph: '例如：销售额、GMV', attr: 'aria-label="' + esc(f[0]) + ' 的口语别名"' })) + '</div>' +
      '<details class="sem-advanced"><summary>高级：计算口径' + (metric ? '（已配置）' : '') + '</summary>' + field('计算口径', inp({ model: k + 'metric', value: metric, ph: role === '度量' ? '例如：SUM(amount)' : '—', attr: 'aria-label="' + esc(f[0]) + ' 的计算口径"' })) + '</details>' +
      '</div>';
  }).join('');
  const step2 = '<section class="sem-step"><div class="sem-step-head"><span class="no">2</span><h2>每个字段是什么意思</h2><span class="meta">' + meta.fields.length + ' 个字段 · 角色决定它能被怎么用</span></div>' +
    '<div class="sem-role-desc"><div><b>度量</b>：可以求和、求平均的数字，如金额、数量</div><div><b>维度</b>：用来分组或筛选，如状态、会员标记</div><div><b>时间</b>：日期或时间点，支持「最近 7 天」这类说法</div><div><b>标识 / 属性</b>：编号与描述性字段，用于定位与展示</div></div>' +
    '<div class="sem-fieldgrid">' + fields + '</div></section>';

  const step3 = '<section class="sem-step"><div class="sem-step-head"><span class="no">3</span><h2>业务黑话怎么理解</h2><span class="meta">把同事口语里的叫法，映射到字段或口径</span></div>' +
    table(['业务名词', '指向'], [['成交额 / 销售额', '<code>orders.amount</code> · SUM（已支付）'], ['没付款 / 待付款', "<code>orders.status</code> = 'PENDING'"], ['会员', '<code>users.vip</code> = 1']], { label: '业务名词映射' }) +
    '<div class="row" style="margin-top:8px">' + btn('添加名词识别', { act: 'stub', val: '添加名词识别', variant: 'secondary', size: 'sm', icon: 'plus' }) + '</div></section>';

  const tested = st.semTryQ || '';
  const testResult = tested ? '<div class="sem-test-result">' + (/成交额|销售额|GMV/i.test(tested)
    ? '「' + esc(tested) + '」→ 理解为 <code>orders.amount</code>（度量）· 计算口径 <code>SUM(amount)</code>' + (/7\s*天|近七天|最近一周/.test(tested) ? ' · 时间过滤 <code>paid_at ≥ 今天 − 7 天</code>' : '') + ' · 状态过滤 <code>status = PAID</code>。'
    : /没付款|未付款|待付款/.test(tested) ? '「' + esc(tested) + '」→ 理解为 <code>orders.status = PENDING</code>，按订单计数。'
      : /会员/.test(tested) ? '「' + esc(tested) + '」→ 理解为 <code>users.vip = 1</code>。'
        : '暂时没识别到已配置的业务名词。试着问「成交额」「没付款」「会员」。') + '</div>' : '';
  const step4 = '<section class="sem-step"><div class="sem-step-head"><span class="no">✓</span><h2>试问一句</h2><span class="meta">不保存也能先看它怎么理解</span></div>' +
    '<div class="sem-test">' + inp({ model: 'sample.semTryQ', value: (H.getPath(st, 'sample.semTryQ') || ''), ph: '例如：最近 7 天成交额', attr: 'aria-label="试问一句"' }) + btn('试着理解', { act: 'sem-try', icon: 'spark', variant: 'secondary' }) + '</div>' + testResult + '</section>';

  const main = '<div class="stack">' +
    panel('', '<div class="row row--wrap"><div class="mono" style="font-weight:600">' + esc(t) + '</div>' + tag('只读表', 'neutral') + '<span class="hint">' + esc(meta.desc) + '</span></div>', { flush: true, label: '当前表' }) +
    '<div class="sem-steps">' + step1 + step2 + step3 + step4 + '</div>' +
    '<div class="sem-savebar"><span class="hint">修改只影响自然语言取数对这个表的理解，不改数据库结构。</span><span class="spacer"></span>' + btn('重置示例改动', { act: 'sem-clear', variant: 'secondary', size: 'sm' }) + btn('保存语义配置', { act: 'sem-save', variant: 'primary', icon: 'check' }) + '</div></div>';

  return pageHead('语义配置', '', '用业务语言告诉平台每个字段是什么、怎么算，自然语言取数才能听懂。', btn('返回数据库实例', { go: 'instances', variant: 'secondary', size: 'sm', icon: 'arrow-left' }) + btn('自动生成语义', { act: 'sem-autogen', variant: 'secondary', size: 'sm', icon: 'spark' })) +
    '<div class="split">' + rail + main + '</div>';
};

/* ======================================================================
   查询模板与指标 v2
   ====================================================================== */
const V2_TPLS = [
  { id: 'tp1', q: '最近 7 天每天的成交额', type: '指标服务', verified: '已验证', published: '已发布', ds: '订单库（只读）', metric: 'SUM(amount) · 按天', tested: '12 月 16 日' },
  { id: 'tp2', q: '还没付款的订单有哪些', type: '查询模板', verified: '已验证', published: '已发布', ds: '订单库（只读）', metric: 'status = PENDING', tested: '12 月 16 日' },
  { id: 'tp3', q: '会员用户的昵称列表', type: '查询模板', verified: '已验证', published: '草稿', ds: '订单库（只读）', metric: 'users.vip = 1', tested: '12 月 15 日' },
  { id: 'tp4', q: '各状态的订单量分布', type: '查询模板', verified: '待验证', published: '草稿', ds: '订单库（只读）', metric: 'COUNT(*) · 按 status', tested: '—' }
];
AF.screens.library = app => {
  const st = app.st, tab = st.pageTab['library'] || 'all';
  const rows = V2_TPLS.filter(t => tab === 'all' || (tab === 'tpl' ? t.type === '查询模板' : t.type === '指标服务'));
  const body = rows.length ? table(['名称与业务问句', '口径摘要', '类型', '数据源', '验证状态', '发布状态', ''], rows.map(t => [
    '<span class="rowtitle">' + esc(t.q) + '</span>',
    '<span class="lib-extra"><code>' + esc(t.metric) + '</code></span>',
    tag(t.type, t.type === '指标服务' ? 'info' : 'neutral'), esc(t.ds),
    (t.verified === '已验证' ? tag('已验证', 'success') : tag('待验证', 'warning')) + '<span class="lib-extra">最近验证 ' + esc(t.tested) + '</span>',
    t.published === '已发布' ? tag('已发布', 'success') : tag('草稿', 'neutral'),
    '<div class="rowact">' + btn('试运行', { act: 'tpl-try', val: t.id, size: 'xs', variant: 'secondary' }) + btn('删除', { act: 'tpl-del', val: t.id, size: 'xs' }) + '</div>'
  ]), { label: '查询模板与指标列表' }) : empty('bookmark', '还没有模板', '在自然语言取数里把一次成功的取数存为查询模板，下次直接复用。', btn('去取数', { go: 'nl2data', variant: 'primary' }));
  return pageHead('查询模板与指标', '', '沉淀验证过的取数问句：查询模板直接复用，指标服务固定口径给报表和 Agent 调用。', btn('去取数', { go: 'nl2data', variant: 'secondary', icon: 'message', size: 'sm' }) + btn('新建资产', { act: 'stub', val: '新建资产', variant: 'secondary', icon: 'plus', size: 'sm' })) +
    tabs([['all', '全部', 4], ['tpl', '查询模板', 3], ['metric', '指标服务', 1]], tab, 'library-tab', { label: '模板类型' }) +
    panel('', body, { flush: true });
};
/* 语义配置清空示例改动 */
AF.actions['sem-clear'] = app => {
  const t = app.st.pageTab['sem'] || 'orders';
  Object.keys(app.st.sample).forEach(k => { if (k.indexOf('sem.' + t + '.') === 0) delete app.st.sample[k]; });
  app.st.semTryQ = '';
  H.renderApp(app);
  H.toast(app, '已恢复为示例语义', 'info');
};

})();
