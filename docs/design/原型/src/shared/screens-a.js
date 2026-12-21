
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, panel, empty, banner, pageHead, life, code, clone } = H;
const IN = (name, where, required, desc) => ({ name, in: where, required, desc });
const OUT = (name, type, sample, note) => ({ name, type, sample, note });
const TYPES = ['string', 'number', 'boolean', 'date', 'object', 'array'];
const PLACES = [['path', '路径'], ['query', 'Query'], ['body', '请求体'], ['header', '请求头']];
const stepsBar = (names, cur, label) => '<ol class="life" aria-label="' + label + '">' + names.map((n, i) => '<li class="life-step' + (i < cur ? ' done' : '') + '"' + (i === cur ? ' aria-current="step"' : '') + '><span class="life-dot" aria-hidden="true">' + (i < cur ? ic('check', 12) : i + 1) + '</span>' + n + '</li>').join('') + '</ol>';
const nodeName = t => AF.NODES.find(n => n[0] === t)[1];
let seq = 0;
const nextId = k => k[0] + 'n' + (++seq);

/* ---------- 工作台 ---------- */
function askPanel(app) {
  const st = app.st;
  return panel('', '<div class="ask">' + inp({ model: 'ask', value: st.ask, ph: '例如：做一个返回商品列表的接口，支持按分类筛选，每页 20 条', attr: 'aria-label="用一句话描述要做的接口"' }) +
    btn('生成接口', { variant: 'primary', act: 'ask-start', icon: 'spark' }) + btn('导入 OpenAPI', { variant: 'secondary', act: 'import-openapi', icon: 'upload' }) + '</div>' +
    (st.modelReady ? '' : '<div class="panel-body">' + banner('warning', 'alert', '还没有配置 AI 模型，暂时不能根据描述生成草稿。', btn('去配置 AI 模型', { go: 'models', variant: 'secondary', size: 'sm' })) + '</div>'), { flush: true, label: '一句话新建' }) +
    '<div class="intents">' + Object.keys(AF.KIND).map(k => '<a class="intent" href="#' + AF.KIND[k].list + '" data-go="' + AF.KIND[k].list + '"><h2>' + ic(AF.KIND[k].icon) + AF.KIND[k].label + '</h2><p>' + AF.KIND[k].what + '</p><span class="go">进入列表' + ic('chevron', 12) + '</span></a>').join('') +
    '<a class="intent" href="#nl2data" data-go="nl2data"><h2>' + ic('message') + '自然语言取数</h2><p>用一句话向数据库提问，拿到 SQL 和结果，再变成接口</p><span class="go">开始提问' + ic('chevron', 12) + '</span></a></div>';
}
const itemRow = it => {
  const K = AF.KIND[it.kind];
  return [method(it.method), '<button type="button" class="btn" data-act="go-item" data-val="' + it.id + '" data-k="go-item:' + it.id + '"><span class="rowtitle">' + esc(it.name) + '</span></button><span class="sub">' + pathOf(K.prefix + it.path) + '</span>',
    H.mini(it), H.statusOf(it), esc(it.updated), '<div class="rowact">' + btn(it.stage >= 3 ? '打开' : H.nextLabel(it), { go: K.guide, param: it.id, variant: 'secondary', size: 'xs' }) + '</div>'];
};
AF.screens.workbench = app => {
  const st = app.st, items = st.items;
  const todo = [['配置 AI 模型', 'models', st.modelReady, '让平台能读懂你的一句话描述'], ['连接数据源', 'instances', false, '接上数据库或缓存，取数和做接口都要用'], ['做第一个接口', 'new', items.length > 0, '描述需求，AI 生成草稿，确认后试运行'], ['上线给调用方', 'official', st.official.length > 0, '存为版本后上线，把调用地址发给调用方']];
  let body;
  if (st.firstRun) {
    body = panel('四步开始', todo.map((t, i) => '<div class="todo' + (t[2] ? ' done' : '') + '"><span class="todo-no" aria-hidden="true">' + (t[2] ? ic('check', 12) : i + 1) + '</span><div><div class="rowtitle">' + t[0] + '</div><p class="hint">' + t[3] + '</div>' + btn(t[2] ? '查看' : '去完成', { go: t[1], variant: t[2] ? 'ghost' : 'secondary', size: 'sm' }) + '</div>').join(''), { flush: true, meta: '首次使用' });
  } else {
    const active = items.filter(i => i.stage < 4), live = items.filter(i => i.stage >= 4), pending = items.filter(i => i.stage === 2);
    body = '<div class="twocol"><div>' + panel('进行中', table(['', '接口', '进度', '状态', { label: '更新', r: true }, ''], active.map(itemRow), { label: '进行中的接口' }), { meta: active.length + ' 个', flush: true }) + '</div><div class="stack">' +
      panel('需要你处理', pending.map(i => '<div class="listrow"><div class="grow"><div class="title">' + esc(i.name) + ' 已存为 v' + i.version + '</div><div class="sub">可以上线了</div></div>' + btn('去上线', { go: AF.KIND[i.kind].guide, param: i.id, variant: 'secondary', size: 'xs' }) + '</div>').join('') || '<div class="panel-body hint">暂时没有需要处理的。</div>', { flush: true }) +
      panel('最近上线', live.slice(0, 4).map(i => '<div class="listrow"><div class="grow"><div class="title">' + esc(i.name) + '</div><div class="sub">v' + i.version + ' · ' + pathOf('/open' + i.path) + '</div></div>' + btn('调用信息', { act: 'share-open', val: i.id, variant: 'secondary', size: 'xs' }) + '</div>').join(''), { flush: true }) + '</div></div>';
  }
  return pageHead('工作台', '', '用一句话描述需求，平台带你走完：定义 → 试运行 → 存为版本 → 上线 → 交给调用方。') + '<div class="stack">' + askPanel(app) + body + '</div>';
};

