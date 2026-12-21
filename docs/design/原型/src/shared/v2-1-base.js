/* ==========================================================================
   v2-1：基础助手、动作扩展、工作台、新建向导
   ========================================================================== */
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, tabs, panel, empty, banner, pageHead, code, clone, band } = H;

/* ---------- 统一交付口径：草稿 → 已试运行 → 待上线 → 已上线 → 已交给调用方 ---------- */
const PHASES = ['草稿', '已试运行', '待上线', '已上线', '已交给调用方'];
const PHASE_TONE = ['neutral', 'info', 'warning', 'success', 'success'];
const NEXT_LABEL = ['去试运行', '存为版本', '上线', '交给调用方', '调用信息'];
const NEXT_SUB = [
  '写清需求或直接填字段，试运行看返回',
  '返回没问题了，存为版本（固定快照，上线用它）',
  '已存好版本，上线后调用方就能访问 /open 地址',
  '上线完成，把调用地址和给 Agent 的配置交出去',
  ''
];
const phaseOf = it => Math.max(0, Math.min(4, it.stage | 0));
const phaseTag = s => tag(PHASES[s], PHASE_TONE[s]);
const stageRail = it => {
  const s = phaseOf(it);
  return '<span class="stagerail" role="img" aria-label="第 ' + (s + 1) + ' / 5 步：' + PHASES[s] + '">' +
    PHASES.map((n, i) => '<i class="' + (i < s ? 'on' : '') + (i === s ? ' cur' : '') + '" title="' + (i < s ? '已完成：' : '当前：') + n + '"></i>').join('') + '</span>';
};
function nextBtn(it, o) {
  o = o || {};
  const s = phaseOf(it);
  return btn(NEXT_LABEL[s], { act: 'wb-next', val: it.id, variant: o.primary ? 'primary' : 'secondary', size: o.size || 'xs' });
}

/* ---------- 动作扩展 ---------- */
Object.assign(AF.actions, {
  'nav-more': app => { app.st.navOpen = !(app.st.navOpen === true); H.renderApp(app); },
  'wb-next': (app, id, el) => {
    const it = H.findItem(app, id), s = phaseOf(it);
    if (s === 0) { app.go(AF.KIND[it.kind].guide, it.id); return; }
    if (s === 1) { H.openModal(app, 'version', { id: it.id }, el); return; }
    if (s === 2) { H.openModal(app, 'online', { id: it.id }, el); return; }
    if (s === 3) { H.openDrawer(app, 'share', { id: it.id }, el); return; }
    H.openDrawer(app, 'share', { id: it.id }, el);
  },
  'nl-tab': (app, v) => { app.st.nl.tab = v; H.renderApp(app); },
  'nl-refine': (app, text) => {
    const nl = app.st.nl;
    if (!nl.result) return;
    nl.turns.push({ q: text, qa: 0 });
    nl.result.ms = 20 + Math.floor(Math.random() * 60);
    H.renderApp(app);
    H.toast(app, '已按「' + text + '」重新生成');
  },
  'nl-newchat': app => { const nl = app.st.nl; nl.turns = []; nl.result = null; nl.question = ''; nl.tab = 'result'; nl.history = []; H.renderApp(app); },
  'official-clear-all': app => { app.st.query.offState = ''; app.st.query.offSrc = ''; app.st.query.official = ''; app.st.pageTab['offTab'] = 'all'; H.renderApp(app); },
  'official-tab': (app, v) => { app.st.query.offState = v; H.renderApp(app); },
  'official-src': (app, v) => { app.st.query.offSrc = v; H.renderApp(app); },
  'official-copy-all': app => H.toast(app, '原型不生成文件；正式版会把当前筛选结果导出为 OpenAPI 3.0 文档', 'info'),
  'off-detail-tab': (app, v) => { app.st.pageTab['offdetail'] = v; H.renderApp(app); },
  'delete-item': (app, v, el) => {
    const it = H.findItem(app, app.st.param);
    H.openModal(app, 'confirm', { title: '删除「' + it.name + '」', text: '删除后不可恢复' + (it.stage >= 3 ? '；已上线的调用会返回 404' : '') + '。继续？', ok: '删除接口', act: 'delete-item-ok', val: it.id, danger: true }, el);
  },
  'delete-item-ok': (app, id) => {
    const st = app.st, i = st.items.findIndex(x => x.id === id);
    if (i < 0) throw new Error('找不到接口：' + id);
    const it = st.items[i];
    st.items.splice(i, 1);
    st.dirty = false;
    H.closeModal(app);
    app.go(AF.KIND[it.kind].list);
    H.toast(app, '接口已删除');
  },
  'add-step': app => {
    const it = H.findItem(app, app.st.param);
    it.steps = it.steps || [];
    const last = it.steps[it.steps.length - 1];
    const step = { type: 'fetch', name: '数据源转发', uses: '', with: '—', out: '数据源返回数据' };
    if (last && last.type === 'output') it.steps.splice(it.steps.length - 1, 0, step); else it.steps.push(step);
    H.renderApp(app);
    H.toast(app, '已加一步，记得选择用到哪个接口');
  }
});

