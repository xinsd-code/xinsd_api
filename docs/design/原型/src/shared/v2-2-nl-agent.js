/* ==========================================================================
   v2-2：自然语言取数、Agent 接入
   ========================================================================== */
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, tabs, panel, empty, banner, pageHead, code, clone, band, check } = H;

/* ---------- 自然语言取数 v2 ---------- */
const NL_QS = [
  { i: 0, q: '最近 7 天每天的成交额是多少？', d: '按天统计已支付订单金额' },
  { i: 1, q: '昨天下单但还没付款的订单有多少？', d: '统计待付款订单数' },
  { i: 2, q: '每个用户的会员状态和昵称', d: '输出用户、昵称、是否会员' }
];
const REFINES = ['只看已支付订单', '按渠道拆开看', '只保留最近 7 天', '加一个环比'];
function nlAnswer(r) {
  const rows = r.rows || [], cols = r.cols || [];
  if (cols.indexOf('gmv') >= 0) {
    const vals = rows.map(x => parseFloat(x[1])).filter(n => !isNaN(n));
    const sum = vals.reduce((a, b) => a + b, 0), last = vals[vals.length - 1], prev = vals[vals.length - 2];
    const delta = prev ? Math.round((last - prev) / prev * 100) : 0;
    return '最近 ' + rows.length + ' 天成交额合计 <b>¥' + sum.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '</b>，最后一天 ¥' + last.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '（较前一天 ' + (delta >= 0 ? '+' : '') + delta + '%）。';
  }
  if (cols.indexOf('pending') >= 0) return '昨天有 <b>' + esc((rows[0] || ['0'])[0]) + ' 单</b>已下单但还没付款。';
  if (cols.indexOf('nickname') >= 0) {
    const vip = rows.filter(x => String(x[2]) === '1').length;
    return '共 <b>' + rows.length + ' 位</b>用户，其中 <b>' + vip + ' 位</b>是会员。';
  }
  return '返回 <b>' + rows.length + ' 行</b>，字段：' + cols.map(c => '<code>' + esc(c) + '</code>').join('、') + '。';
}
AF.actions['nl-reask'] = (app, text) => { app.st.nl.question = text; AF.actions['nl-send'](app); };
AF.screens.nl2data = app => {
  const st = app.st, nl = st.nl, r = nl.result;
  const tab = nl.tab || 'result';
  const head = pageHead('自然语言取数', '', '用一句话向数据库提问，拿到 SQL 和结果，满意就变成接口给调用方。');
  const thread = '<div class="nl-thread" role="log" aria-label="取数记录">' + (nl.turns.length ? nl.turns.map(t =>
    '<div class="msg msg--user"><span class="msg-avatar" aria-hidden="true">我</span><div class="msg-body">' + esc(t.q) + '</div></div>' +
    (t.qa == null ? '' : t.qa < 0
      ? '<div class="msg"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>这个示例回答不了：原型只内置了 3 个示例问题。点下面「能问什么」里的示例试试。</p></div></div>'
      : '<div class="msg"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>已生成只读 SQL 与结果。</p>' + (t.qa === 0 || t.qa === 1 || t.qa === 2 ? btn('查看这次结果', { act: 'nl-show', val: t.qa, size: 'xs' }) : '') + '</div></div>')).join('')
    + (nl.busy ? '<div class="msg" role="status"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>正在查阅表结构与语义配置，生成 SQL…</p></div></div>' : '')
    : '<div class="empty"><div class="empty-ic">' + ic('message', 20) + '</div><h2>想查什么？</h2><p>用一句话描述，平台结合表结构和语义配置生成 SQL。</p></div>') + '</div>';
  const composer = '<div class="composer"><div class="composer-row">' + ta({ model: 'nl.question', value: nl.question, rows: 2, ph: '例如：最近 7 天每天的成交额是多少？', attr: 'aria-label="取数问题"' }) + btn('提问', { act: 'nl-send', variant: 'primary', icon: 'send', disabled: nl.busy }) + '</div>' +
    '<div class="row row--wrap"><span class="hint">示例：</span>' + NL_QS.map(x => '<button type="button" class="chip" data-act="nl-ask" data-val="' + x.i + '" data-k="nl-ask:' + x.i + '">' + esc(x.q) + '</button>').join('') + '</div></div>';
  const hist = nl.history && nl.history.length ? '<div class="nl-hist"><h3>最近问过</h3>' + nl.history.map(q => '<button type="button" data-act="nl-reask" data-val="' + esc(q) + '" data-k="nl-hist:' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' : '';
  const left = panel('', '<div class="toolbar"><span class="hint">数据源</span>' + sel([['订单库（只读）', '订单库（只读）'], ['报表库（只读）', '报表库（只读）']], { model: 'nl.ds', value: nl.ds, attr: 'aria-label="数据源"' }) + '<span class="spacer"></span>' + btn('新对话', { act: 'nl-newchat', size: 'sm', disabled: !nl.turns.length && !nl.result }) + '</div>' + thread + composer + hist, { flush: true, label: '取数对话' });
  let right;
  if (nl.busy) {
    right = panel('', '<div class="nl-examples"><h2>正在生成 SQL…</h2><p class="hint">正在读取表结构、字段语义与名词规则，马上好。</p><div class="skel skel--l"></div><div class="skel skel--m"></div></div>', { flush: true });
  } else if (!r) {
    right = panel('', '<div class="nl-examples"><h2>这个数据源能回答什么？</h2><p class="hint">不用记表名和字段名，直接点一个示例或自己问。以下问题都已配置好语义与口径：</p>' +
      '<div class="nl-asklist">' + NL_QS.map(x => '<button type="button" data-act="nl-ask" data-val="' + x.i + '" data-k="nl-empty:' + x.i + '">' + ic('message', 14) + '<span>' + esc(x.q) + '<small class="hint" style="display:block">' + esc(x.d) + '</small></span></button>').join('') + '</div>' +
      '<div class="nl-coverage">' + tag('指标：成交额 GMV = SUM(amount)', 'neutral') + tag('指标：订单量 = COUNT(*)', 'neutral') + tag('语义表：orders / users / login_logs', 'neutral') + tag('过滤：status = PAID', 'neutral') + '</div>' +
      '<p class="hint" style="margin-top:12px">当前数据源：' + esc(nl.ds || '订单库（只读）') + ' · 只读 · 语义配置已就绪</p></div>', { flush: true, label: '可以问什么' });
  } else {
    let body;
    if (tab === 'result') {
      body = '<div class="nl-answer"><b>结论</b>　' + nlAnswer(r) + '<span class="hint">基于示例数据 · ' + esc(r.ds) + ' · ' + r.rows.length + ' 行 · ' + r.ms + ' ms</span></div>' +
        '<div class="nl-result-body">' + table(r.cols, r.rows.map(row => row.map(c => '<span class="mono">' + esc(c) + '</span>')), { label: '查询结果' }) + '</div>' +
        '<div class="nl-refine"><span class="hint">继续调整</span>' + REFINES.map(x => '<button type="button" class="chip" data-act="nl-refine" data-val="' + esc(x) + '" data-k="nl-refine:' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
    } else if (tab === 'sql') {
      body = panel('生成的 SQL', code(r.sql, { lang: 'sql', bar: 'SELECT · 只读' }) + '<div class="panel-body"><div class="row row--wrap">' + tag('只读校验通过', 'success') + tag('无写操作', 'success') + tag('敏感字段已阻断', 'success') + '<span class="hint">' + esc(r.ds) + ' · ' + esc(r.q) + '</span></div></div>', { flush: true, label: '生成的 SQL' });
    } else if (tab === 'ask') {
      body = panel('追问与调整', '<div class="panel-body"><p class="hint">平台会保留当前问句和 SQL 作为上下文，继续追问就会在原查询上调整，而不是从零重写。</p><div class="nl-asklist">' + NL_QS.map(x => '<button type="button" data-act="nl-ask" data-val="' + x.i + '" data-k="nl-tab-ask:' + x.i + '">' + ic('message', 14) + '<span>' + esc(x.q) + '</span></button>').join('') + '</div><div class="nl-refine" style="padding:12px 0 0;border-top:0">' + REFINES.map(x => '<button type="button" class="chip" data-act="nl-refine" data-val="' + esc(x) + '" data-k="nl-tab-refine:' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div></div>', { flush: true, label: '追问与调整' });
    } else {
      body = panel('已存模板', '<div class="panel-body"><p class="hint">这次取数的 SQL 和口径可以存成查询模板或指标服务，之后在报表和 Agent 里直接复用。</p><div class="listrow"><div class="grow"><div class="title">最近 7 天每天的成交额</div><div class="sub">指标服务 · 订单库（只读）· 已验证 · 已发布</div></div>' + btn('打开', { go: 'library', variant: 'secondary', size: 'xs' }) + '</div><div class="listrow"><div class="grow"><div class="title">还没付款的订单有哪些</div><div class="sub">查询模板 · 订单库（只读）· 已验证 · 已发布</div></div>' + btn('打开', { go: 'library', variant: 'secondary', size: 'xs' }) + '</div></div>', { flush: true, label: '已存模板' });
    }
    right = '<div class="nl-right-head">' + tabs([['result', '取数结果'], ['sql', 'SQL'], ['ask', '追问'], ['saved', '已存模板']], tab, 'nl-tab', { label: '取数结果视图' }) + '<span class="spacer" style="flex:1"></span>' + btn('存为模板', { act: 'nl-save-tpl', icon: 'bookmark', size: 'sm' }) + btn('重新执行', { act: 'nl-rerun', icon: 'refresh', size: 'sm' }) + '</div>' +
      body + '<div class="nl-foot"><span class="hint">' + esc(r.q) + '</span><span class="spacer"></span>' + btn('存为查询模板', { act: 'nl-save-tpl', icon: 'bookmark', variant: 'secondary' }) + btn('把这次取数变成接口', { act: 'nl-to-api', variant: 'primary', icon: 'plus' }) + '</div>';
    right = panel('', right, { flush: true, label: '取数结果' });
  }
  return head + '<div class="nl nl--v2">' + left + '<div>' + right + '</div></div>';
};

/* ---------- Agent 接入 v2 ---------- */
const RES = [['datasources', '数据库源', '看表结构、试跑只读查询'], ['mocks', '模拟数据', '读取并试运行模拟接口'], ['clients', '接入外部接口', '读取并试调用已登记的第三方接口'], ['db-apis', '数据接口', '试运行只读 SQL 接口'], ['forwards', '组合接口', '试运行组合接口']];
const ACTS = [['trial', '试运行', '调用接口、查看返回，不产生副作用'], ['write', '写配置', '创建或修改接口、数据源等配置'], ['publish', '发布及创建可调用路由', '冻结版本并生成 /open 调用路由']];
const BASE = 'https://api-forge.example.com';
const AGENT_PROMPT = '请使用已安装的 xinsd-api 平台 Skill 操作平台：\n1. 平台地址取环境变量 XINSD_API_URL，令牌取 XINSD_API_TOKEN；\n2. 先列出我有权限的资源，确认要处理的接口；\n3. 改动前先用 trial 试运行，结果确认后再保存或发布。';
const agentSnippet = a => a.client === 'env' ? 'XINSD_API_URL=' + BASE + '\nXINSD_API_TOKEN=' + (a.token || '<本次签发的令牌>') : 'export XINSD_API_URL="' + BASE + '"\nexport XINSD_API_TOKEN="' + (a.token || '<本次签发的令牌>') + '"';

Object.assign(AF.actions, {
  'agent-dl': app => {
    const a = app.st.agent;
    a.done1 = true;
    H.renderApp(app);
    H.toast(app, a.skill === 'platform' ? '已开始下载平台操作 Skill' : '已开始下载项目应用 Skill');
  },
  'agent-step': (app, v) => { if (Number(v) === 1) app.st.agent.done1 = true; H.renderApp(app); },
  'agent-hide': app => { app.st.agent.token = null; H.renderApp(app); H.toast(app, '已隐藏令牌明文；列表里的令牌仍可使用', 'info'); },
  'agent-reopen': app => { app.st.agent.token = null; app.st.agent.issued = false; app.st.agent.verified = null; app.st.agent.done1 = true; H.renderApp(app); },
  'agent-verify': app => {
    const a = app.st.agent;
    if (!a.token) return;
    a.verified = 'busy';
    H.renderApp(app);
    app.later(() => { a.verified = true; H.renderApp(app); H.toast(app, '连通成功：令牌有效'); }, 700);
  },
  'agent-log-filter': (app, v) => { app.st.agent.logFilter = v || ''; H.renderApp(app); }
});
const origIssue = AF.actions['agent-issue'];
AF.actions['agent-issue'] = app => {
  origIssue(app);
  const a = app.st.agent;
  if (a.token) { a.issued = true; a.done1 = true; a.verified = null; H.renderApp(app); }
};

function stepHead(no, title, state) {
  const label = state === 'done' ? tag('已完成', 'success') : state === 'cur' ? tag('进行中', 'info') : tag('待开始', 'neutral');
  return '<div class="agent-step-head">' + (state === 'done' ? '<span class="step-no" aria-hidden="true" style="background:var(--success-subtle);color:var(--success-text)">' + ic('check', 12) + '</span>' : '<span class="step-no" aria-hidden="true">' + no + '</span>') + '<h2>' + title + '</h2><span class="spacer"></span>' + label + '</div>';
}
AF.screens.agent = app => {
  const st = app.st, a = st.agent;
  const head = pageHead('Agent 接入', '', '让 Agent 替你配置数据源、接口和编排，或者用项目密钥调用已上线的接口。');
  const mode = seg([['platform', '平台操作 Skill'], ['project', '项目应用 Skill']], a.skill, 'agent-skill', { label: 'Skill 类型' });
  let main;
  if (a.skill === 'platform') {
    const s1 = !!a.done1;
    const s2 = !!a.issued;
    const s3 = a.verified === true;
    const st1 = s1 ? 'done' : 'cur';
    const st2 = s2 ? 'done' : (s1 ? 'cur' : 'locked');
    const st3 = s3 ? 'done' : (s2 ? 'cur' : 'locked');
    const stepLock = ' agent-step' + (state => state === 'locked' ? ' is-locked' : '')(st2);
    /* 步骤 1 */
    const step1 = '<section class="agent-step' + (s1 ? '' : ' is-active') + '"' + (st1 === 'cur' ? ' aria-current="step"' : '') + '>' + stepHead(1, '下载平台操作 Skill', st1) +
      '<p class="lead">用于配置数据源、接口和编排。解压到 Agent 的 skills 目录，并在环境变量里配置平台地址和管理令牌。</p>' +
      '<div class="formgrid">' + field('平台地址', inp({ value: BASE, readonly: true, attr: 'aria-label="平台地址"' })) + '<div class="field"><span class="field-label">Skill 包</span><div class="row">' + btn('复制地址', { act: 'copy', val: BASE, variant: 'secondary' }) + btn(s1 ? '重新下载 Skill' : '下载平台操作 Skill', { act: 'agent-dl', val: 'platform', icon: 'download', variant: s1 ? 'secondary' : 'primary' }) + '</div></div></div></section>';
    /* 步骤 2 */
    let step2Body;
    if (s2) {
      step2Body = '<div class="row row--wrap">' + tag('已签发', 'success') + '<span>令牌「' + esc(a.name || '未命名') + '」</span><span class="hint">资源：' + Object.keys(a.res).filter(k => a.res[k]).map(k => (RES.find(x => x[0] === k) || ['', k])[1]).join('、') + ' · 操作：' + Object.keys(a.act).filter(k => a.act[k]).map(k => (ACTS.find(x => x[0] === k) || ['', k])[1]).join('、') + '</span><span class="spacer" style="flex:1"></span>' + btn('再签发一个', { act: 'agent-reopen', variant: 'secondary', size: 'sm' }) + '</div>';
    } else {
      step2Body = '<p class="lead">给 Agent 一把范围可控的钥匙：勾选它能碰哪些资源、能做哪些操作。名字写清楚用途，方便以后在审计里找到它。</p>' +
        '<div class="agent-form">' + field('令牌名称', inp({ model: 'agent.name', value: a.name, ph: '例如，订单联调助手', attr: 'maxlength="120"' }), { req: true }) + '<div class="field"><span class="field-label">有效期</span><div class="hint" style="padding-top:6px">永久有效，可随时在下方撤销</div></div></div>' +
        '<div class="agent-subhead">资源范围（Agent 能读/调用的东西）</div><div class="agent-scopegrid">' + RES.map(x => check('<span>' + x[1] + '<small>' + x[2] + '</small></span>', 'agent.res.' + x[0], a.res[x[0]])).join('') + '</div>' +
        '<div class="agent-subhead">允许操作（Agent 能做的事）</div><div class="agent-scopegrid">' + ACTS.map(x => check('<span>' + x[1] + '<small>' + x[2] + '</small></span>', 'agent.act.' + x[0], a.act[x[0]])).join('') + '</div>' +
        (a.err ? '<p class="field-error" role="alert" style="margin-top:8px">' + esc(a.err) + '</p>' : '') +
        '<div class="row" style="margin-top:10px">' + btn('创建令牌', { act: 'agent-issue', variant: s1 ? 'primary' : 'secondary', icon: 'key', disabled: !s1 }) + '<span class="hint">' + (s1 ? '令牌明文只在创建后显示一次，保存好再离开。' : '先完成第 1 步：下载 Skill。') + '</span></div>';
    }
    const step2 = '<section class="agent-step' + (s1 && !s2 ? ' is-active' : '') + '"' + (st2 === 'cur' ? ' aria-current="step"' : '') + '>' + stepHead(2, '签发管理令牌', st2) + step2Body + '</section>';
    /* 步骤 3 */
    let step3Body;
    if (st3 === 'locked') {
      step3Body = '<p class="hint">先完成第 2 步：签发令牌后，这里会给出配置块并可以验证连通。</p>';
    } else {
      const plate = a.token
        ? '<div class="keyplate"><span class="hint">仅本次显示</span><code class="keyval">' + esc(a.token) + '</code>' + btn('复制令牌', { act: 'copy', val: a.token, variant: 'secondary', size: 'sm' }) + btn('我已保存', { act: 'agent-hide', variant: 'secondary', size: 'sm' }) + '</div>'
        : '<p class="hint">令牌明文已隐藏（列表里的令牌仍可使用）。如需再次验证连通，点「再签发一个」。</p>';
      const verifyState = a.verified === 'busy' ? '<p role="status" class="hint" style="margin-top:8px">正在用这组配置请求平台…</p>' :
        a.verified === true ? '<div class="agent-verify-ok">' + banner('success', 'check-circle', '<b>已连通</b>　GET /api/agent/v1/mocks 返回 200，读到 2 个模拟数据（在授权范围内），18 ms。Agent 现在可以按授权范围操作平台。') + '</div>' : '';
      step3Body = '<p class="lead">把平台地址和令牌写进 Agent 的环境变量，再验证一次连通。验证用的是真实请求，只读取授权范围内的资源。</p>' + plate +
        '<div class="row" style="margin-top:8px">' + '<span class="hint">配置格式</span>' + seg([['shell', 'shell export'], ['env', '.env']], a.client, 'agent-client', { label: '配置格式' }) + '</div>' +
        code(agentSnippet(a), { lang: 'text', bar: '环境变量', copy: agentSnippet(a) }) +
        '<div class="row" style="margin-top:10px">' + btn('验证连通', { act: 'agent-verify', icon: 'zap', variant: (!a.token ? 'secondary' : s3 || !s1 ? 'secondary' : 'primary'), disabled: !a.token || a.verified === 'busy' }) + btn('复制给 Agent 的指令', { act: 'copy', val: AGENT_PROMPT, icon: 'copy', variant: 'secondary' }) + '<span class="hint">' + BASE + '/api/agent/v1</span></div>' + verifyState;
    }
    const step3 = '<section class="agent-step' + (s2 && !s3 ? ' is-active' : '') + '"' + (st3 === 'cur' ? ' aria-current="step"' : '') + '>' + stepHead(3, '写入配置并验证', st3) + step3Body + '</section>';

    /* 已签发令牌 */
    const tokenTable = panel('已签发令牌', st.tokens.length ? table(['名称', '资源', '操作', '最近使用', '有效期', ''], st.tokens.map(t => {
      const used = (st.agentLog.find(x => x.token === t.name) || {}).time || '—';
      return ['<span class="rowtitle">' + esc(t.name) + '</span>',
        t.resources.map(k => esc((RES.find(x => x[0] === k) || ['', k])[1])).join('、') || '只读',
        t.actions.length ? t.actions.map(k => esc((ACTS.find(x => x[0] === k) || ['', k])[1])).join('、') : '只读',
        '<span class="mono">' + esc(used) + '</span>',
        t.expiresAt === 0 ? '永久有效' : t.expiresAt + ' 到期',
        '<div class="rowact">' + btn('撤销', { act: 'agent-revoke', val: t.id, size: 'xs' }) + '</div>'];
    }), { label: '已签发令牌' }) : '<div class="panel-body hint">暂无令牌。按上面步骤签发第一个。</div>', { flush: true, label: '已签发令牌', meta: st.tokens.length + ' 个' });

    /* 操作记录 */
    const filter = a.logFilter || '';
    const logs = st.agentLog.filter(x => !filter || x.token === filter);
    const logFilter = '<div class="row row--wrap" style="padding:8px 12px;border-bottom:1px solid var(--border-hairline)"><span class="hint">按令牌筛选</span>' + seg([['', '全部']].concat(st.tokens.map(t => [t.name, t.name])), filter, 'agent-log-filter', { label: '按令牌筛选操作记录' }) + '<span class="spacer" style="flex:1"></span>' + btn('查看全部审计', { go: 'audit', size: 'sm' }) + '</div>';
    const logsPanel = panel('Agent 操作记录', logFilter + table(['时间', '令牌', '操作', '结果'], logs.map(x => [esc(x.time), esc(x.token), esc(x.op), x.result === '成功' ? tag('成功', 'success') : tag('拒绝', 'danger')]), { label: 'Agent 操作记录' }) + '<div class="panel-body"><span class="hint">数据来自审计日志（agent_token_id 归属到令牌），管理员可在「审计日志」查看全量记录。</span></div>', { flush: true, label: 'Agent 操作记录', meta: logs.length + ' 条' });

    main = '<div class="stack">' + panel('', '<div class="row row--wrap"><div>' + mode + '</div><span class="hint">' + (s1 ? 'Skill 已下载；继续签发令牌。' : '先下载 Skill，再签发令牌。') + '</span></div>', { flush: true, label: 'Skill 类型' }) +
      '<div class="agent-steps-panel">' + panel('', step1 + step2 + step3, { flush: true, label: 'Agent 接入步骤' }) + '</div>' + tokenTable + logsPanel + '</div>';
  } else {
    const p = st.projects.find(x => x.id === a.projectId);
    main = '<div class="stack">' + panel('', '<div class="row row--wrap">' + mode + '</div>', { flush: true, label: 'Skill 类型' }) +
      panel('下载项目应用 Skill', '<div class="formstack"><p class="hint">选择项目，下载包含该项目接口清单的 Skill。把「调用方与密钥」里的项目密钥注入 XINSD_PROJECT_KEY，调用时使用 api-forge-key 请求头。</p><div class="formgrid">' +
        field('项目应用', sel([['', '选择已启用的项目']].concat(st.projects.map(x => [x.id, x.name + ' · ' + x.apis + ' 个接口' + (x.enabled ? '' : ' · 已停用')])), { model: 'agent.projectId', value: a.projectId, attr: 'data-rerender' }), { req: true, hint: '停用的项目不能下载。' }) +
        field('平台地址', inp({ value: BASE, readonly: true, attr: 'aria-label="平台地址"' })) + '</div>' +
        code('XINSD_API_URL=' + BASE + '\nXINSD_PROJECT_KEY=<项目密钥，在「调用方与密钥」重置或首次创建时获取>', { lang: 'text', bar: '环境变量' }) +
        '<div class="row">' + btn('下载项目应用 Skill', { act: 'agent-dl', val: 'project', icon: 'download', variant: 'primary', disabled: !p || !p.enabled }) + btn('管理项目与密钥', { go: 'apps', variant: 'secondary' }) + '</div></div>', { label: '项目应用 Skill' }) + '</div>';
  }
  return head + main;
};

})();