/* ---------- 新建向导 ---------- */
AF.WIZ = {
  mock: { sentence: '做一个返回购物车商品列表的接口，带上商品名称、单价、数量和小计。', name: '购物车商品', desc: '返回购物车里的商品、数量和小计', method: 'GET', path: '/cart/items', group: '交易', stream: false, scenarios: [],
    inputs: [],
    outputs: [OUT('list[].skuId', 'string', '"KB-87-W"', '商品编码'), OUT('list[].title', 'string', '"无线机械键盘"', '商品名称'), OUT('list[].price', 'number', '399', '单价（元）'), OUT('list[].qty', 'number', '2', '数量'), OUT('list[].subtotal', 'number', '798', '小计（元）')] },
  client: { sentence: '接入天气服务：传城市名，返回今天的天气；密钥放在请求头里，不要暴露给调用方。', name: '今日天气', desc: '转发到天气服务，返回城市当日天气', method: 'GET', path: '/weather/today', url: 'https://weather.example.com/v1/today', headers: [{ name: 'X-Api-Key', value: '#WEATHER_API_KEY' }], query: [], group: '外部服务',
    inputs: [IN('city', 'query', true, '城市名，如 深圳')], outputs: [OUT('city', 'string', '"深圳"', '城市'), OUT('tempC', 'number', '21', '气温（℃）'), OUT('text', 'string', '"多云"', '天气描述')] },
  dbapi: { sentence: '从订单库里查最近 7 天每天的成交额，做成一个接口，按天返回。', name: '近 7 天成交额', desc: '按天返回最近 7 天的实付成交额', method: 'GET', path: '/daily-gmv', instance: '订单库（只读）', group: '报表',
    sql: "SELECT DATE(paid_at) AS day, SUM(amount) AS gmv\nFROM orders\nWHERE paid_at >= CURRENT_DATE - INTERVAL 7 DAY\n  AND status = 'PAID'\nGROUP BY day\nORDER BY day;",
    inputs: [], outputs: [OUT('day', 'date', '"2026-12-17"', '日期'), OUT('gmv', 'number', '48210.5', '成交额（元）')] },
  forward: { sentence: '做一个商品详情接口：先查商品基本信息，再带上这个商品的库存，合成一个结果返回。', name: '商品详情', desc: '商品基本信息加上库存，一次返回', method: 'GET', path: '/product-detail', group: '商品',
    inputs: [IN('id', 'path', true, '商品编号')],
    steps: [{ type: 'service', name: '调用后端服务', uses: '商品信息（模拟数据 · v1）', with: '入参 id → 商品编号', out: '商品数据 product' }, { type: 'fetch', name: '数据源转发', uses: '库存查询（数据接口 · v2）', with: 'product.sku → 商品编码', out: '库存数据 stock' }, { type: 'output', name: '结果组装', uses: '直接组装', with: '—', out: 'product 与 stock 合并输出' }],
    outputs: [OUT('product.id', 'string', '"P10086"', '商品编号'), OUT('product.title', 'string', '"无线机械键盘"', '商品名称'), OUT('stock.count', 'number', '120', '库存件数')] }
};
AF.EXAMPLES = {
  mock: ['做一个返回购物车商品列表的接口，带上名称、单价、数量和小计', '做一个提交退款申请的接口，传订单号和原因，返回受理编号', '做一个 SSE 接口，持续推送通知'],
  client: ['接入天气服务：传城市名，返回今天的天气；密钥放在请求头里', '接入短信服务：传手机号和模板编号，返回短信流水号', '接入风控服务：传订单号和金额，返回风险分'],
  dbapi: ['从订单库里查最近 7 天每天的成交额，做成一个接口，按天返回', '按状态分页查询订单，做成接口，支持每页条数和偏移量', '从 Redis 里读用户会话，传用户编号，返回会话令牌'],
  forward: ['做一个商品详情接口：先查商品基本信息，再带上库存，合成一个结果返回', '做一个订单详情聚合接口：先查订单，再查用户信息，合成一个结果', '做一个下单风控接口：先评分，超过 80 分再发通知']
};
/* 从一句话里判断接口类型：先看有没有「先…再…」的组合特征，再看是不是取数或外部接口 */
function detectKind(s) { return /先.{0,12}再|合成|聚合|带上/.test(s) ? 'forward' : /SQL|数据库|成交额|按天|统计|查询|查最近|Redis|从.+库/.test(s) ? 'dbapi' : /接入|第三方|天气|短信|密钥|服务/.test(s) ? 'client' : 'mock'; }
function startWizard(app, sentence, kind) {
  app.st.wizard = { kind: kind || 'mock', step: 'need', sentence: sentence || '', draft: null, generating: false, sample: {}, trial: null, fresh: false };
  app.go('new');
}
AF.screens.new = app => {
  const st = app.st;
  const w = st.wizard || (st.wizard = { kind: 'mock', step: 'need', sentence: '', draft: null, generating: false, sample: {}, trial: null, fresh: false });
  const K = AF.KIND[w.kind], noModel = banner('warning', 'alert', '还没有配置 AI 模型，暂时不能根据描述生成草稿。可以先去配置，也可以手动填写。', btn('去配置 AI 模型', { go: 'models', variant: 'secondary', size: 'sm' }));
  let body = '', foot = '';
  if (w.generating) {
    body = panel('正在生成草稿', '<div class="skel skel--s"></div><div class="skel skel--l"></div><div class="skel skel--m"></div><div class="skel skel--l"></div><div class="skel skel--m"></div>', { meta: '读取「' + esc(w.sentence) + '”' });
  } else if (w.step === 'need') {
    body = panel('这是哪一类接口？', '<div class="kindgrid" role="group" aria-label="接口类型">' + Object.keys(AF.KIND).map(k => '<button type="button" class="kind" aria-pressed="' + (k === w.kind) + '" data-act="wiz-kind" data-val="' + k + '" data-k="wiz-kind:' + k + '">' + ic(AF.KIND[k].icon, 20) + '<span><h2>' + AF.KIND[k].label + '</h2><p>' + AF.KIND[k].what + '</p></span></button>').join('') + '</div>', { meta: '决定草稿怎么生成' }) +
      panel('用一句话描述需求', '<div class="formstack">' + (st.modelReady ? '' : noModel) + field('需求描述', ta({ model: 'wizard.sentence', value: w.sentence, rows: 3, ph: '想解决什么、调用方传什么、要拿到什么' }), { req: true }) +
        '<div class="row row--wrap"><span class="hint">试试示例：</span>' + AF.EXAMPLES[w.kind].map((e, i) => '<button type="button" class="chip" data-act="wiz-example" data-val="' + i + '" data-k="wiz-example:' + i + '">' + esc(e.length > 16 ? e.slice(0, 16) + '…' : e) + '</button>').join('') + '</div></div>', { label: '需求描述' });
    foot = '<span class="hint">AI 只生成草稿，确认前不会保存。</span><div class="row">' + (st.modelReady ? '' : btn('手动填写', { act: 'wiz-manual' })) + btn('生成草稿', { variant: 'primary', act: 'wiz-gen', icon: 'spark', disabled: !st.modelReady }) + '</div>';
  } else if (w.step === 'confirm') {
    const d = w.draft, P = 'wizard.draft.';
    body = (w.fresh ? banner('success', 'spark', '草稿已生成。请确认：调用方传什么、返回什么。改完再试运行。') : '') +
      panel('接口做什么', '<div class="formgrid">' + field('接口名称', inp({ model: P + 'name', value: d.name }), { req: true }) + field('所属分组', inp({ model: P + 'group', value: d.group })) + field('一句话说明', ta({ model: P + 'desc', value: d.desc, rows: 2 }), { span2: true }) + '</div>', { label: '接口基本信息' }) +
      (d.sql ? panel('取什么数', code(d.sql, { lang: 'sql', bar: 'SQL · 只读' }), { label: '取数 SQL' }) : '') +
      (d.url ? panel('转发到哪个外部接口', '<div class="row">' + method(d.method) + pathOf(d.url) + '</div>' + headerChips(d), { label: '外部接口' }) : '') +
      (d.steps ? panel('处理步骤', AF.stepsList(d.steps), { label: '处理步骤' }) : '') +
      panel('调用方需要传什么', AF.inputsTable(P, d, 'wiz-del-in'), { meta: d.inputs.length + ' 个', actions: btn('加一个入参', { act: 'wiz-add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('返回什么', AF.outputsTable(P, d, 'wiz-del-out'), { meta: d.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'wiz-add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true });
    foot = btn('返回修改', { act: 'wiz-back', icon: 'arrow-left' }) + '<div class="row">' + btn('重新生成', { act: 'wiz-gen' }) + btn('下一步：试一试', { variant: 'primary', act: 'wiz-next' }) + '</div>';
  } else {
    const d = w.draft;
    body = panel('试一试', '<div class="stack">' + (d.sql ? code(d.sql, { lang: 'sql', bar: '执行的 SQL' }) : '') + '<div>' + method(d.method) + ' ' + pathOf((AF.KIND[w.kind].prefix || '') + d.path) + '</div>' +
      AF.sampleForm(app, d, 'wizard.sample.') + '<div class="row">' + btn('试运行', { act: 'wiz-trial', icon: 'play', variant: 'secondary' }) + '<span class="hint">这就是调用方会拿到的内容。</span></div>' + AF.trialResult(w.trial) + '</div>', { flush: true, label: '试运行' });
    foot = btn('返回修改', { act: 'wiz-back', icon: 'arrow-left' }) + '<div class="row"><span class="hint">' + (w.trial ? '试运行通过。' : '还没有试运行，也可以先存为草稿。') + '</span>' + btn('存为草稿', { variant: 'primary', act: 'wiz-save' }) + '</div>';
  }
  return '<div class="wiz"><div class="wiz-head">' + btn('返回工作台', { go: 'workbench', icon: 'arrow-left', size: 'sm' }) + '<h1>新建接口</h1><p class="desc">三步生成一个可试运行的草稿：描述需求、确认字段、试一试。</p></div>' +
    stepsBar(['描述需求', '确认字段', '试一试'], w.step === 'need' ? 0 : w.step === 'confirm' ? 1 : 2, '新建步骤') + body + '<div class="wiz-foot">' + foot + '</div></div>';
};

/* ---------- 入参 / 返回字段 / 示例值 / 试运行结果（向导与编辑页共用） ---------- */
AF.inputsTable = (P, it, delAct) => table(['参数名', '位置', '必填', '说明', ''], it.inputs.map((x, j) => [
  inp({ model: P + 'inputs.' + j + '.name', value: x.name, attr: 'aria-label="参数名"' }),
  sel(PLACES, { model: P + 'inputs.' + j + '.in', value: x.in }),
  '<label class="check"><input type="checkbox" data-check="' + P + 'inputs.' + j + '.required" data-k="check:' + P + 'inputs.' + j + '.required" aria-label="必填"' + (x.required ? ' checked' : '') + '></label>',
  inp({ model: P + 'inputs.' + j + '.desc', value: x.desc, attr: 'aria-label="说明"' }),
  '<div class="rowact">' + iconBtn('x', delAct, '删除这个入参', j) + '</div>']), { label: '调用方需要传的参数' });
AF.outputsTable = (P, it, delAct) => table(['字段', '类型', '示例值', '说明', ''], it.outputs.map((x, j) => [
  inp({ model: P + 'outputs.' + j + '.name', value: x.name, attr: 'aria-label="字段"' }),
  sel(TYPES, { model: P + 'outputs.' + j + '.type', value: x.type }),
  inp({ model: P + 'outputs.' + j + '.sample', value: x.sample, attr: 'aria-label="示例值"' }),
  inp({ model: P + 'outputs.' + j + '.note', value: x.note, attr: 'aria-label="说明"' }),
  '<div class="rowact">' + iconBtn('x', delAct, '删除这个返回字段', j) + '</div>']), { label: '返回字段' });
const defaultSample = n => /id$/i.test(n) ? 'A20261217001' : /day|date|time/i.test(n) ? '2026-12-17' : n === 'limit' ? '20' : n === 'page' ? '1' : n === 'offset' ? '0' : /phone/.test(n) ? '13800000000' : /amount|gmv|price|qty|stock|count|tempC|score/.test(n) ? '299' : n === 'city' ? '深圳' : '示例值';
AF.sampleForm = (app, it, P) => it.inputs.length ? '<div class="formgrid">' + it.inputs.map(x => field(x.name + (x.required ? ' · 必填' : ''), inp({ model: P + x.name, value: H.getPath(app.st, P + x.name) || defaultSample(x.name) }), { hint: x.desc })).join('') + '</div>' : '<p class="hint">这个接口不需要入参。</p>';
AF.trialResult = t => t && t.body != null ? code(typeof t.body === 'string' ? t.body : JSON.stringify(t.body, null, 2), { lang: 'json', bar: t.status + ' OK · ' + t.ms + ' ms', label: '试运行结果' }) : '';
/* 试运行：按返回字段生成示例响应；组合接口由 AF.trialHook 补上每一步的输入输出 */
function runTrial(it, app) {
  it.trial = { status: 200, ms: 20 + Math.floor(Math.random() * 80), body: H.sampleOf(it.outputs) };
  if (AF.trialHook) AF.trialHook(it, app);
  return it.trial;
}
AF.stepsList = steps => '<div class="steps">' + steps.map((s, i) => '<div class="stepcard"><div class="stepcard-head"><span class="mono">' + (i + 1).toString().padStart(2, '0') + '</span><h2>' + esc(s.name) + '</h2>' + tag(nodeName(s.type), 'neutral') + '</div><div class="stepcard-body"><dl class="io"><dt>用到</dt><dd>' + esc(s.uses) + '</dd><dt>传入</dt><dd>' + esc(s.with) + '</dd><dt>得到</dt><dd>' + esc(s.out) + '</dd></dl></div></div>').join('') + '</div>';

/* ---------- 四类接口的列表页 ---------- */
function listPage(app, kind) {
  const st = app.st, K = AF.KIND[kind], all = st.items.filter(i => i.kind === kind);
  const q = (st.query[kind] || '').trim(), g = st.group[kind] || '';
  const groups = Array.from(new Set(all.map(i => i.group)));
  const rows = all.filter(i => (!g || i.group === g) && (!q || (i.name + ' ' + i.path).toLowerCase().includes(q.toLowerCase())));
  const create = btn('新建', { variant: 'primary', act: 'new-item', val: kind, icon: 'plus' });
  if (!all.length) return pageHead(K.label, K.alias, K.what + '。') + empty(K.icon, '还没有' + K.one, K.what + '。用一句话描述需求，AI 帮你生成草稿。', btn('新建' + K.one, { variant: 'primary', act: 'new-item', val: kind, icon: 'plus' }));
  const rail = panel('', '<div class="rail"><div class="rail-head"><h2>分组</h2></div><div class="list">' + [['', '全部分组', all.length]].concat(groups.map(x => [x, x, all.filter(i => i.group === x).length]))
    .map(x => '<a class="rowitem" href="#' + K.list + '" data-act="filter-group" data-val="' + esc(x[0]) + '" data-kind="' + kind + '" aria-current="' + (g === x[0]) + '"><span class="t">' + esc(x[1]) + '</span><span class="tag tag--neutral">' + x[2] + '</span></a>').join('') + '</div></div>', { flush: true, label: '按分组筛选' });
  const main = rows.length ? panel('全部' + K.one, '<div class="toolbar">' + inp({ model: 'query.' + kind, value: st.query[kind] || '', ph: '搜索名称或路径', attr: 'data-rerender aria-label="搜索名称或路径"' }) + '<span class="spacer"></span><span class="hint">' + rows.length + ' 个</span></div>' +
    table(['', K.one, '进度', '状态', { label: '更新', r: true }, ''], rows.map(itemRow), { label: K.one + '列表' }), { flush: true })
    : empty('search', '没有匹配的' + K.one, '换个关键词，或切回全部分组。', btn('清除筛选', { act: 'filter-clear', val: kind }));
  return pageHead(K.label, K.alias, K.what + '。', create) + '<div class="split">' + rail + main + '</div>';
}
Object.keys(AF.KIND).forEach(k => { AF.screens[AF.KIND[k].list] = app => listPage(app, k); });

/* ---------- 编辑页外壳：页头 + 流程条 + 未保存提示位 ---------- */
function itemHead(app, it) {
  const K = AF.KIND[it.kind], route = app.st.route;
  return '<div class="itemhead"><a class="iconbtn" href="#' + K.list + '" data-go="' + K.list + '" aria-label="返回' + K.label + '列表" data-k="back">' + ic('arrow-left') + '</a>' +
    '<div class="grow"><h1>' + esc(it.name) + '</h1><div class="sub">' + it.method + ' ' + esc(K.prefix + it.path) + ' · ' + esc(it.group) + ' · 更新于 ' + esc(it.updated) + '</div></div>' + H.statusOf(it) +
    seg([[K.guide, '引导模式'], [K.expert, '专家模式']], route === 'forward-canvas' ? K.expert : route, 'mode', { label: '编辑方式' }) +
    btn('删除', { act: 'delete-item', icon: 'trash' }) + btn('保存', { variant: 'secondary', act: 'save-item' }) + (it.stage >= 4 ? '' : btn(H.nextLabel(it), { variant: 'primary', act: 'primary' })) + '</div>';
}
function editorShell(app, it, inner) {
  return itemHead(app, it) + life(it.stage) + '<div data-dirty-slot' + (app.st.dirty ? '' : ' hidden') + '>' + (app.st.dirty ? H.dirtyBanner(app) : '') + '</div>' + inner;
}
function trialPanel(app, it) {
  return panel('试一试', '<div class="stack">' + AF.sampleForm(app, it, 'sample.' + it.id + '.') + btn('试运行', { act: 'trial-run', icon: 'play', variant: 'secondary' }) + AF.trialResult(it.trial) + (AF.stepTrial ? AF.stepTrial(it) : '') + '</div>', { label: '试运行' });
}
const NEXT_HINT = it => ['先试运行一次，确认返回的内容对不对。', '试运行通过后存为版本。版本是固定的快照，上线用的是版本，不是正在编辑的配置。', '上线后，调用方就能通过 /open' + it.path + ' 访问 v' + it.version + '。之后修改配置不会影响线上。', '把调用地址和配置片段发给调用方，他们就不用再来问你接口怎么调。', '已经交给调用方。有修改时先存为新版本，再到「已上线接口」里上架。'][it.stage];
function nextPanel(app, it) {
  return panel('下一步', '<div class="stack">' + banner('info', 'info', NEXT_HINT(it)) + (it.stage >= 4 ? '<div class="row">' + btn('查看调用信息', { act: 'share-open', val: it.id, variant: 'secondary', size: 'sm' }) + btn('存为新版本', { act: 'primary', size: 'sm' }) + '</div>' : '') + '</div>', { label: '下一步' });
}
AF.itemHead = itemHead; AF.editorShell = editorShell; AF.trialPanel = trialPanel; AF.nextPanel = nextPanel;

/* ---------- 引导模式：按接口类型组织的小节 ---------- */
const headerChips = it => '<div class="chips">' + (it.headers || []).map(h => '<span class="tag tag--neutral mono">' + esc(h.name) + ': ' + esc(h.value) + '</span>').join('') + '</div>';
const reqRow = (it, P) => '<div class="reqline reqline--bare">' + sel(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], { model: P + 'method', value: it.method, attr: 'aria-label="请求方法"' }) + '<span class="prefix">/mock</span>' + inp({ model: P + 'path', value: it.path, ph: '/orders/{id}', attr: 'aria-label="接口路径"' }) + '</div>';
const GUIDES = {
  mock(app, it, P) {
    return panel('这个接口做什么', '<div class="formgrid">' + field('接口名称', inp({ model: P + 'name', value: it.name }), { req: true }) + field('所属分组', inp({ model: P + 'group', value: it.group })) + field('一句话说明', ta({ model: P + 'desc', value: it.desc, rows: 2 }), { span2: true }) + '</div>', { label: '基本信息' }) +
      panel('调用方怎么调用', '<div class="formstack">' + reqRow(it, P) + '<p class="hint">路径里可以写 {id} 这样的占位，调用方传什么，返回里就能用什么。</p><div class="row">' + sw(P + 'stream', it.stream, '以流式返回') + '<span>以流式（SSE）返回</span></div></div>', { label: '调用方式' }) +
      panel('调用方需要传什么', AF.inputsTable(P, it, 'del-in'), { meta: it.inputs.length + ' 个', actions: btn('加一个入参', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('返回什么', AF.outputsTable(P, it, 'del-out') + '<details><summary>查看示例响应</summary>' + code(JSON.stringify(H.sampleOf(it.outputs), null, 2), { lang: 'json', bar: '示例响应' }) + '</details>', { meta: it.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('特殊情况', table(['当……时', '就返回', ''], (it.scenarios || []).map((s, j) => [inp({ model: P + 'scenarios.' + j + '.when', value: s.when, ph: '例如：订单不存在', attr: 'aria-label="情况"' }), '<div class="row">' + sel(['200', '201', '400', '401', '403', '404', '409', '422', '500'], { model: P + 'scenarios.' + j + '.status', value: s.status, attr: 'aria-label="响应状态码"' }) + inp({ model: P + 'scenarios.' + j + '.body', value: s.body, ph: '返回内容', attr: 'aria-label="返回内容"' }) + '</div>', '<div class="rowact">' + iconBtn('x', 'del-scene', '删除这种情况', j) + '</div>']), { label: '特殊情况' }) +
        '<div class="panel-body">' + btn('加一种情况', { act: 'add-scene', icon: 'plus', size: 'sm', variant: 'secondary' }) + '</div>', { flush: true });
  },
  client(app, it, P) {
    return panel('要调用哪个外部接口', '<div class="formstack"><div class="formgrid">' + field('接口名称', inp({ model: P + 'name', value: it.name }), { req: true }) + field('所属分组', inp({ model: P + 'group', value: it.group })) + field('外部接口地址', inp({ model: P + 'url', value: it.url }), { span2: true, req: true }) + field('鉴权与密钥', headerChips(it), { span2: true, hint: '密钥用 #变量 引用平台环境变量，不会返回给调用方。增删请求头请到「专家模式」的「配置设计」。' }) + '</div>' +
      '<p class="hint">请求头、查询参数、请求体的完整配置在「专家模式」的「配置设计」里。</p></div>', { label: '外部接口' }) +
      panel('调用方需要传什么', AF.inputsTable(P, it, 'del-in'), { meta: it.inputs.length + ' 个', actions: btn('加一个入参', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('哪些参数会转发给外部接口', table(['调用方参数', '转发位置', '外部参数名'], it.inputs.map(x => [esc(x.name), PLACES.find(p => p[0] === x.in)[1], esc(x.name)]), { label: '参数转发' }) + '<div class="panel-body"><p class="hint">默认同名直传。要改名或填固定值，请到「专家模式」的「配置设计」里改。</p></div>', { flush: true }) +
      panel('返回什么', AF.outputsTable(P, it, 'del-out'), { meta: it.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true });
  },
  dbapi(app, it, P) {
    return panel('从哪个数据库取数', '<div class="formgrid">' + field('数据库实例', sel(['订单库（只读）', '报表库（只读）', '会话缓存（Redis）'], { model: P + 'instance', value: it.instance }), { req: true }) + field('接口名称', inp({ model: P + 'name', value: it.name }), { req: true }) + '</div>', { label: '数据来源' }) +
      panel('取什么数', '<div class="formstack">' + field('用业务语言描述', ta({ model: P + 'plain', value: it.plain || it.desc, rows: 2 }), { hint: '改了描述后让 AI 重新生成 SQL，或直接在 SQL 编辑器里改。' }) + code(it.sql, { lang: 'sql', bar: 'SQL · 只读' }) +
        '<div class="row">' + btn('在 SQL 编辑器中打开', { go: 'dbapi-sql', param: it.id, icon: 'code', variant: 'secondary', size: 'sm' }) + '<span class="hint">变量写成 {name}，和入参名对应。</span></div></div>', { label: '取数内容' }) +
      panel('调用方需要传什么', AF.inputsTable(P, it, 'del-in'), { meta: it.inputs.length + ' 个', actions: btn('加一个入参', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('返回什么', AF.outputsTable(P, it, 'del-out'), { meta: it.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true });
  },
  forward(app, it, P) {
    return panel('接收什么', AF.inputsTable(P, it, 'del-in'), { meta: it.inputs.length + ' 个', actions: btn('加一个入参', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('处理步骤', '<div class="steps">' + (it.steps || []).map((s, i) => '<div class="stepcard"><div class="stepcard-head"><span class="mono">' + (i + 1).toString().padStart(2, '0') + '</span><h2>' + esc(s.name) + '</h2>' + tag(nodeName(s.type), 'neutral') + '<span class="stepcard-act">' + (s.type === 'service' ? '' : iconBtn('x', 'del-step', '删除这一步', i)) + '</span></div><div class="stepcard-body"><dl class="io"><dt>用到</dt><dd>' + inp({ model: P + 'steps.' + i + '.uses', value: s.uses, attr: 'aria-label="用到哪个接口"' }) + '</dd><dt>传入</dt><dd>' + inp({ model: P + 'steps.' + i + '.with', value: s.with, attr: 'aria-label="传入什么"' }) + '</dd><dt>得到</dt><dd>' + inp({ model: P + 'steps.' + i + '.out', value: s.out, attr: 'aria-label="得到什么"' }) + '</dd></dl></div></div>').join('') + '</div>' +
        '<div class="panel-body"><div class="row">' + btn('加一步', { act: 'add-step', icon: 'plus', variant: 'secondary', size: 'sm' }) + '<span class="hint">数据源转发最多 2 步。</span></div></div>', { flush: true, label: '处理步骤' }) +
      panel('返回什么', AF.outputsTable(P, it, 'del-out'), { meta: it.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true });
  }
};
function guidePage(app, kind) {
  const it = H.findItem(app, app.st.param);
  app.st.mode[it.id] = 'guide';
  return editorShell(app, it, '<div class="editor"><div class="formstack">' + GUIDES[kind](app, it, 'items.' + app.st.items.indexOf(it) + '.') + '</div><div class="formstack">' + trialPanel(app, it) + nextPanel(app, it) + '</div></div>');
}
Object.keys(AF.KIND).forEach(k => { AF.screens[AF.KIND[k].guide] = app => guidePage(app, k); });

/* ---------- A 类界面共用的操作 ---------- */
Object.assign(AF.actions, {
  'new-item': (app, kind) => startWizard(app, '', kind),
  'ask-start': app => {
    const s = app.st.ask.trim();
    if (!s) { app.main.querySelector('[data-model="ask"]').focus(); return H.toast(app, '先用一句话描述你想做的接口', 'info'); }
    startWizard(app, s, detectKind(s));
  },
  'wiz-kind': (app, k) => { app.st.wizard.kind = k; H.renderApp(app); },
  'wiz-example': (app, i) => { app.st.wizard.sentence = AF.EXAMPLES[app.st.wizard.kind][Number(i)]; H.renderApp(app); },
  'wiz-gen': app => {
    const w = app.st.wizard;
    if (!app.st.modelReady) throw new Error('未配置 AI 模型时不能生成草稿');
    if (!w.sentence.trim()) return H.toast(app, '先写一句需求描述', 'info');
    w.generating = true; w.trial = null; w.sample = {}; H.renderApp(app);
    app.later(() => { w.generating = false; w.step = 'confirm'; w.fresh = true; w.draft = clone(AF.WIZ[w.kind]); H.renderApp(app); }, 700);
  },
  'wiz-manual': app => {
    const kind = app.st.wizard.kind, id = nextId(kind), d = { id, kind, name: '', desc: '', method: 'GET', path: '/', group: '', stage: 0, version: 0, updated: '刚刚', trial: null, inputs: [], outputs: [] };
    if (kind === 'mock') Object.assign(d, { scenarios: [], stream: false });
    if (kind === 'client') Object.assign(d, { url: '', headers: [], query: [] });
    if (kind === 'dbapi') d.instance = '订单库（只读）';
    if (kind === 'forward') d.steps = [{ type: 'service', name: '调用后端服务', uses: '未绑定目标接口', with: '—', out: '服务返回数据' }, { type: 'output', name: '结果组装', uses: '直接组装', with: '—', out: '最终返回' }];
    app.st.items.push(d); app.st.mode[id] = 'expert'; app.st.wizard = null;
    H.toast(app, '已创建空白草稿，可以直接填写配置'); app.go(AF.KIND[kind].expert, id);
  },
  'wiz-back': app => { const w = app.st.wizard; w.step = w.step === 'try' ? 'confirm' : 'need'; w.trial = null; w.fresh = false; H.renderApp(app); },
  'wiz-next': app => { app.st.wizard.step = 'try'; app.st.wizard.fresh = false; H.renderApp(app); },
  'wiz-trial': app => { const w = app.st.wizard; w.trial = runTrial(w.draft, app); H.renderApp(app); },
  'wiz-save': app => {
    const w = app.st.wizard, it = Object.assign(clone(w.draft), { id: nextId(w.kind), kind: w.kind, stage: 0, version: 0, updated: '刚刚', trial: w.trial });
    app.st.items.push(it); app.st.mode[it.id] = 'guide'; app.st.wizard = null;
    H.toast(app, '草稿已保存'); app.go(AF.KIND[w.kind].guide, it.id);
  },
  'wiz-add-in': app => { app.st.wizard.draft.inputs.push(IN('', 'query', false, '')); H.renderApp(app); },
  'wiz-del-in': (app, j) => { app.st.wizard.draft.inputs.splice(Number(j), 1); H.renderApp(app); },
  'wiz-add-out': app => { app.st.wizard.draft.outputs.push(OUT('', 'string', '', '')); H.renderApp(app); },
  'wiz-del-out': (app, j) => { app.st.wizard.draft.outputs.splice(Number(j), 1); H.renderApp(app); },
  'filter-group': (app, g, el) => { app.st.group[el.dataset.kind] = g; H.renderApp(app); },
  'filter-clear': (app, kind) => { app.st.group[kind] = ''; app.st.query[kind] = ''; H.renderApp(app); },
  mode: (app, route) => { const it = H.findItem(app, app.st.param); if (app.go(route, it.id)) app.st.mode[it.id] = route.indexOf('-expert') >= 0 ? 'expert' : 'guide'; },
  'add-in': app => { H.findItem(app, app.st.param).inputs.push(IN('', 'query', false, '')); H.renderApp(app); },
  'del-in': (app, j) => { H.findItem(app, app.st.param).inputs.splice(Number(j), 1); H.renderApp(app); },
  'add-out': app => { H.findItem(app, app.st.param).outputs.push(OUT('', 'string', '', '')); H.renderApp(app); },
  'del-out': (app, j) => { H.findItem(app, app.st.param).outputs.splice(Number(j), 1); H.renderApp(app); },
  'add-scene': app => { const it = H.findItem(app, app.st.param); (it.scenarios = it.scenarios || []).push({ when: '', where: '参数', key: '', val: '', status: '200', body: '' }); H.renderApp(app); },
  'del-scene': (app, j) => { H.findItem(app, app.st.param).scenarios.splice(Number(j), 1); H.renderApp(app); },
  'del-step': (app, j) => { H.findItem(app, app.st.param).steps.splice(Number(j), 1); H.renderApp(app); },
  'trial-run': app => { runTrial(H.findItem(app, app.st.param), app); H.renderApp(app); },
  'trial-clear': app => { H.findItem(app, app.st.param).trial = null; H.renderApp(app); },
  primary: (app, val, el) => {
    const it = H.findItem(app, app.st.param);
    if (it.stage === 0) { runTrial(it, app); it.stage = 1; H.renderApp(app); H.toast(app, '试运行通过，可以存为版本了'); }
    else if (it.stage === 1 || it.stage >= 4) H.openModal(app, 'version', { id: it.id }, el);
    else if (it.stage === 2) H.openModal(app, 'online', { id: it.id }, el);
    else H.openDrawer(app, 'share', { id: it.id }, el);
  }
});
const EDITOR_ROUTE = /(guide|expert|sql|canvas)$/;
AF.beforeGo = (app, route, param) => {
  const st = app.st;
  if (st.dirty && EDITOR_ROUTE.test(st.route) && route !== st.route) { H.openModal(app, 'unsaved', { go: route, param: EDITOR_ROUTE.test(route) ? st.param : param }); return false; }
  return true;
};
AF.IN = IN; AF.OUT = OUT; AF.nextId = nextId; AF.nodeName = nodeName; AF.stepsBar = stepsBar; AF.defaultSample = defaultSample; AF.runTrial = runTrial;
})();
