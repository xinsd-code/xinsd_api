
/* ===== B 类换壳页：正式接口 / 调用方 / 追踪 / 任务 / 测试 / 实例 / 语义 / 模板 / 模型 / Webhook / 审计 ===== */
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, tabs, panel, empty, banner, pageHead, band, code } = H;
const API_BASE = 'https://api-forge.example.com';

/* ---------- 示例数据（界面内全部为示例） ---------- */
const OFFSRC = { mock: 'Mock', dbapi: 'DB API', client: 'API 接入', forward: 'API 编排' };
const QPS = [3.2, 4.1, 3.8, 5.2, 4.6, 6.0, 5.4, 4.9, 6.3, 5.8, 4.4, 5.1];
const CALLS = [286, 412, 388, 526, 460, 601, 540, 492, 633, 580, 441, 517];
const TRACE = [
  { t: '14:32:05', name: 'GET /open/orders/{id}', ok: true, ms: 86, ip: '10.8.2.14', nodes: [['网关鉴权', 2], ['Mock 快照 · 订单详情 v3', 64], ['响应组装', 4]] },
  { t: '14:31:58', name: 'GET /open/dau', ok: true, ms: 52, ip: '10.8.3.77', nodes: [['网关鉴权', 1], ['Redis 缓存命中', 2], ['DB API · 近 7 天日活 v4', 46], ['响应组装', 3]] },
  { t: '14:30:44', name: 'POST /open/risk/score', ok: false, ms: 210, ip: '10.8.9.3', err: '上游返回 502 Bad Gateway', nodes: [['网关鉴权', 2], ['API 接入 · 风控评分 v2', 205], ['错误响应', 3]] },
  { t: '14:29:12', name: 'GET /open/order-detail', ok: true, ms: 187, ip: '10.8.2.14', nodes: [['网关鉴权', 2], ['编排 · 订单详情聚合 v2', 180], ['响应组装', 5]] },
  { t: '14:28:03', name: 'GET /open/users/{id}', ok: true, ms: 132, ip: '10.8.7.51', nodes: [['网关鉴权', 1], ['API 接入 · 用户信息 v2', 128], ['响应组装', 3]] },
  { t: '14:26:47', name: 'GET /open/stream/notifications', ok: true, ms: 18, ip: '10.8.2.14', nodes: [['网关鉴权', 1], ['SSE · 实时通知流 v2', 15], ['首块推送', 2]] },
  { t: '14:25:31', name: 'GET /open/orders/{id}', ok: true, ms: 64, ip: '10.8.2.14', nodes: [['网关鉴权', 2], ['Mock 快照 · 订单详情 v3', 58], ['响应组装', 4]] },
  { t: '14:24:10', name: 'GET /open/dau', ok: false, ms: 5005, ip: '10.8.3.77', err: '数据库连接超时（5 秒）', nodes: [['网关鉴权', 1], ['DB API · 近 7 天日活 v4', 5000], ['错误响应', 4]] }
];
const SEM = {
  orders: { desc: '订单主表：一次交易一条记录，status 表示当前订单状态。', fields: [['id', 'varchar', '标识', '订单号', '—'], ['status', 'varchar', '维度', '订单状态', '—'], ['amount', 'decimal', '度量', '实付金额', 'SUM(amount) · 单位：元'], ['paid_at', 'datetime', '时间', '支付时间', '—']] },
  order_items: { desc: '订单明细：一单多行，qty 是购买数量。', fields: [['order_id', 'varchar', '标识', '订单号', '—'], ['sku', 'varchar', '属性', '商品编码', '—'], ['qty', 'int', '度量', '购买数量', 'SUM(qty)'], ['price', 'decimal', '度量', '单价', '—']] },
  users: { desc: '用户表：uid 是会员编号，vip 标记会员身份。', fields: [['uid', 'varchar', '标识', '用户编号', '—'], ['nickname', 'varchar', '属性', '昵称', '—'], ['vip', 'tinyint', '维度', '是否会员', '—'], ['created_at', 'datetime', '时间', '注册时间', '—']] },
  login_logs: { desc: '登录日志：一次登录一条，login_day 已按天归档。', fields: [['user_id', 'varchar', '标识', '用户编号', '—'], ['login_day', 'date', '时间', '登录日期', '—'], ['ip', 'varchar', '属性', '登录 IP', '—']] }
};
const INSTANCES = [
  { id: 'i1', type: 'MySQL', name: '订单库（只读）', addr: 'rm-bp1***.mysql.rds.aliyuncs.com:3306', user: 'readonly', ok: true },
  { id: 'i2', type: 'PostgreSQL', name: '内容库（只读）', addr: 'pg-***.pg.rds.aliyuncs.com:5432', user: 'reader', ok: true },
  { id: 'i3', type: 'MongoDB', name: '日志库', addr: 'mongo-***:27017', user: 'app_logs', ok: true },
  { id: 'i4', type: 'Redis', name: '会话缓存（Redis）', addr: 'r-***.redis.rds.aliyuncs.com:6379', user: '—', ok: true }
];
const TPLS = [
  { id: 'tp1', q: '最近 7 天每天的成交额', type: '指标服务', verified: '已验证', published: '已发布', ds: '订单库（只读）', metric: 'SUM(amount) · 按天' },
  { id: 'tp2', q: '还没付款的订单有哪些', type: '查询模板', verified: '已验证', published: '已发布', ds: '订单库（只读）' },
  { id: 'tp3', q: '会员用户的昵称列表', type: '查询模板', verified: '已验证', published: '草稿', ds: '订单库（只读）' },
  { id: 'tp4', q: '各状态的订单量分布', type: '查询模板', verified: '待验证', published: '草稿', ds: '订单库（只读）' }
];
const MODELS = {
  chat: { sub: '用于一句话新建、SQL 生成的对话模型', rows: [{ id: 'g1', name: 'GLM-4.6', base: 'https://open.bigmodel.cn/api/paas/v4', ids: 'glm-4.6, glm-4.5', def: true }, { id: 'g2', name: '通义千问', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', ids: 'qwen-max', def: false }] },
  emb: { sub: '用于语义配置与名词识别的向量模型', rows: [{ id: 'e1', name: 'text-embedding', base: 'https://api.example.com/v1', ids: 'text-embedding-small', def: true }] }
};
const WEBHOOKS = [
  { id: 'w1', name: '运维群机器人', url: 'https://open.example.com/hook/ops', secret: true, events: ['定时任务完成', '正式接口 5xx'], on: true },
  { id: 'w2', name: '值班短信提醒', url: 'https://sms.example.com/hook/duty', secret: false, events: ['正式接口 5xx'], on: false }
];
const AUDIT = [
  ['12 月 17 日 14:32', 'admin@example.com', 'Agent 令牌', '创建令牌', 'Agent 令牌 t1', '成功'],
  ['12 月 17 日 13:58', '订单联调助手（agent）', '模拟数据', '创建接口', '模拟数据 · 退款申请', '成功'],
  ['12 月 17 日 11:20', 'admin@example.com', '数据库实例', '刷新结构', '订单库（只读）', '成功'],
  ['12 月 16 日 18:44', '数据看板 Agent（agent）', '数据接口', '写配置', '数据接口 · 近 7 天日活统计', '拒绝'],
  ['12 月 16 日 14:20', 'admin@example.com', '已上线接口', '上架', '订单详情 v3', '成功'],
  ['12 月 15 日 18:40', 'pm@example.com', '已上线接口', '上架新版本', '近 7 天日活统计 v4', '成功'],
  ['12 月 15 日 09:12', 'pm@example.com', '调用方与密钥', '重置密钥', '项目应用 · 移动端', '成功'],
  ['12 月 14 日 16:02', 'admin@example.com', 'Webhook', '编辑', 'Webhook · 运维群机器人', '成功']
];
const TESTS = [
  { id: 'tc1', name: '订单详情 · 正常返回 200', kind: 'Mock', asserts: 3, updated: '12 月 16 日' },
  { id: 'tc2', name: '订单详情 · 订单不存在返回 404', kind: 'Mock', asserts: 2, updated: '12 月 16 日' },
  { id: 'tc3', name: '近 7 天日活 · 行数等于 7', kind: 'DB API', asserts: 2, updated: '12 月 15 日' },
  { id: 'tc4', name: '订单详情聚合 · 带出用户昵称', kind: 'API 编排', asserts: 4, updated: '12 月 15 日' },
  { id: 'tc5', name: '风控评分 · 转发请求头正确', kind: 'API 接入', asserts: 2, updated: '12 月 12 日' }
];
const REPORT = { pass: 4, fail: 1, skip: 0, rows: [
  { name: '订单详情 · 正常返回 200', r: '通过', ms: '88', info: '3 项断言全部通过' },
  { name: '订单详情 · 订单不存在返回 404', r: '通过', ms: '64', info: '2 项断言全部通过' },
  { name: '近 7 天日活 · 行数等于 7', r: '通过', ms: '152', info: '2 项断言全部通过' },
  { name: '订单详情聚合 · 带出用户昵称', r: '通过', ms: '187', info: '4 项断言全部通过' },
  { name: '风控评分 · 转发请求头正确', r: '失败', ms: '96', info: '断言失败：期望请求头 X-Api-Key 存在，实际为空' }
] };
const TASKS = [
  { id: 'k1', name: '每分钟同步订单状态', on: true, desc: '拉取订单状态回写数据库，并刷新缓存', cron: '0 * * * * ?', every: '每分钟', writes: ['接口返回', '数据库入库', 'Redis 缓存'], last: '12 月 17 日 14:30 · 成功' },
  { id: 'k2', name: '每天凌晨生成日报数据', on: true, desc: '聚合昨日成交额写入报表库', cron: '0 0 2 * * ?', every: '每天', writes: ['接口返回', '数据库入库'], last: '12 月 17 日 02:00 · 成功' },
  { id: 'k3', name: '每小时清理过期会话', on: false, desc: '删除超过 7 天的会话缓存键', cron: '0 0 * * * ?', every: '每小时', writes: ['接口返回', 'Redis 缓存'], last: '12 月 16 日 23:00 · 手动停用' }
];
AF.ROUTE_LABEL = { workbench: '工作台', new: '新建接口', mocks: '模拟数据', clients: '接入外部接口', dbapis: '数据接口', forwards: '组合接口', 'forward-canvas': '高级编排', 'dbapi-sql': '命令编辑', nl2data: '自然语言取数', library: '查询模板与指标', instances: '数据库实例', official: '已上线接口', 'official-detail': '正式接口详情', apps: '调用方与密钥', trace: '调用追踪', tasks: '定时任务', tests: '自动化测试', models: 'AI 模型', agent: 'Agent 接入', webhooks: 'Webhook 通知', audit: '审计日志' };

/* ---------- 小部件 ---------- */
function spark(vals) {
  const w = 560, h = 120, max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (w - 24) + 8, h - 14 - ((v - min) / ((max - min) || 1)) * (h - 30)]);
  const dots = pts.map(p => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.4" fill="var(--brand)"/>').join('');
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="趋势图（示例数据）">' +
    '<line x1="8" y1="' + (h - 10) + '" x2="' + (w - 8) + '" y2="' + (h - 10) + '" stroke="var(--border-hairline)" stroke-width="1"/>' +
    '<polyline fill="none" stroke="var(--brand)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>' + dots + '</svg>';
}
function chartBlock(title, vals, unit) {
  return panel(title, spark(vals) + '<details class="chartdata"><summary>查看数据表</summary>' +
    table(['时间点', '数值（' + unit + '）'], vals.map((v, i) => ['T-' + (vals.length - i), '<span class="mono">' + v + '</span>']), { label: title + '数据表' }) + '</details>', { meta: '近 1 小时 · 示例数据' });
}
function instAll(st) { if (!st.instExtra) st.instExtra = []; return INSTANCES.concat(st.instExtra); }
function whAll(st) { if (!st.webExtra) st.webExtra = []; return WEBHOOKS.concat(st.webExtra); }
function tplAll(st) { if (!st.tplExtra) st.tplExtra = []; return TPLS.concat(st.tplExtra); }
function boundOf(st, pid) {
  if (!st.bind) st.bind = {};
  if (!st.bind[pid]) { const p = st.projects.find(x => x.id === pid); st.bind[pid] = st.official.filter(o => o.on).slice(0, p ? p.apis : 0).map(o => o.id); }
  return st.bind[pid];
}
function quotaOf(st, pid, oid) {
  if (!st.quota) st.quota = {};
  const k = pid + '.' + oid;
  if (!st.quota[k]) st.quota[k] = { qps: '50', daily: '10000', conc: '10' };
  return st.quota[k];
}
function keyOf(st, pid) {
  if (!st.appkey) st.appkey = {};
  if (!st.appkey[pid]) { let s = ''; for (let i = 0; i < 16; i++) s += '0123456789abcdef'[Math.floor(Math.random() * 16)]; st.appkey[pid] = 'afk_live_' + s; }
  return st.appkey[pid];
}
const maskKey = k => k.slice(0, 12) + '…' + k.slice(-4);
function srcItem(st, o) { return st.items.find(it => it.kind === o.source && it.name === o.sourceName) || null; }
function curlFor(o) {
  let s = (o.method === 'GET' ? 'curl \\' : 'curl -X ' + o.method + ' ') + '\\\n  ' + API_BASE + o.path.replace(/\{id\}/, 'A20261217001') + ' \\\n  -H "api-forge-key: <你的密钥>"';
  if (o.method === 'POST') s += ' \\\n  -H "Content-Type: application/json" \\\n  -d \'{"orderId":"A20261217001","amount":299}\'';
  return s;
}
function statusRow(o) {
  const out = ['v' + o.version];
  if (o.latest > o.version) out.push(tag('有新版本 v' + o.latest, 'warning'));
  else out.push('<span class="hint">源 v' + o.version + '</span>');
  return out.join(' ');
}

/* ---------- 已上线接口 ---------- */
AF.screens.official = app => {
  const st = app.st;
  const state = st.query.offState || '', src = st.query.offSrc || '';
  const rows = st.official.filter(o => (!state || (state === 'on') === o.on) && (!src || o.source === src));
  const head = pageHead('已上线接口', '原 正式接口', '从模拟数据、数据接口、接入外部接口、组合接口上架，按版本快照对外服务。', btn('上架接口', { variant: 'primary', act: 'put-on-open', icon: 'globe' }) + btn('导出文档', { act: 'export-open', variant: 'secondary', icon: 'download' }));
  if (!st.official.length) return head + empty('globe', '还没有正式接口', '把做好的接口存为版本后在这里上架，调用方通过 /open 地址调用。', btn('上架第一个接口', { variant: 'primary', act: 'put-on-open', icon: 'globe' }));
  const toolbar = '<div class="toolbar">' + inp({ model: 'query.official', value: st.query.official || '', ph: '搜索名称或路径', attr: 'data-rerender aria-label="搜索名称或路径"' }) +
    seg([['', '全部接口'], ['on', '开放中'], ['off', '已下架']], state, 'official-state', { label: '按状态筛选' }) +
    '<span class="spacer"></span><span class="tag tag--neutral">调用日志已连接</span><span class="hint">' + rows.length + ' 个</span></div>';
  const q = (st.query.official || '').trim().toLowerCase();
  const list = rows.filter(o => !q || (o.name + ' ' + o.path).toLowerCase().includes(q));
  const main = list.length ? panel('全部接口', table(['', '接口', '调用地址', '版本', '来源', { label: '更新时间', r: false }, ''], list.map(o => [
    sw('official.' + o.id + '.on', o.on, (o.on ? '下架 ' : '开放 ') + o.name),
    '<span class="rowtitle">' + esc(o.name) + '</span><span class="sub">' + esc(o.desc || '') + (o.group ? ' · ' + esc(o.group) : '') + '</span>',
    pathOf(o.path), statusRow(o), tag(OFFSRC[o.source], 'neutral'), esc(o.updated),
    '<div class="rowact">' + btn('cURL', { act: 'curl-open', val: o.id, size: 'xs' }) + btn('详情', { go: 'official-detail', param: o.id, size: 'xs', variant: 'secondary' }) +
      (o.latest > o.version ? btn('上架新版本', { act: 'official-newver', val: o.id, size: 'xs', variant: 'secondary' }) : '') +
      btn('下架并删除', { act: 'official-off', val: o.id, size: 'xs' }) + '</div>']), { label: '正式接口列表' }), { flush: true })
    : '';
  return head + panel('', toolbar, { flush: true, label: '筛选' }) + (list.length ? main : empty('search', '没有匹配的接口', '换个关键词，或调整状态与来源筛选。', btn('清除筛选', { act: 'official-clear' })));
};

/* ---------- 正式接口详情 ---------- */
AF.screens['official-detail'] = app => {
  const st = app.st;
  const o = (st.param && st.official.find(x => x.id === st.param)) || st.official.find(x => x.id === (st.officialDetail || 'o1'));
  if (!o) return empty('globe', '接口不存在或已下架', '它可能已被下架删除。', btn('返回列表', { go: 'official' }));
  st.officialDetail = o.id;
  const src = srcItem(st, o);
  const tab = st.detailTab || 'doc';
  const back = '<div class="row"><button type="button" class="btn" data-act="go-back-list" data-k="go-back-list">' + ic('arrow-left', 14) + '<span>返回列表</span></button></div>';
  const hero = '<div class="hero"><div class="row">' + method(o.method) + '<h1>' + esc(o.name) + '</h1><span class="alias">v' + o.version + '</span>' + (o.on ? tag('已上架', 'success') : tag('已下架', 'neutral')) + '</div>' +
    '<div class="row hero-meta">' + pathOf(o.path) + btn('复制调用地址', { act: 'copy', val: API_BASE + o.path, size: 'xs', icon: 'copy' }) + btn('cURL', { act: 'curl-open', val: o.id, size: 'xs', icon: 'terminal' }) + '</div>' +
    '<p class="hint">原始接口：' + esc(o.sourceName) + '（' + OFFSRC[o.source] + '）' + (src ? ' · v' + src.version : '') + '，按版本快照对外服务。</p></div>';
  const cfg = panel('基础信息', '<div class="formgrid">' + field('名称', inp({ value: o.name, readonly: true })) + field('分组', inp({ value: o.group, readonly: true })) +
    field('说明', ta({ value: o.desc, rows: 2, readonly: true }), { span2: true }) +
    field('调用地址', inp({ value: API_BASE + o.path, readonly: true }), { span2: true }) + '</div>') +
    panel('生效版本配置', '<div class="stack">' + band([['当前生效版本', 'v' + o.version], ['来源版本', 'v' + o.version], ['上架时间', o.updated]]) +
      '<p class="hint">上架时冻结来源接口的版本快照；来源接口发布新版本不会影响这里，直到你上架新版本。</p>' + (src ? '<div class="row">' + btn('查看来源接口', { go: AF.KIND[src.kind].expert, param: src.id, variant: 'secondary', size: 'sm' }) + '</div>' : '') + '</div>') +
    panel('Redis 结果缓存', '<div class="stack">' + sw('sample.redis.' + o.id + '.on', !!st.sample['redis.' + o.id + '.on'], '开启 Redis 结果缓存') +
      '<div class="formgrid">' + field('Redis 数据源', sel([['', '-- 请选择 Redis --'], ['i4', '会话缓存（Redis）']], { model: 'sample.redis.' + o.id + '.ds', value: st.sample['redis.' + o.id + '.ds'] })) +
      field('Key 规则', inp({ model: 'sample.redis.' + o.id + '.key', value: st.sample['redis.' + o.id + '.key'] || '', ph: '例如 order:{id}' })) +
      field('过期时间 (秒)', inp({ model: 'sample.redis.' + o.id + '.ttl', value: st.sample['redis.' + o.id + '.ttl'] || '600' })) + '</div>' +
      '<div class="row">' + btn('保存缓存配置', { act: 'stub', val: '保存缓存配置', variant: 'secondary', size: 'sm' }) + '<span class="hint">示例：订单详情命中缓存后平均耗时从 86ms 降到 4ms。</span></div></div>');
  const debug = src ? '<div class="stack">' + panel('运行调试', '<div class="stack">' + AF.sampleForm(app, src, 'sample.od.') + '<div class="row">' + btn('试运行', { act: 'od-trial', icon: 'play', variant: 'secondary' }) + '<span class="hint">按来源接口当前配置试运行，不经过线上网关。</span></div>' + AF.trialResult(src.trial) + '</div>', { flush: true }) + '</div>'
    : empty('info', '找不到来源接口', '该接口的来源可能已被删除。', '');
  const docSrc = src || { inputs: [], outputs: [] };
  const doc = '<div class="stack">' + panel('请求参数', docSrc.inputs.length ? table(['参数名', '位置', '必填', '说明'], docSrc.inputs.map(x => [esc(x.name), esc(x.in), x.required ? '是' : '否', esc(x.desc)]), { label: '请求参数' }) : '<p class="hint">无入参。</p>') +
    panel('返回示例', '<div class="doccode">' + code(JSON.stringify(H.sampleOf(docSrc.outputs), null, 2), { lang: 'json', bar: 'HTTP 200 · 示例数据' }) + '</div>') +
    panel('调用示例', '<div class="doccode">' + code(curlFor(o), { lang: 'http', bar: 'cURL' }) + '</div>') + '</div>';
  const hist = panel('历史版本', '<div class="stack">' + band([['当前生效', 'v' + o.version], ['最新可上架', 'v' + o.latest], ['状态', o.on ? '开放中' : '已下架']]) +
    (st.notes[(src || {}).id] || []).map((n, i) => '<div class="listrow"><div class="grow"><div class="title">v' + (i + 1) + '</div><div class="sub">' + esc(n) + '</div></div>' + (i + 1 === o.version ? tag('生效中', 'success') : '') + '</div>').join('') + '</div>', { label: '版本历史' });
  return back + hero + tabs([['cfg', '接口配置'], ['debug', '运行调试'], ['doc', '接口文档'], ['hist', '历史版本']], tab, 'od-tab', { label: '正式接口详情' }) +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + (tab === 'cfg' ? cfg : tab === 'debug' ? debug : tab === 'doc' ? doc : hist) + '</div>';
};

/* ---------- 调用方与密钥 ---------- */
AF.screens.apps = app => {
  const st = app.st;
  const pid = st.pageTab['app'] || st.projects[0].id;
  const p = st.projects.find(x => x.id === pid);
  const q = (st.query.apps || '').trim().toLowerCase();
  const list = st.projects.filter(x => !q || x.name.toLowerCase().includes(q));
  const rail = panel('', '<div class="rail"><div class="rail-head"><h2>项目</h2></div><div class="rail-search">' + inp({ model: 'query.apps', value: st.query.apps || '', ph: '搜索项目', attr: 'data-rerender aria-label="搜索项目"' }) + '</div><div class="list">' +
    list.map(x => '<a class="rowitem" href="#apps" data-act="app-open" data-val="' + x.id + '" aria-current="' + (x.id === pid) + '"><span class="t">' + esc(x.name) + '</span><span class="tag ' + (x.enabled ? 'tag--success' : 'tag--neutral') + '">' + (x.enabled ? '已启用' : '已停用') + '</span><span class="tag tag--neutral">' + x.apis + ' 个接口</span></a>').join('') + '</div></div>', { flush: true, label: '项目列表' });
  const bound = boundOf(st, pid);
  const rows = bound.map(oid => {
    const o = st.official.find(x => x.id === oid), qt = quotaOf(st, pid, oid);
    if (!o) return null;
    return [esc(o.name) + '<span class="sub">今日放行 1,204 · 拦截 3</span>', method(o.method) + pathOf(o.path),
      '<div class="quotaio">' + inp({ model: 'sample.q.' + pid + '.' + oid + '.qps', value: qt.qps, attr: 'aria-label="QPS"' }) + '<span class="hint">QPS</span>' +
      inp({ model: 'sample.q.' + pid + '.' + oid + '.daily', value: qt.daily, attr: 'aria-label="每日"' }) + '<span class="hint">每日</span>' +
      inp({ model: 'sample.q.' + pid + '.' + oid + '.conc', value: qt.conc, attr: 'aria-label="并发"' }) + '<span class="hint">并发</span></div>',
      '<div class="rowact">' + btn('保存', { act: 'stub', val: '保存配额', size: 'xs', variant: 'secondary' }) + btn('详情', { go: 'official-detail', param: oid, size: 'xs' }) + btn('cURL', { act: 'curl-open', val: oid, size: 'xs' }) + btn('移除', { act: 'app-remove-api', val: oid, size: 'xs' }) + '</div>'];
  }).filter(Boolean);
  const main = p ? '<div class="stack">' +
    panel('', '<div class="row"><h2>' + esc(p.name) + '</h2>' + sw('projects.' + st.projects.indexOf(p) + '.enabled', p.enabled, '启用 ' + p.name) + '<span class="spacer"></span>' + btn('添加接口', { act: 'app-add-open', val: pid, variant: 'secondary', icon: 'plus', size: 'sm' }) + btn('删除项目', { act: 'app-del', val: pid, size: 'sm' }) + '</div><p class="hint">' + esc(p.desc || '') + ' · 创建于 ' + esc(p.created) + '</p>', { label: '项目信息' }) +
    panel('api-forge-key', '<div class="keyplate"><code>' + esc(maskKey(keyOf(st, pid))) + '</code><span class="hint">明文仅展示一次；丢了就重置，旧密钥立即失效。</span><div class="row">' +
      btn('复制', { act: 'copy', val: keyOf(st, pid), size: 'sm', icon: 'copy' }) + btn('重置', { act: 'app-reset', val: pid, size: 'sm' }) + btn('我已保存', { act: 'stub', val: '我已保存', size: 'sm' }) + '</div></div>', { label: '项目密钥' }) +
    panel('已绑定接口 ' + bound.length, bound.length ? table(['接口', '调用地址', '调用配额', ''], rows, { label: '已绑定接口' }) + '<p class="hint">配额按项目生效：QPS 限制每秒请求数，每日限制当天累计调用次数，并发限制同时在途请求。</p>' : '<p class="hint">还没有绑定接口。点「添加接口」把已上架的接口授权给这个项目。</p>', { label: '接口绑定', actions: bound.length ? '' : '' }) +
    '</div>' : empty('key', '项目不存在', '它可能已被删除。', btn('新建项目', { variant: 'primary', act: 'new-app-open', icon: 'plus' }));
  return pageHead('调用方与密钥', '原 项目应用', '管理项目授权、接口绑定与调用配额。调用方带 api-forge-key 请求头访问 /open 地址。', btn('新建项目', { variant: 'primary', act: 'new-app-open', icon: 'plus' })) +
    '<div class="split">' + rail + main + '</div>';
};

/* ---------- 调用追踪 ---------- */
AF.screens.trace = app => {
  const st = app.st, tab = st.pageTab['trace'] || 'stats';
  const okOnly = st.query.traceStatus || '';
  const rows = TRACE.filter(r => !okOnly || (okOnly === 'ok') === r.ok);
  const stats = band([['调用量', '12,847', '次 / 24 小时'], ['失败率', '0.4%', '示例'], ['平均耗时', '86', 'ms'], ['P95', '210', 'ms'], ['P99', '340', 'ms'], ['峰值', '42', 'QPS']]);
  const tableBlock = table(['时间', '调用', '状态', '耗时', '错误信息', '来源 IP', ''], rows.map((r, i) => [esc(r.t), '<span class="rowtitle">' + esc(r.name) + '</span>',
    r.ok ? tag('成功', 'success') : tag('失败', 'danger'), '<span class="mono">' + r.ms + ' ms</span>', r.ok ? '<span class="hint">—</span>' : '<span class="sub danger-text">' + esc(r.err) + '</span>', '<span class="mono">' + esc(r.ip) + '</span>',
    '<div class="rowact">' + btn('链路', { act: 'trace-open', val: String(i), size: 'xs' }) + '</div>']), { label: '调用记录' });
  const statsTab = '<div class="stack">' + stats + chartBlock('调用量趋势', CALLS, '次 / 5 分钟') + chartBlock('QPS 峰值趋势', QPS, 'QPS') +
    panel('最近调用', tableBlock, { flush: true, meta: rows.length + ' 条 · 示例数据' }) + '</div>';
  const traceTab = '<div class="stack">' + panel('链路追踪', '<p class="hint">每条调用按节点展开耗时；失败调用会标出第一个出错节点。</p>' + tableBlock, { flush: true, meta: rows.length + ' 条' }) + '</div>';
  return pageHead('调用追踪', '原 正式接口监控', '正式接口的调用量、耗时与调用链路。日志已接入 ES，保留 30 天。', btn('AI 诊断', { act: 'stub', val: 'AI 诊断', variant: 'secondary', icon: 'spark', size: 'sm' })) +
    tabs([['stats', '调用统计'], ['trace', '链路追踪']], tab, 'trace-tab', { label: '调用追踪' }) +
    '<div class="toolbar">' + seg([['1h', '近 1 小时'], ['24h', '近 24 小时'], ['7d', '近 7 天'], ['all', '全部时间']], st.query.traceTime || '1h', 'trace-time', { label: '时间范围' }) +
    seg([['', '全部'], ['ok', '成功'], ['fail', '失败']], okOnly, 'trace-status', { label: '按状态筛选' }) + '<span class="spacer"></span>' +
    btn('刷新', { act: 'stub', val: '刷新', variant: 'secondary', size: 'sm', icon: 'refresh' }) + '</div>' +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + (tab === 'stats' ? statsTab : traceTab) + '</div>';
};

/* ---------- 定时任务 ---------- */
AF.screens.tasks = app => {
  const st = app.st, tab = st.pageTab['tasks'] || 'policy';
  const policy = panel('接口策略', '<div class="stack"><p class="hint">策略决定「接口返回」之后数据往哪写：先入库，再刷缓存。调度由远端 XXL-Job 执行，平台只保存配置。</p>' +
    TASKS.filter(t => t.writes.length).map(t => '<div class="listrow"><div class="grow"><div class="title">' + esc(t.name) + '</div><div class="sub">' + t.writes.map(esc).join(' → ') + '</div></div>' + tag(t.on ? '启用' : '停用', t.on ? 'success' : 'neutral') + '</div>').join('') +
    '<div class="row">' + btn('打开 XXL-Job 控制台', { act: 'stub', val: '打开 XXL-Job 控制台', variant: 'secondary', size: 'sm', icon: 'link' }) + btn('新建策略', { act: 'stub', val: '新建策略', variant: 'primary', size: 'sm', icon: 'plus' }) + '</div></div>', { label: '接口策略' });
  const jobs = TASKS.map(t => panel('', '<div class="row"><h2>' + esc(t.name) + '</h2>' + sw('sample.task.' + t.id + '.on', t.on, '启用调度 ' + t.name) + '<span class="spacer"></span>' + btn('执行记录', { act: 'task-log', val: t.id, size: 'xs' }) + btn('删除', { act: 'task-del', val: t.id, size: 'xs' }) + '</div>' +
    '<p class="hint">' + esc(t.desc) + '</p>' +
    '<div class="formgrid">' + field('Cron', inp({ value: t.cron, readonly: true })) + field('频率', inp({ value: t.every, readonly: true })) + field('说明', inp({ value: t.desc, readonly: true }), { span2: true }) + '</div>' +
    '<p class="hint">写入配置：' + t.writes.map(w => tag(w, 'neutral')).join(' ') + '</p><p class="hint">最近一次：' + esc(t.last) + '</p>', { label: t.name })).join('');
  const jobsTab = jobs ? '<div class="stack">' + jobs + '</div>' : empty('clock', '还没有调度任务', '建一个定时任务，按 Cron 周期调用接口并把结果写入数据库或缓存。', btn('新建任务', { variant: 'primary', act: 'stub', val: '新建任务', icon: 'plus' }));
  return pageHead('定时任务', '原 XXL-Job 策略', '按 Cron 周期调用接口，把返回写入数据库或刷新 Redis 缓存。', '') +
    tabs([['policy', '接口策略'], ['jobs', '调度任务', TASKS.length]], tab, 'tasks-tab', { label: '定时任务' }) +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + (tab === 'policy' ? policy : jobsTab) + '</div>';
};

/* ---------- 自动化测试 ---------- */
AF.screens.tests = app => {
  const st = app.st, tab = st.pageTab['tests'] || 'cases';
  const q = (st.query.tests || '').trim().toLowerCase();
  const rows = TESTS.filter(t => !q || t.name.toLowerCase().includes(q));
  const cases = '<div class="stack">' + panel('测试用例', '<div class="toolbar">' + inp({ model: 'query.tests', value: st.query.tests || '', ph: '搜索用例', attr: 'data-rerender aria-label="搜索用例"' }) + '<span class="spacer"></span>' +
    btn('新建用例', { act: 'stub', val: '新建用例', variant: 'secondary', size: 'sm', icon: 'plus' }) + btn('运行所选', { act: 'stub', val: '运行所选用例', variant: 'primary', size: 'sm', icon: 'play' }) + '</div>' +
    (rows.length ? table(['', '用例', '接口类型', '断言', { label: '更新时间', r: false }, ''], rows.map(t => ['<label class="check"><input type="checkbox" data-check="sample.tc.' + t.id + '" data-k="check:sample.tc.' + t.id + '" aria-label="选择 ' + esc(t.name) + '"' + (st.sample['tc.' + t.id] ? ' checked' : '') + '></label>', '<span class="rowtitle">' + esc(t.name) + '</span>', tag(t.kind, 'neutral'), '<span class="mono">' + t.asserts + '</span>', esc(t.updated),
      '<div class="rowact">' + btn('运行', { act: 'stub', val: '运行用例', size: 'xs', variant: 'secondary' }) + btn('删除', { act: 'tests-del', val: t.id, size: 'xs' }) + '</div>']), { label: '测试用例' }) : empty('search', '没有匹配的用例', '换个关键词试试。', '')), { flush: true }) + '</div>';
  const rep = '<div class="stack">' + band([['通过', String(REPORT.pass), '个'], ['失败', String(REPORT.fail), '个'], ['已中断', String(REPORT.skip), '个'], ['最近运行', '12 月 17 日 13:40', '示例']]) +
    panel('运行报告', table(['用例', '结果', '耗时', '信息'], REPORT.rows.map(r => [esc(r.name), r.r === '通过' ? tag('通过', 'success') : r.r === '失败' ? tag('失败', 'danger') : tag('中断', 'warning'), '<span class="mono">' + r.ms + ' ms</span>', '<span class="sub">' + esc(r.info) + '</span>']), { label: '最近一次运行报告' }) +
    '<div class="row">' + btn('导出报告', { act: 'stub', val: '导出报告', variant: 'secondary', size: 'sm', icon: 'download' }) + '<span class="hint">报告为示例数据，展示失败用例的错误定位格式。</span></div>', { flush: true }) + '</div>';
  return pageHead('自动化测试', '原 接口测试', '对已保存的接口批量跑断言，每次试运行和发布前都能手动触发。', '') +
    tabs([['cases', '测试用例', TESTS.length], ['report', '运行报告']], tab, 'tests-tab', { label: '自动化测试' }) +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + (tab === 'cases' ? cases : rep) + '</div>';
};

/* ---------- 数据库实例 ---------- */
function structTable(t) {
  return table(['字段名', '类型', '结构属性', '目录关系', '语义映射'], SEM[t].fields.map(f => {
    const attr = f[2] === '标识' ? '主键' : f[2] === '度量' ? '度量字段' : f[2] === '时间' ? '时间字段' : '普通字段';
    const map = f[3] + (f[4] !== '—' ? ' · ' + f[4] : '');
    return [esc(f[0]), esc(f[1]), tag(attr, 'neutral'), '<span class="hint">—</span>', esc(map)];
  }), { label: '表 ' + t + ' 结构' });
}
function instDetail(app, ins) {
  const st = app.st;
  if (ins.type === 'Redis') {
    return '<div class="stack">' + band([['实例', ins.name], ['类型', ins.type], ['地址', ins.addr]]) +
      panel('键值结构', '<p class="hint">Redis 是键值存储，不提供表结构。常用键（示例）：</p>' +
        table(['键模式', '说明', '语义'], [['session:{userId}', '用户会话令牌', '会话令牌 / 过期时间'], ['cache:order:{id}', '订单详情缓存', '与正式接口缓存共用'], ['qps:{apiId}', 'QPS 计数器', '限流使用']], { label: '常用键' }), { flush: true }) +
      '<div class="row">' + btn('执行查询', { act: 'stub', val: '执行查询', variant: 'primary', size: 'sm' }) + btn('刷新结构', { act: 'stub', val: '刷新结构', variant: 'secondary', size: 'sm', icon: 'refresh' }) + '</div></div>';
  }
  const tables = ins.type === 'MongoDB' ? ['login_logs'] : Object.keys(SEM);
  return '<div class="stack">' + band([['实例', ins.name], ['类型', ins.type], ['地址', ins.addr], ['账号', ins.user]]) +
    panel('实例总览', tables.map(t => '<details class="schema-table"' + (st.query.instOpen === t ? ' open' : '') + '><summary class="schema-head">' + ic('table', 14) + '<span class="t">' + t + '</span><span class="spacer"></span>' + btn('编辑开放表', { act: 'sem-open-table', val: t, size: 'xs', variant: 'secondary' }) + '</summary>' + structTable(t) + '<p class="hint">' + esc(SEM[t].desc) + '</p></details>').join(''), { flush: true, meta: tables.length + ' 张表 · 示例结构' }) +
    '<div class="row">' + btn('执行查询', { act: 'stub', val: '执行查询', variant: 'primary', size: 'sm' }) + btn('刷新结构', { act: 'stub', val: '刷新结构', variant: 'secondary', size: 'sm', icon: 'refresh' }) + '<span class="hint">开放表白名单在「编辑开放表」里维护；未开放的表不会出现在取数和做接口的候选里。</span></div></div>';
}
AF.screens.instances = app => {
  const st = app.st;
  const openId = st.pageTab['inst'];
  const ins = openId && instAll(st).find(x => x.id === openId);
  if (ins) return pageHead('数据库实例', '原 数据源', '先验证连接，再浏览结构与查询数据。', btn('返回列表', { act: 'inst-close', variant: 'secondary', icon: 'arrow-left', size: 'sm' })) + instDetail(app, ins);
  const eng = st.query.instEng || '';
  const rows = instAll(st).filter(i => !eng || i.type === eng);
  const cards = rows.map(i => panel('', '<div class="row"><h2>' + esc(i.name) + '</h2>' + tag(i.type, 'neutral') + '<span class="spacer"></span>' + (i.ok ? tag('已连接', 'success') : tag('未连接', 'warning')) + '</div>' +
    '<p class="hint mono">' + esc(i.addr) + '</p><p class="hint">账号：' + esc(i.user) + '</p>' +
    '<div class="row">' + btn('查看结构', { act: 'inst-open', val: i.id, variant: 'secondary', size: 'sm' }) + btn('执行查询', { act: 'stub', val: '执行查询 · ' + i.name, size: 'sm' }) + '</div>', { label: i.name })).join('');
  return pageHead('数据库实例', '原 数据源', '统一管理 MySQL / PostgreSQL / MongoDB / Redis 实例，先验证连接，再浏览结构与查询数据。', btn('新建数据库实例', { variant: 'primary', act: 'inst-new', icon: 'plus' })) +
    '<div class="toolbar">' + seg([['', '全部'], ['MySQL', 'MySQL'], ['PostgreSQL', 'PostgreSQL'], ['MongoDB', 'MongoDB'], ['Redis', 'Redis']], eng, 'inst-filter', { label: '按实例类型筛选' }) + '<span class="spacer"></span><span class="hint">' + rows.length + ' 个实例</span></div>' +
    (rows.length ? '<div class="stack">' + cards + '</div>' : empty('server', '没有匹配的实例', '换个类型筛选，或新建一个实例。', btn('新建数据库实例', { variant: 'primary', act: 'inst-new', icon: 'plus' })));
};

/* ---------- 语义配置 ---------- */
AF.screens.semantics = app => {
  const st = app.st;
  const t = st.pageTab['sem'] || 'orders';
  const meta = SEM[t];
  const rail = panel('', '<div class="rail"><div class="rail-head"><h2>数据库表</h2></div><div class="list">' +
    Object.keys(SEM).map(x => '<a class="rowitem" href="#semantics" data-act="sem-open" data-val="' + x + '" aria-current="' + (x === t) + '"><span class="t mono">' + esc(x) + '</span></a>').join('') + '</div></div>', { flush: true, label: '选择数据库表' });
  const P = 'sample.sem.' + t + '.';
  const main = '<div class="stack">' +
    panel('整表语义说明', ta({ model: P + 'desc', value: st.sample['sem.' + t + '.desc'] != null ? st.sample['sem.' + t + '.desc'] : meta.desc, rows: 2 }), { label: '整表语义说明' }) +
    panel('字段语义', table(['字段', '类型', '语义角色', '语义名称', '业务别名', '计算口径'], meta.fields.map(f => {
      const k = P + f[0] + '.';
      const role = st.sample['sem.' + t + '.' + f[0] + '.role'] || f[2];
      return [esc(f[0]), esc(f[1]),
        sel([['度量', '度量'], ['维度', '维度'], ['时间', '时间'], ['标识', '标识'], ['属性', '属性']], { model: k + 'role', value: role, attr: 'aria-label="语义角色 ' + esc(f[0]) + '"' }),
        inp({ model: k + 'name', value: st.sample['sem.' + t + '.' + f[0] + '.name'] != null ? st.sample['sem.' + t + '.' + f[0] + '.name'] : f[3], attr: 'aria-label="语义名称 ' + esc(f[0]) + '"' }),
        inp({ model: k + 'alias', value: st.sample['sem.' + t + '.' + f[0] + '.alias'] != null ? st.sample['sem.' + t + '.' + f[0] + '.alias'] : '', ph: '例如：销售额、GMV', attr: 'aria-label="业务别名 ' + esc(f[0]) + '"' }),
        inp({ model: k + 'metric', value: st.sample['sem.' + t + '.' + f[0] + '.metric'] != null ? st.sample['sem.' + t + '.' + f[0] + '.metric'] : (f[4] === '—' ? '' : f[4]), ph: f[2] === '度量' ? '例如：SUM(amount)' : '—', attr: 'aria-label="计算口径 ' + esc(f[0]) + '"' })];
    }), { label: '表 ' + t + ' 字段语义' }), { flush: true, meta: '供自然语言取数理解「销售额」这类口语说法' }) +
    panel('名词识别', '<p class="hint">把业务黑话映射到字段。例如「成交额」识别为 orders.amount 的求和。</p>' +
      table(['名词', '指向'], [['成交额 / 销售额', 'orders.amount · SUM'], ['没付款 / 待付款', 'orders.status = 未付款'], ['会员', 'users.vip = 1']], { label: '名词识别规则' }) +
      '<div class="row">' + btn('添加名词识别', { act: 'stub', val: '添加名词识别', variant: 'secondary', size: 'sm', icon: 'plus' }) + '</div>', { flush: true }) +
    '</div>';
  return pageHead('语义配置', '', '维护字段含义、角色、别名和术语识别规则，供自然语言取数使用。', '<div class="row">' + btn('自动生成语义', { act: 'stub', val: '自动生成语义', variant: 'secondary', size: 'sm', icon: 'spark' }) + '</div>') +
    '<div class="split">' + rail + main + '</div>';
};

/* ---------- 查询模板与指标 ---------- */
AF.screens.library = app => {
  const st = app.st, tab = st.pageTab['library'] || 'all';
  const rows = tplAll(st).filter(t => tab === 'all' || (tab === 'tpl' ? t.type === '查询模板' : t.type === '指标服务'));
  const body = rows.length ? table(['名称与业务问句', '类型', '数据源', '验证状态', '发布状态', ''], rows.map(t => ['<span class="rowtitle">' + esc(t.q) + '</span><span class="sub">' + esc(t.name || '') + '</span>',
    tag(t.type, t.type === '指标服务' ? 'info' : 'neutral'), esc(t.ds), t.verified === '已验证' ? tag('已验证', 'success') : tag('待验证', 'warning'), t.published === '已发布' ? tag('已发布', 'success') : tag('草稿', 'neutral'),
    '<div class="rowact">' + btn('试运行', { act: 'tpl-try', val: t.id, size: 'xs', variant: 'secondary' }) + btn('删除', { act: 'tpl-del', val: t.id, size: 'xs' }) + '</div>']), { label: '查询模板与指标列表' })
    : empty('bookmark', '还没有模板', '在自然语言取数里把一次成功的取数存为查询模板，下次直接复用。', btn('去取数', { go: 'nl2data', variant: 'primary' }));
  return pageHead('查询模板与指标', '', '沉淀验证过的取数问句：查询模板直接复用，指标服务固定口径给报表和 Agent 调。', btn('新建资产', { act: 'stub', val: '新建资产', variant: 'secondary', icon: 'plus', size: 'sm' })) +
    tabs([['all', '全部'], ['tpl', '查询模板'], ['metric', '指标服务']], tab, 'library-tab', { label: '模板类型' }) +
    panel('', body, { flush: true });
};

/* ---------- AI 模型 ---------- */
AF.screens.models = app => {
  const st = app.st, tab = st.pageTab['models'] || 'chat';
  const grp = MODELS[tab];
  const status = st.modelReady ? banner('success', 'check-circle', '默认对话模型 <strong>GLM-4.6</strong> 已连通，一句话新建和 SQL 生成可用。') : banner('warning', 'alert', '还没有可用的对话模型，一句话新建暂时不能生成草稿。', btn('启用默认模型', { act: 'model-ready', variant: 'secondary', size: 'sm' }));
  const cards = grp.rows.map(m => panel('', '<div class="row"><h2>' + esc(m.name) + '</h2>' + (m.def ? tag('默认', 'brand') : '') + '<span class="spacer"></span>' + (m.def ? '' : btn('设为默认', { act: 'model-default', val: tab + '.' + m.id, size: 'xs', variant: 'secondary' })) + '</div>' +
    '<p class="hint mono">' + esc(m.base) + '</p><p class="hint">Model ID：' + esc(m.ids) + '</p>' +
    '<div class="row">' + btn('测试连接', { act: 'stub', val: '测试连接 · ' + m.name, size: 'sm', variant: 'secondary' }) + '</div>', { label: m.name })).join('');
  const form = panel('接入新的模型服务', '<div class="formgrid">' + field('模型类型', sel([['chat', '对话模型'], ['emb', 'Embedding']], { value: tab })) +
    field('模型名称', inp({ ph: '例如：GLM-4.6' })) + field('Base URL', inp({ ph: 'https://…/v1' })) +
    field('鉴权方式', sel([['key', 'API Key'], ['none', '无鉴权']], { value: 'key' })) + field('Model ID 列表', inp({ ph: '逗号分隔，如 glm-4.6, glm-4.5' }), { span2: true }) + '</div>' +
    '<div class="row">' + btn('保存', { act: 'stub', val: '保存模型配置', variant: 'secondary', size: 'sm' }) + btn('测试连接', { act: 'stub', val: '测试连接', size: 'sm' }) + '<span class="hint">密钥保存在平台环境变量里，不进入接口配置。</span></div>', { label: '接入新的模型服务' });
  return pageHead('AI 模型', '', '配置平台调用的大模型服务；一句话新建、SQL 生成、平台问答都从这里取模型。', '') +
    status + tabs([['chat', '对话模型'], ['emb', 'Embedding']], tab, 'models-tab', { label: '模型类型' }) +
    '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '"><div class="stack">' + cards + form + '</div></div>';
};

/* ---------- Webhook 通知 ---------- */
AF.screens.webhooks = app => {
  const st = app.st;
  const rows = whAll(st);
  const cards = rows.map(w => panel('', '<div class="row"><h2>' + esc(w.name) + '</h2>' + sw('sample.wh.' + w.id + '.on', w.on, '启用 ' + w.name) + '<span class="spacer"></span>' + '</div>' +
    '<p class="hint mono">' + esc(w.url) + '</p>' +
    '<p class="hint">签名密钥：' + (w.secret ? '已设置（HMAC-SHA256）' : '未设置') + '</p>' +
    '<p class="hint">订阅事件：' + w.events.map(e => tag(e, 'neutral')).join(' ') + '</p>' +
    '<div class="row">' + btn('测试', { act: 'stub', val: '测试推送 · ' + w.name, size: 'sm', variant: 'secondary' }) + btn('编辑', { act: 'stub', val: '编辑 Webhook', size: 'sm', variant: 'secondary' }) + btn('删除', { act: 'wh-del', val: w.id, size: 'sm' }) + '</div>', { label: w.name })).join('');
  return pageHead('Webhook 通知', '', '定时任务完成、正式接口 5xx 失败时主动推送到外部地址（HMAC-SHA256 签名）。', btn('新建 Webhook', { variant: 'primary', act: 'wh-new', icon: 'plus' })) +
    (rows.length ? '<div class="stack">' + cards + '</div>' : empty('bell', '还没有 Webhook', '建一个 Webhook，把任务完成和接口失败事件推到你的群里。', btn('新建 Webhook', { variant: 'primary', act: 'wh-new', icon: 'plus' })));
};

/* ---------- 审计日志 ---------- */
AF.screens.audit = app => {
  const st = app.st;
  const mod = st.query.auditMod || '';
  const mods = Array.from(new Set(AUDIT.map(r => r[2])));
  const rows = AUDIT.filter(r => !mod || r[2] === mod);
  return pageHead('审计日志', '', '管理台全部变更操作的追溯记录（不记录请求内容，密钥类载荷永不落库）。', '') +
    '<div class="toolbar">' + seg([['', '全部模块']].concat(mods.map(m => [m, m])), mod, 'audit-mod', { label: '按模块筛选' }) + '<span class="spacer"></span><span class="hint">' + rows.length + ' 条 · 示例数据</span></div>' +
    panel('', table(['时间', '操作人', '模块', '动作', '目标', '结果'], rows.map(r => [esc(r[0]), esc(r[1]), tag(r[2], 'neutral'), esc(r[3]), '<span class="rowtitle">' + esc(r[4]) + '</span>', r[5] === '成功' ? tag('成功', 'success') : tag('拒绝', 'danger')]), { label: '审计日志' }), { flush: true });
};

/* ---------- 动作 ---------- */
Object.assign(AF.actions, {
  'official-state': (app, v) => { app.st.query.offState = v; H.renderApp(app); },
  'official-clear': app => { app.st.query.offState = ''; app.st.query.offSrc = ''; app.st.query.official = ''; H.renderApp(app); },
  'official-newver': (app, id, el) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); o.version = o.latest; o.updated = '刚刚'; H.renderApp(app); H.toast(app, '已上架 v' + o.latest + '，调用方立即生效'); },
  'official-off': (app, id, el) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); H.openModal(app, 'confirm', { title: '下架并删除「' + o.name + '」', text: '下架后 /open' + o.path + ' 立即不可用，使用它的调用方会收到 404。继续？', ok: '下架并删除', act: 'official-off-ok', val: id, danger: true }, el); },
  'official-off-ok': (app, id) => { const st = app.st, i = st.official.findIndex(x => x.id === id); if (i < 0) throw new Error('找不到接口：' + id); st.official.splice(i, 1); H.closeModal(app); H.renderApp(app); H.toast(app, '已下架并删除'); },
  'curl-open': (app, id, el) => { const o = app.st.official.find(x => x.id === id); if (!o) throw new Error('找不到接口：' + id); H.openDrawer(app, 'curl', { id }, el); },
  'go-back-list': app => app.go('official'),
  'od-tab': (app, v) => { app.st.detailTab = v; H.renderApp(app); },
  'od-trial': app => { const o = app.st.official.find(x => x.id === (app.st.officialDetail || 'o1')); const src = o && srcItem(app.st, o); if (!src) throw new Error('找不到来源接口'); AF.runTrial(src, app); H.renderApp(app); },
  'put-on-open': (app, v, el) => H.openModal(app, 'official-put-on', { src: 'mock', oid: '', note: '' }, el, '.modal select'),
  'export-open': (app, v, el) => H.openModal(app, 'export-doc', {}, el),
  'app-open': (app, id) => { app.st.pageTab['app'] = id; H.renderApp(app); },
  'app-del': (app, id, el) => { const p = app.st.projects.find(x => x.id === id); if (!p) throw new Error('找不到项目：' + id); H.openModal(app, 'confirm', { title: '删除项目「' + p.name + '」', text: '删除后该项目的密钥立即失效，已绑定的接口授权一并解除。继续？', ok: '删除项目', act: 'app-del-ok', val: id, danger: true }, el); },
  'app-del-ok': (app, id) => { const st = app.st, i = st.projects.findIndex(x => x.id === id); if (i < 0) throw new Error('找不到项目：' + id); st.projects.splice(i, 1); if (st.bind) delete st.bind[id]; st.pageTab['app'] = (st.projects[0] || {}).id || null; H.closeModal(app); H.renderApp(app); H.toast(app, '项目已删除'); },
  'app-reset': (app, id, el) => { const p = app.st.projects.find(x => x.id === id); if (!p) throw new Error('找不到项目：' + id); H.openModal(app, 'confirm', { title: '重置「' + p.name + '」的密钥', text: '旧密钥立即失效，正在使用它的调用方会收到 401，需要换发新密钥。继续？', ok: '重置密钥', act: 'app-reset-ok', val: id, danger: true }, el); },
  'app-reset-ok': (app, id) => { const st = app.st; if (st.appkey) delete st.appkey[id]; keyOf(st, id); H.closeModal(app); H.renderApp(app); H.toast(app, '已签发新密钥，明文仅展示一次'); },
  'app-add-open': (app, pid, el) => H.openModal(app, 'app-add-api', { pid, oid: '' }, el, '.modal select'),
  'app-remove-api': (app, oid, el) => { const pid = app.st.pageTab['app'] || app.st.projects[0].id; const bound = boundOf(app.st, pid); const i = bound.indexOf(oid); if (i < 0) throw new Error('该项目没有绑定这个接口'); H.openModal(app, 'confirm', { title: '移除接口授权', text: '移除后该项目不能再调用这个接口。继续？', ok: '移除', act: 'app-remove-ok', val: pid + '.' + oid, danger: true }, el); },
  'app-remove-ok': (app, val) => { const st = app.st, parts = val.split('.'), pid = parts[0], oid = parts.slice(1).join('.'); const bound = boundOf(st, pid), i = bound.indexOf(oid); if (i >= 0) bound.splice(i, 1); const p = st.projects.find(x => x.id === pid); if (p) p.apis = Math.max(0, p.apis - 1); H.closeModal(app); H.renderApp(app); H.toast(app, '已移除授权'); },
  'trace-tab': (app, v) => { app.st.pageTab['trace'] = v; H.renderApp(app); },
  'trace-time': (app, v) => { app.st.query.traceTime = v; H.renderApp(app); },
  'trace-status': (app, v) => { app.st.query.traceStatus = v; H.renderApp(app); },
  'trace-open': (app, i, el) => { const r = TRACE[Number(i)]; if (!r) throw new Error('找不到调用记录：' + i); H.openDrawer(app, 'trace-detail', { i: Number(i) }, el); },
  'tasks-tab': (app, v) => { app.st.pageTab['tasks'] = v; H.renderApp(app); },
  'task-log': (app, id) => { const t = TASKS.find(x => x.id === id); if (!t) throw new Error('找不到任务：' + id); H.toast(app, '最近一次：' + t.last, 'info'); },
  'task-del': (app, id, el) => { const t = TASKS.find(x => x.id === id); if (!t) throw new Error('找不到任务：' + id); H.openModal(app, 'confirm', { title: '删除任务「' + t.name + '」', text: '调度同时会在 XXL-Job 里停用。继续？', ok: '删除', act: 'task-del-ok', val: id, danger: true }, el); },
  'task-del-ok': app => { H.closeModal(app); H.toast(app, '示例数据不真正删除', 'info'); },
  'tests-tab': (app, v) => { app.st.pageTab['tests'] = v; H.renderApp(app); },
  'tests-del': (app, id, el) => { const t = TESTS.find(x => x.id === id); if (!t) throw new Error('找不到用例：' + id); H.openModal(app, 'confirm', { title: '删除用例「' + t.name + '」', text: '删除后不可恢复。继续？', ok: '删除', act: 'tests-del-ok', val: id, danger: true }, el); },
  'tests-del-ok': app => { H.closeModal(app); H.toast(app, '示例数据不真正删除', 'info'); },
  'inst-filter': (app, v) => { app.st.query.instEng = v; H.renderApp(app); },
  'inst-open': (app, id) => { app.st.pageTab['inst'] = id; H.renderApp(app); },
  'inst-close': app => { app.st.pageTab['inst'] = null; H.renderApp(app); },
  'inst-new': (app, v, el) => H.openModal(app, 'new-instance', { name: '', instType: 'MySQL', addr: '', user: '', pwd: '' }, el, '.modal input'),
  'sem-open': (app, t) => { app.st.pageTab['sem'] = t; H.renderApp(app); },
  'sem-open-table': (app, t) => { app.st.pageTab['sem'] = t; app.go('semantics'); },
  'library-tab': (app, v) => { app.st.pageTab['library'] = v; H.renderApp(app); },
  'tpl-try': (app, id) => { const t = tplAll(app.st).find(x => x.id === id); if (!t) throw new Error('找不到模板：' + id); app.st.nl.question = t.q; app.go('nl2data'); },
  'tpl-del': (app, id, el) => { const t = tplAll(app.st).find(x => x.id === id); if (!t) throw new Error('找不到模板：' + id); H.openModal(app, 'confirm', { title: '删除「' + t.q + '」', text: '引用这个模板的报表将取不到数。继续？', ok: '删除', act: 'tpl-del-ok', val: id, danger: true }, el); },
  'tpl-del-ok': app => { H.closeModal(app); H.toast(app, '示例数据不真正删除', 'info'); },
  'models-tab': (app, v) => { app.st.pageTab['models'] = v; H.renderApp(app); },
  'model-ready': app => { app.st.modelReady = true; H.renderApp(app); H.toast(app, '已启用默认对话模型'); },
  'model-default': (app, val) => { const parts = val.split('.'), g = MODELS[parts[0]]; const m = g.rows.find(x => x.id === parts[1]); if (!m) throw new Error('找不到模型：' + val); g.rows.forEach(x => { x.def = x === m; }); H.renderApp(app); H.toast(app, '已将 ' + m.name + ' 设为默认'); },
  'wh-new': (app, v, el) => H.openModal(app, 'new-webhook', { name: '', url: '', secret: false, evTask: true, ev5xx: true }, el, '.modal input'),
  'wh-del': (app, id, el) => { const w = whAll(app.st).find(x => x.id === id); if (!w) throw new Error('找不到 Webhook：' + id); H.openModal(app, 'confirm', { title: '删除 Webhook「' + w.name + '」', text: '删除后不再向该地址推送事件。继续？', ok: '删除', act: 'wh-del-ok', val: id, danger: true }, el); },
  'wh-del-ok': (app, id) => { const st = app.st, i = st.webExtra ? st.webExtra.findIndex(x => x.id === id) : -1; if (i >= 0) st.webExtra.splice(i, 1); H.closeModal(app); H.renderApp(app); H.toast(app, i >= 0 ? '已删除' : '示例数据不真正删除', i >= 0 ? 'success' : 'info'); },
  'audit-mod': (app, v) => { app.st.query.auditMod = v; H.renderApp(app); }
});
AF.TRACE = TRACE;
/* 查询模板沉淀：自然语言取数「存为模板」会写进来 */
AF.addTemplate = tpl => { TPLS.unshift(Object.assign({ id: 'tp' + (TPLS.length + 1), q: '', type: '查询模板', verified: '已验证', published: '草稿', ds: '订单库（只读）' }, tpl)); };
})();