/* ⌘K：补齐「问数据 / Agent 接入」入口 */
AF.commands = function (app) {
  const out = [];
  AF.nav.forEach(g => g[1].forEach(n => out.push({ group: '页面', label: n[1], sub: '跳转到页面', icon: n[2], go: n[0] })));
  out.push({ group: '操作', label: '新建接口', sub: '用一句话描述需求', icon: 'spark', go: 'new' });
  out.push({ group: '操作', label: '问数据', sub: '自然语言取数', icon: 'message', go: 'nl2data' });
  out.push({ group: '操作', label: '把接口交给 Agent', sub: '下载 Skill、签发令牌', icon: 'bot', go: 'agent' });
  app.st.items.forEach(it => out.push({ group: '接口', label: it.name, sub: AF.KIND[it.kind].label + ' · ' + it.method + ' ' + AF.KIND[it.kind].prefix + it.path, icon: AF.KIND[it.kind].icon, go: AF.KIND[it.kind].guide, param: it.id }));
  return out;
};

/* ---------- 工作台 v2 ---------- */
function askPanel(app) {
  const st = app.st;
  return panel('', '<div class="ask">' +
    inp({ model: 'ask', value: st.ask, ph: '例如：做一个返回商品列表的接口，支持按分类筛选，每页 20 条', attr: 'aria-label="用一句话描述要做的接口"' }) +
    btn('生成草稿', { variant: 'primary', act: 'ask-start', icon: 'spark' }) +
    btn('导入 OpenAPI', { variant: 'secondary', act: 'import-openapi', icon: 'upload' }) + '</div>' +
    (st.modelReady ? '' : '<div class="panel-body">' + banner('warning', 'alert', '还没有配置 AI 模型，暂时不能根据描述生成草稿。你仍然可以手动选一类接口开始填写。', btn('去配置 AI 模型', { go: 'models', variant: 'secondary', size: 'sm' })) + '</div>'), { flush: true, label: '一句话新建' });
}
function quickStart() {
  return '<div class="intentgrid">' + Object.keys(AF.KIND).map(k => '<a class="intent" href="#' + AF.KIND[k].list + '" data-go="' + AF.KIND[k].list + '"><h2>' + ic(AF.KIND[k].icon) + AF.KIND[k].label + '</h2><p>' + AF.KIND[k].what + '</p><span class="go">进入列表' + ic('chevron', 12) + '</span></a>').join('') + '</div>' +
    '<div class="nl-entry"><div class="grow"><div class="t">' + ic('message') + '或者直接问数据：自然语言取数</div><div class="d">用一句话向数据库提问，拿到 SQL 和结果，满意再变成接口。</div></div>' + btn('开始提问', { go: 'nl2data', variant: 'secondary', size: 'sm' }) + '</div>';
}
AF.screens.workbench = app => {
  const st = app.st, items = st.items;
  const head = pageHead('工作台', '', '用一句话描述需求，平台带你走完：描述需求 → 试运行 → 存为版本 → 上线 → 交给调用方。');
  const todo = [['配置 AI 模型', 'models', st.modelReady, '让平台能读懂你的一句话描述'], ['连接数据源', 'instances', false, '接上数据库或缓存，取数和做接口都要用'], ['做第一个接口', 'new', items.length > 0, '描述需求，AI 生成草稿，确认后试运行'], ['上线给调用方', 'official', st.official.length > 0, '存为版本后上线，把调用地址发给调用方或 Agent']];
  if (st.firstRun) {
    const start = panel('开始之前，先完成这 4 件事', todo.map((t, i) => '<div class="todo' + (t[2] ? ' done' : '') + '"><span class="todo-no" aria-hidden="true">' + (t[2] ? ic('check', 12) : i + 1) + '</span><div><div class="rowtitle">' + t[0] + '</div><p class="hint">' + t[3] + '</p></div>' + btn(t[2] ? '查看' : '去完成', { go: t[1], variant: t[2] ? 'ghost' : 'secondary', size: 'sm' }) + '</div>').join(''), { flush: true, label: '首次使用清单', meta: '首次使用 · 有数据后自动收起' });
    return head + '<div class="stack">' + start + askPanel(app) + '<div>' + quickStart() + '</div></div>';
  }
  const pending = items.filter(i => i.stage >= 1 && i.stage < 4).sort((a, b) => b.stage - a.stage);
  const drafts = items.filter(i => i.stage === 0);
  const recent = items.filter(i => i.stage === 4).slice(0, 4);
  const pendingRows = pending.slice(0, 3).map(it => '<div class="listrow"><div class="grow"><div class="title">' + esc(it.name) + phaseTag(phaseOf(it)) + '</div><div class="sub">' + NEXT_SUB[phaseOf(it)] + '</div></div>' + nextBtn(it, { size: 'sm' }) + '</div>').join('');
  const nextMeta = pending.length ? pending.length + ' 项 · 先处理前 ' + Math.min(3, pending.length) + ' 项' : '已清空';
  const nextPanel = panel('接下来要做', pendingRows || '<div class="panel-body hint">暂时没有需要你处理的，可以先新建一个接口，或从草稿继续。</div>', { flush: true, meta: nextMeta });
  const draftTable = drafts.length ? table(['接口', '阶段', '版本', '更新', ''], drafts.map(it => {
    const K = AF.KIND[it.kind];
    return ['<span class="rowtitle">' + esc(it.name) + '</span><span class="sub">' + pathOf(K.prefix + it.path) + '</span>',
      '<span class="stagecell">' + stageRail(it) + phaseTag(0) + '</span>', '<span class="vercell">—</span>', esc(it.updated), '<div class="rowact">' + nextBtn(it) + '</div>'];
  }), { label: '草稿列表' }) : '<div class="panel-body hint">没有草稿。用上面一句话新建，或从四类入口手动开始。</div>';
  const draftsPanel = panel('草稿', draftTable, { flush: drafts.length > 0, meta: drafts.length + ' 个 · 进度：定义 → 试运行 → 存为版本 → 上线 → 交给调用方' });
  const recentRows = recent.map(it => '<div class="listrow"><div class="grow"><div class="title">' + esc(it.name) + '</div><div class="sub">v' + it.version + ' · ' + pathOf('/open' + it.path) + '</div></div>' + nextBtn(it) + '</div>').join('');
  const right = '<div class="stack">' + panel('最近上线 / 已交付', recentRows || '<div class="panel-body hint">还没有交给调用方的接口。完成「上线」后，这里会出现调用信息入口。</div>', { flush: recent.length > 0, meta: '最近 ' + recent.length + ' 条 · 共 ' + st.official.length + ' 个已上线' }) + '</div>';
  return head + '<div class="stack">' + askPanel(app) + '<div>' + quickStart() + '</div>' + nextPanel +
    '<div class="wb-grid"><div>' + draftsPanel + '</div>' + right + '</div></div>';
};

/* ---------- 新建向导 v2 ---------- */
const KIND_GUIDE = {
  mock: '还没有后端时选它',
  client: '第三方已有 HTTP 接口时选它',
  dbapi: '已有只读 SQL 时选它',
  forward: '要拼接服务与处理步骤时选它'
};
function wizPreview(kind, draft, step) {
  const K = AF.KIND[kind], tpl = draft || AF.WIZ[kind];
  const outs = (tpl.outputs || []).slice(0, 4);
  const isDraft = !!draft;
  return panel('将生成', '<div class="pv-card">' +
    '<div class="pv-row">' + method(tpl.method || 'GET') + tag(K.label, 'neutral') + '</div>' +
    '<div class="pv-name">' + esc(tpl.name || '未命名接口') + '</div>' +
    '<div class="pv-path">' + esc((K.prefix || '') + (tpl.path || '/…')) + '</div>' +
    '<p class="hint" style="margin-top:6px">' + esc((tpl.desc || K.what) + '') + '</p>' +
    '<ul class="pv-fields">' + outs.map(o => '<li><span>' + esc(o.name) + '</span><code>' + esc(o.type) + '</code></li>').join('') + '</ul>' +
    '<div class="pv-foot">' + (isDraft ? '草稿预览：每个字段都可以继续改，确认前不会保存。' : '示例预览：生成后可逐项修改，确认前不会保存。') + '</div></div>', { meta: isDraft ? '草稿' : '示例' });
}
AF.screens.new = app => {
  const st = app.st;
  const w = st.wizard || (st.wizard = { kind: 'mock', step: 'need', sentence: '', draft: null, generating: false, sample: {}, trial: null, fresh: false });
  const K = AF.KIND[w.kind];
  const noModel = banner('warning', 'alert', '还没有配置 AI 模型，暂时不能根据描述生成草稿。可以先去配置，也可以手动填写。', btn('去配置 AI 模型', { go: 'models', variant: 'secondary', size: 'sm' }));
  let body = '', foot = '', side = '';
  if (w.generating) {
    side = wizPreview(w.kind, null, 'need');
    body = panel('正在生成草稿', '<div class="skel skel--s"></div><div class="skel skel--l"></div><div class="skel skel--m"></div><div class="skel skel--l"></div><div class="skel skel--m"></div>', { meta: '读取「' + esc(w.sentence) + '」' });
  } else if (w.step === 'need') {
    side = wizPreview(w.kind, null, 'need');
    body = panel('这是哪一类接口？', '<div class="kindgrid" role="group" aria-label="接口类型">' + Object.keys(AF.KIND).map(k => '<button type="button" class="kind" aria-pressed="' + (k === w.kind) + '" data-act="wiz-kind" data-val="' + k + '" data-k="wiz-kind:' + k + '">' + ic(AF.KIND[k].icon, 20) + '<span><h2>' + AF.KIND[k].label + '</h2><p>' + AF.KIND[k].what + '</p><span class="kind-hint">' + KIND_GUIDE[k] + '</span></span></button>').join('') + '</div>' +
      '<p class="kinds-uncertain">拿不准？<b>还没后端 → 模拟数据</b>；<b>有只读 SQL → 数据接口</b>；<b>要拼多个接口 → 组合接口</b>；<b>已有第三方 HTTP → 接入外部接口</b>。选错也没关系，草稿类型可以重新选。</p>', { meta: '决定草稿怎么生成' }) +
      panel('用一句话描述需求', '<div class="formstack">' + (st.modelReady ? '' : noModel) + field('需求描述', ta({ model: 'wizard.sentence', value: w.sentence, rows: 3, ph: '想解决什么、调用方传什么、要拿到什么' }), { req: true }) +
        '<div class="row row--wrap"><span class="hint">试试示例：</span>' + AF.EXAMPLES[w.kind].map((e, i) => '<button type="button" class="chip" data-act="wiz-example" data-val="' + i + '" data-k="wiz-example:' + i + '">' + esc(e.length > 16 ? e.slice(0, 16) + '…' : e) + '</button>').join('') + '</div></div>', { label: '需求描述' });
    foot = '<span class="hint">AI 只生成草稿，确认前不会保存。</span><div class="row">' + btn('手动填写', { act: 'wiz-manual' }) + btn('生成草稿', { variant: 'primary', act: 'wiz-gen', icon: 'spark', disabled: !st.modelReady }) + '</div>';
  } else if (w.step === 'confirm') {
    const d = w.draft, P = 'wizard.draft.';
    side = wizPreview(w.kind, d, 'confirm');
    body = (w.fresh ? banner('success', 'spark', '草稿已生成。请确认：调用方传什么、返回什么。改完再试运行。') : '') +
      panel('接口做什么', '<div class="formgrid">' + field('接口名称', inp({ model: P + 'name', value: d.name }), { req: true }) + field('所属分组', inp({ model: P + 'group', value: d.group })) + field('一句话说明', ta({ model: P + 'desc', value: d.desc, rows: 2 }), { span2: true }) + '</div>', { label: '接口基本信息' }) +
      (d.sql ? panel('取什么数', code(d.sql, { lang: 'sql', bar: 'SQL · 只读' }), { label: '取数 SQL' }) : '') +
      (d.url ? panel('转发到哪个外部接口', '<div class="row">' + method(d.method) + pathOf(d.url) + '</div>', { label: '外部接口' }) : '') +
      (d.steps ? panel('处理步骤', AF.stepsList(d.steps), { label: '处理步骤' }) : '') +
      panel('调用方需要传什么', AF.inputsTable(P, d, 'wiz-del-in'), { meta: d.inputs.length + ' 个', actions: btn('加一个入参', { act: 'wiz-add-in', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true }) +
      panel('返回什么', AF.outputsTable(P, d, 'wiz-del-out'), { meta: d.outputs.length + ' 个字段', actions: btn('加一个返回字段', { act: 'wiz-add-out', icon: 'plus', size: 'sm', variant: 'secondary' }), flush: true });
    foot = btn('返回修改', { act: 'wiz-back', icon: 'arrow-left' }) + '<div class="row">' + btn('重新生成', { act: 'wiz-gen' }) + btn('下一步：试运行', { variant: 'primary', act: 'wiz-next' }) + '</div>';
  } else {
    const d = w.draft;
    side = wizPreview(w.kind, d, 'try');
    body = panel('试运行', '<div class="stack">' + (d.sql ? code(d.sql, { lang: 'sql', bar: '执行的 SQL' }) : '') + '<div>' + method(d.method) + ' ' + pathOf((AF.KIND[w.kind].prefix || '') + d.path) + '</div>' +
      AF.sampleForm(app, d, 'wizard.sample.') + '<div class="row">' + btn('试运行', { act: 'wiz-trial', icon: 'play', variant: 'secondary' }) + '<span class="hint">这就是调用方会拿到的内容。</span></div>' + AF.trialResult(w.trial) + '</div>', { flush: true, label: '试运行' });
    foot = btn('返回修改', { act: 'wiz-back', icon: 'arrow-left' }) + '<div class="row"><span class="hint">' + (w.trial ? '试运行通过。' : '还没有试运行，也可以先存为草稿。') + '</span>' + btn('存为草稿', { variant: 'primary', act: 'wiz-save' }) + '</div>';
  }
  return '<div class="wiz"><div class="wiz-head">' + btn('返回工作台', { go: 'workbench', icon: 'arrow-left', size: 'sm' }) + '<h1>新建接口<span class="need-badge" title="提案：一句话生成草稿需要新增后端 LLM 端点，当前阶段可用示例或手动填写">提案 · 需 AI 端点</span></h1><p class="desc">三步生成一个可试运行的草稿：描述需求、确认字段、试运行。</p></div>' +
    stepsBar(['描述需求', '确认字段', '试运行'], w.step === 'need' ? 0 : w.step === 'confirm' ? 1 : 2, '新建步骤') +
    '<div class="wizgrid"><div class="stack">' + body + '<div class="wiz-foot">' + foot + '</div></div><aside class="wiz-side stack">' + side + '</aside></div></div>';
};
/* stepsBar 在 screens-a 内部，这里补一份同文案实现 */
function stepsBar(names, cur, label) {
  return '<ol class="life" aria-label="' + label + '">' + names.map((n, i) => '<li class="life-step' + (i < cur ? ' done' : '') + '"' + (i === cur ? ' aria-current="step"' : '') + '><span class="life-dot" aria-hidden="true">' + (i < cur ? ic('check', 12) : i + 1) + '</span>' + n + '</li>').join('') + '</ol>';
}
})();
