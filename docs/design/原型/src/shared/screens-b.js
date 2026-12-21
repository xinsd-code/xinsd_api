
(function () {
'use strict';
const AF = window.AF, H = AF.h;
const { esc, ic, btn, iconBtn, tag, method, pathOf, table, field, inp, sel, ta, sw, seg, tabs, panel, empty, banner, pageHead, code, clone } = H;

/* ---------- 共用 ---------- */
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const STATUS = ['200', '201', '400', '401', '403', '404', '409', '422', '500'];
const WHERES = [['参数', '参数'], ['请求头', '请求头'], ['请求体', '请求体']];
const cur = app => H.findItem(app, app.st.param);
const P0 = app => 'items.' + app.st.items.indexOf(cur(app)) + '.';
/* 组合接口步骤里写的「接口名（模块 · vN）」 */
const refOf = uses => { const m = /^(.+?)（(.+?) · v(\d+)）$/.exec(uses || ''); return m ? { name: m[1], mod: m[2], v: Number(m[3]) } : null; };
const optOf = x => x.name + '（' + AF.KIND[x.kind].label + ' · v' + x.version + '）';
const reqLine = (it, P, prefix, key, ph) => '<div class="reqline reqline--bare">' + sel(METHODS, { model: P + 'method', value: it.method, attr: 'aria-label="请求方法"' }) + (prefix ? '<span class="prefix">' + prefix + '</span>' : '') + inp({ model: P + key, value: it[key], ph: ph, attr: 'aria-label="' + (key === 'url' ? 'URL' : '接口路径') + '"' }) + '</div>';
function baseInfo(it, P, o) {
  return panel('基本信息', '<div class="formstack"><div class="formgrid">' + field('接口名称', inp({ model: P + 'name', value: it.name }), { req: true }) + field('所属分组', inp({ model: P + 'group', value: it.group, ph: '例如：用户模块' })) +
    (o.path === false ? '' : field(o.pathLabel || '请求方法与路径', reqLine(it, P, o.prefix, o.key, o.ph), { span2: true, req: true })) +
    field('功能描述', ta({ model: P + 'desc', value: it.desc, rows: 2, ph: o.descPh }), { span2: true, opt: true }) + '</div>' + (o.more || '') + '</div>', { label: '基本信息' });
}
/* 键值行（请求头、查询参数、响应头、匹配条件共用） */
function kvList(app, listPath, o) {
  const list = H.getPath(app.st, listPath) || [];
  return (list.length ? table(['名称', '值', ''], list.map((x, j) => [
    inp({ model: listPath + '.' + j + '.name', value: x.name, attr: 'aria-label="名称"' }),
    inp({ model: listPath + '.' + j + '.value', value: x.value, ph: o.valPh, attr: 'aria-label="值"' }),
    '<div class="rowact">' + iconBtn('x', 'kv-del', '删除这一行', listPath + '.' + j) + '</div>']), { label: o.label })
    : '<p class="hint">' + o.empty + '</p>') +
    '<div class="row">' + btn(o.add, { act: 'kv-add', val: listPath, icon: 'plus', size: 'sm', variant: 'secondary' }) + '</div>';
}

/* ---------- 专家模式 · 配置设计 ---------- */
function mockDesign(app, it, P) {
  if (!it.match) it.match = { header: [], param: [], body: [] };
  if (!it.respHeaders) it.respHeaders = [];
  return baseInfo(it, P, { prefix: '/mock', key: 'path', ph: '/orders/{id}', descPh: '可选的接口用途说明...', more: '<div class="formgrid">' + field('响应延迟 (ms)', inp({ model: P + 'delay', value: it.delay || '0' })) +
    field('启用接口', '<div class="row">' + sw(P + 'enabled', it.enabled !== false, '启用接口') + '<span class="hint">禁用后，该 Mock 路径将返回 404。</span></div>') + '</div>' }) +
    panel('请求参数', '<div class="sect"><h3>请求头匹配</h3>' + kvList(app, P + 'match.header', { add: '添加请求头匹配', empty: '不限制请求头。', label: '请求头匹配' }) + '</div>' +
      '<div class="sect"><h3>参数匹配</h3>' + kvList(app, P + 'match.param', { add: '添加参数匹配', empty: '不限制 Query 或 Body 参数。', label: '参数匹配' }) + '</div>' +
      '<div class="sect"><h3>JSON 请求体匹配</h3>' + kvList(app, P + 'match.body', { add: '添加请求体匹配', empty: '不限制请求体。', label: '请求体匹配' }) + '</div>', { flush: true, label: '请求参数' }) +
    panel('响应配置', '<div class="formstack">' + field('状态码', sel(STATUS, { model: P + 'status', value: it.status || '200' })) + '<div><h3>自定义响应头</h3>' + kvList(app, P + 'respHeaders', { add: '添加响应头', empty: '没有自定义响应头。', label: '自定义响应头' }) + '</div>' +
      field('响应体内容', '<div class="codeedit">' + ta({ model: P + 'respBody', value: it.respBody || JSON.stringify(H.sampleOf(it.outputs), null, 2), rows: 8, attr: 'aria-label="响应体内容"' }) + '</div>', { hint: '支持变量注入。留空时按「返回什么」的字段表生成示例响应。' }) + '</div>', { label: '响应配置' });
}
function clientDesign(app, it, P) {
  const vars = Array.from(new Set(([it.url || '', it.body || ''].concat((it.headers || []).map(h => h.value), (it.query || []).map(h => h.value)).join(' ').match(/#[A-Za-z0-9_]+/g) || []).map(x => x.slice(1))));
  const needBody = it.method === 'POST' || it.method === 'PUT' || it.method === 'PATCH';
  return baseInfo(it, P, { prefix: '', key: 'url', ph: 'https://api.example.com/v1/resource', pathLabel: 'URL', descPh: '可选的接口用途说明...' }) +
    panel('请求头', '<div class="sect"><p class="hint">随请求一起发送的 HTTP Header。</p>' + kvList(app, P + 'headers', { add: '添加请求头', empty: '没有额外的请求头。', label: '请求头' }) + '</div>', { flush: true, label: '请求头' }) +
    panel('查询参数', '<div class="sect"><p class="hint">拼接到 URL 上的 Query 参数，运行调试时可作为入参覆盖。</p>' + kvList(app, P + 'query', { add: '添加查询参数', empty: '没有拼接的 Query 参数。', label: '查询参数' }) + '</div>', { flush: true, label: '查询参数' }) +
    panel('请求体', '<div class="sect"><p class="hint">' + (needBody ? 'POST / PUT 等请求携带的 JSON Body，支持环境变量占位符。' : '当前请求方法通常不需要 JSON Body。') + '</p><div class="codeedit">' + ta({ model: P + 'body', value: it.body || '', rows: 6, ph: '{\n  "phone": "{{phone}}"\n}', attr: 'aria-label="请求体"' }) + '</div></div>', { flush: true, label: '请求体' }) +
    panel('请求入参', '<div class="sect"><p class="hint">预先定义结构，或直接在原始 JSON 中输入。</p>' + AF.inputsTable(P, it, 'del-in') + '<div class="row">' + btn('添加参数', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }) + '</div></div>', { flush: true, label: '请求入参' }) +
    panel('环境变量', vars.length ? table(['变量', '取值'], vars.map(v => ['<code class="inline">#' + esc(v) + '</code>', '<span class="hint">读取平台环境变量，不返回给调用方</span>']), { label: '引用的环境变量' }) : '<p class="hint">URL、请求头、请求体里写 #变量名 即可引用平台环境变量。</p>', { label: '环境变量' });
}
const sqlVars = sql => Array.from(new Set(((sql || '').match(/\{\{\w+\}\}/g) || []).map(v => v.slice(2, -2))));
function dbapiDesign(app, it, P) {
  return baseInfo(it, P, { prefix: '/db', key: 'path', ph: '/dau', descPh: '补充这个 DB API 的用途、返回数据范围或口径。' }) +
    panel('绑定数据库', '<div class="formgrid">' + field('绑定实例', sel(['订单库（只读）', '报表库（只读）', '会话缓存（Redis）'], { model: P + 'instance', value: it.instance }), { req: true, hint: '实例在「数据库实例」页统一维护，先验证连接再使用。' }) + '</div>', { label: '绑定数据库' }) +
    panel('命令配置概览', '<div class="stack">' + code(it.sql || '', { lang: 'sql', bar: '完整渲染 SQL' }) + '<div class="row">' + btn('前往命令编辑页', { go: 'dbapi-sql', param: it.id, icon: 'code', variant: 'secondary', size: 'sm' }) + '<span class="hint">命令编写、AI 改写和运行预览都在命令编辑页。</span></div></div>', { label: '命令配置概览' }) +
    panel('自定义入参', '<div class="sect"><p class="hint">先定义 API 入参，稍后可以把它们映射到 SQL 变量或运行调试参数。</p>' + AF.inputsTable(P, it, 'del-in') + '<div class="row">' + btn('添加参数', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }) + '</div></div>', { flush: true, label: '自定义入参' }) +
    panel('命令参数绑定', '<div class="sect"><h3>命令参数绑定</h3><p class="hint">确认运行时这个变量该从哪个 API 入参读取，或直接写死为固定静态值。</p>' + varBindings(app, it, P) + '</div>', { flush: true, label: '命令参数绑定' });
}
function varBindings(app, it, P) {
  const vars = sqlVars(it.sql);
  if (!vars.length) return '<p class="hint">暂未识别到 SQL 变量</p>';
  return table(['变量', '来源', '固定静态值'], vars.map(v => {
    const b = (it.bind || {})[v] || {};
    return ['<code class="inline">{{' + esc(v) + '}}</code>',
      sel([['', '-- 自动按同名变量读取 --']].concat(it.inputs.map(x => [x.name, '入参 ' + x.name])).concat([['__static__', '固定静态值']]), { model: P + 'bind.' + v + '.from', value: b.from || '', attr: 'data-rerender aria-label="{{' + esc(v) + '}} 的来源"' }),
      b.from === '__static__' ? inp({ model: P + 'bind.' + v + '.value', value: b.value, ph: '输入固定静态值', attr: 'aria-label="固定静态值"' }) : '<span class="hint">—</span>'];
  }), { label: '命令参数绑定' });
}
function forwardDesign(app, it, P) {
  if (!Array.isArray(it.steps)) it.steps = [];
  const first = it.steps[0] || {}, bound = first.type === 'service', r = bound ? refOf(first.uses) : null;
  const target = r ? app.st.items.find(x => x.name === r.name && x.kind !== 'forward') : null;
  const opts = [['', '请选择目标接口']].concat(app.st.items.filter(x => x.kind !== 'forward' && !x.stream).map(x => [optOf(x), optOf(x)]));
  const bind = bound ? '<div class="formgrid">' + field('目标接口', sel(opts, { model: P + 'steps.0.uses', value: opts.some(o => o[0] === first.uses) ? first.uses : '', attr: 'data-rerender aria-label="目标接口"' }), { req: true, span2: true, hint: '流式接口暂不支持接入编排，下拉里已直接过滤。' }) +
    field('接口版本', sel([['fixed', '固定 v' + (r ? r.v : 1)], ['latest', '最新']], { model: P + 'steps.0.ver', value: first.ver || 'fixed' }), { hint: '引用处按所选版本快照执行。' }) + '</div>' +
    (target ? '<h3>参数映射绑定</h3><p class="hint">把目标接口参数接到入参或固定值</p>' + table(['目标接口参数', '接到'], target.inputs.map(x => {
      const v = (first.map || {})[x.name] || (it.inputs.some(y => y.name === x.name) ? x.name : '');
      return [esc(x.name) + ' ' + tag(x.required ? '必填' : '选填', 'neutral'), '<div class="row">' + sel([['', '未绑定']].concat(it.inputs.map(y => [y.name, '入参 ' + y.name])).concat([['__static__', '固定值']]), { model: P + 'steps.0.map.' + x.name, value: v, attr: 'data-rerender' }) +
        (v === '__static__' ? inp({ model: P + 'steps.0.static.' + x.name, value: (first.static || {})[x.name] || '', ph: '固定值', attr: 'aria-label="固定值"' }) : '') + '</div>'];
    }), { label: '参数映射绑定' }) : '') : '<p class="hint">还没有绑定目标接口。</p>' + btn('绑定目标接口', { act: 'fwd-bind', icon: 'plus', variant: 'secondary', size: 'sm' });
  return baseInfo(it, P, { path: false, descPh: '可选，补充这个接口的用途' }) +
    panel('输入参数', '<div class="sect">' + (it.inputs.length ? '' : '<p class="hint">未定义输入参数。定义后可在下方绑定到目标接口，或在编排中用 <code class="inline">$param.键名</code> 引用。</p>') + AF.inputsTable(P, it, 'del-in') + '<div class="row">' + btn('添加参数', { act: 'add-in', icon: 'plus', size: 'sm', variant: 'secondary' }) + '</div></div>', { flush: true, label: '输入参数' }) +
    panel('后端服务绑定', '<div class="sect"><div class="row"><span class="hint">服务类型</span>' + tag(r ? r.mod : '未绑定', 'neutral') + '</div>' + bind + '</div>', { flush: true, label: '后端服务绑定' }) +
    panel('处理逻辑', '<div class="sect"><div class="row">' + btn('加数据编排', { go: 'forward-canvas', param: it.id, icon: 'flow', variant: 'secondary', size: 'sm' }) + '<span class="hint">用节点连线加工响应数据；数据源转发最多 2 个节点。</span></div></div>' + (it.steps.length ? AF.stepsList(it.steps) : ''), { flush: true, label: '处理逻辑' });
}

/* ---------- 专家模式 · 场景响应 / 流式响应 / 运行调试 / 版本 / 依赖关系 ---------- */
function scenesTab(app, it, P) {
  const list = it.scenarios || [];
  return panel('场景响应', '<div class="panel-body"><p class="hint">同一接口按条件返回不同响应：运行时按优先级升序评估，首个命中的场景生效；全部未命中时回落到默认响应。</p></div>' +
    (list.length ? table(['优先级', '场景名称', '匹配条件（包含）', '响应状态码', '场景响应体', ''], list.map((s, j) => [
      '<span class="mono">' + (j + 1) + '</span>',
      inp({ model: P + 'scenarios.' + j + '.when', value: s.when, ph: '例如：用户不存在', attr: 'aria-label="场景名称"' }),
      '<div class="row">' + sel(WHERES, { model: P + 'scenarios.' + j + '.where', value: s.where, attr: 'aria-label="匹配位置"' }) + inp({ model: P + 'scenarios.' + j + '.key', value: s.key, ph: '参数名', attr: 'aria-label="参数名"' }) + inp({ model: P + 'scenarios.' + j + '.val', value: s.val, ph: '期望的值', attr: 'aria-label="期望的值"' }) + '</div>',
      sel(STATUS, { model: P + 'scenarios.' + j + '.status', value: s.status, attr: 'aria-label="响应状态码"' }),
      ta({ model: P + 'scenarios.' + j + '.body', value: s.body, rows: 2, attr: 'aria-label="场景响应体"' }),
      '<div class="rowact">' + iconBtn('x', 'del-scene', '删除这个场景', j) + '</div>']), { label: '场景列表' })
      : empty('zap', '还没有场景响应', '所有请求都返回默认响应。需要「当……时返回……」就加一个场景。')) +
    '<div class="panel-body"><div class="row">' + btn('添加场景', { act: 'add-scene', icon: 'plus', variant: 'secondary', size: 'sm', disabled: list.length >= 50 }) + (list.length >= 50 ? '<span class="hint">最多 50 个场景</span>' : '') + '</div></div>', { flush: true, label: '场景响应' });
}
function streamTab(app, it, P) {
  const blocks = it.blocks || [];
  return panel('流式响应', '<div class="stack"><div class="row">' + sw(P + 'stream', it.stream, '开启流式响应') + '<span>开启流式响应 (SSE)</span></div>' +
    (it.stream ? '<p class="hint">模拟 Server-Sent Events，以分块方式逐条返回数据。</p>' +
      (blocks.length ? table(['序号', '内容', 'Chunk 间隔时间 (ms)', ''], blocks.map((b, j) => ['<span class="mono">' + (j + 1) + '</span>', ta({ model: P + 'blocks.' + j + '.content', value: b.content, rows: 2, attr: 'aria-label="数据块内容"' }), inp({ model: P + 'blocks.' + j + '.interval', value: b.interval, attr: 'aria-label="间隔时间"' }), '<div class="rowact">' + iconBtn('x', 'block-del', '删除这个数据块', j) + '</div>']), { label: '数据块' }) : '<p class="hint">还没有数据块。</p>') +
      '<div class="row">' + btn('添加数据块', { act: 'block-add', icon: 'plus', variant: 'secondary', size: 'sm' }) + '</div>'
      : '<p class="hint">开启后，响应会按数据块逐条推送。</p>') + '</div>', { label: '流式响应' });
}
function renderSql(app, it) {
  return (it.sql || '').replace(/\{\{(\w+)\}\}/g, (m, k) => { const v = H.getPath(app.st, 'sample.' + it.id + '.' + k); return v || AF.defaultSample(k); });
}
function previewRows(it) {
  const m = it.outputs.filter(o => /^(\w+)\[\]/.test(o.name));
  if (m.length) return [0, 1, 2].map(() => { const r = {}; m.forEach(o => { r[o.name.split('.').pop()] = o.sample; }); return r; });
  const r = {}; it.outputs.forEach(o => { r[o.name] = o.sample; }); return [r];
}
function debugTab(app, it) {
  return '<div class="stack">' + (it.sql ? panel('完整渲染 SQL', code(renderSql(app, it), { lang: 'sql', bar: '完整渲染 SQL' }), { label: '完整渲染 SQL' }) : '') +
    panel('运行调试', '<div class="stack">' + AF.sampleForm(app, it, 'sample.' + it.id + '.') + '<div class="row">' + btn('运行调试', { act: 'trial-run', icon: 'play', variant: 'secondary' }) + btn('保存为样例', { act: 'sample-save' }) + '</div>' + AF.trialResult(it.trial) + (AF.stepTrial ? AF.stepTrial(it) : '') + '</div>', { label: '运行调试' }) +
    (it.savedSample ? panel('调试样例', code(JSON.stringify(it.savedSample, null, 2), { lang: 'json', bar: '已保存的调试样例' }), { label: '调试样例' }) : '') + '</div>';
}
function versionsOf(st, it) {
  const n = it.version, notes = st.notes[it.id] || [];
  return Array.from({ length: n }, (_, i) => ({ v: i + 1, note: notes[i] || '更新配置', time: '12 月 ' + (18 - (n - i - 1) * 2) + ' 日' }));
}
/* 某个版本被谁固定引用 */
function refText(app, it, v) {
  const out = [];
  app.st.items.filter(x => x.kind === 'forward').forEach(f => (f.steps || []).forEach(s => { const r = refOf(s.uses); if (r && r.name === it.name && r.mod === AF.KIND[it.kind].label && r.v === v) out.push(f.name); }));
  app.st.official.forEach(o => { if (o.source === it.kind && o.sourceName === it.name && o.version === v) out.push('已上线接口'); });
  return out.length ? '固定 v' + v + ' · ' + out.map(esc).join('、') : '—';
}
function versionsTab(app, it) {
  const vs = versionsOf(app.st, it);
  return panel('版本管理', '<div class="toolbar"><span class="hint">发布会把当前已保存的配置生成为新版本；引用处按所选版本快照执行。</span><span class="spacer"></span>' + btn('发布新版本', { act: 'publish-open', icon: 'upload', variant: 'secondary', size: 'sm' }) + '</div>' +
    (vs.length ? table(['版本', '状态', '版本说明', '发布时间', '其他模块引用', ''], vs.slice().reverse().map(v => [
      '<span class="mono">v' + v.v + '</span>' + (v.v === it.version ? ' ' + tag('最新', 'neutral') : ''),
      v.v === it.version ? tag('生效中', 'success') : '<span class="hint">历史版本</span>',
      esc(v.note), v.time, refText(app, it, v.v),
      '<div class="rowact">' + btn('查看详情', { act: 'ver-view', val: v.v, size: 'xs' }) + btn('对比差异', { act: 'ver-diff', val: v.v, size: 'xs' }) +
        btn('设为生效', { act: 'ver-live', val: v.v, size: 'xs', disabled: v.v === it.version }) + btn('删除', { act: 'ver-del', val: v.v, size: 'xs', disabled: !(v.v === it.version && v.v > 1) }) + '</div>']), { label: '版本列表' })
      : '<div class="panel-body hint">暂无版本</div>'), { flush: true, label: '版本' });
}
function depsTab(app, it) {
  const st = app.st, K = AF.KIND[it.kind], by = [], uses = [];
  st.items.filter(x => x.kind === 'forward').forEach(f => (f.steps || []).forEach((s, i) => { const r = refOf(s.uses); if (r && r.name === it.name && r.mod === K.label) by.push({ id: f.id, src: esc(f.name), pos: '第 ' + (i + 1) + ' 步 · ' + s.name, mod: '组合接口', ver: '固定 v' + r.v, go: AF.KIND.forward.guide, param: f.id }); }));
  st.official.forEach(o => { if (o.source === it.kind && o.sourceName === it.name) by.push({ id: o.id, src: esc(o.name) + ' ' + tag(o.on ? '已上架' : '已下架', o.on ? 'success' : 'neutral'), pos: o.path, mod: '已上线接口', ver: '固定 v' + o.version, go: 'official-detail', param: o.id }); });
  if (it.kind === 'forward') (it.steps || []).forEach((s, i) => { const r = refOf(s.uses); if (!r) return; const k = Object.keys(AF.KIND).find(x => AF.KIND[x].label === r.mod), t = st.items.find(x => x.kind === k && x.name === r.name); if (t) uses.push({ id: t.id, src: esc(t.name), pos: '第 ' + (i + 1) + ' 步 · ' + s.name, mod: r.mod, ver: '固定 v' + r.v, go: AF.KIND[k].guide, param: t.id }); });
  if (it.kind === 'dbapi') uses.push({ id: 'inst:' + it.instance, src: esc(it.instance), pos: '取数', mod: '数据库实例', ver: '—', go: 'instances', param: null });
  const depPanel = (title, hint, rows, emptyHtml) => panel(title, '<div class="panel-body"><p class="hint">' + hint + '</p></div>' +
    (rows.length ? table(['来源', '引用位置', '模块', '版本', ''], rows.map(r => [r.src, r.pos, r.mod, r.ver,
      '<div class="rowact">' + btn('查看', { act: 'dep-view', val: r.id, size: 'xs' }) + btn('前往', { go: r.go, param: r.param, size: 'xs' }) + '</div>']), { label: title })
      : '<div class="panel-body">' + emptyHtml + '</div>'), { flush: true, label: title });
  return '<div class="grid2">' +
    depPanel('被引用', '哪些资源正在使用这个接口', by, banner('success', 'check-circle', '暂无引用方，可以安全删除')) +
    depPanel('引用了', '这个接口运行时依赖的资源', uses, banner('info', 'info', '该接口没有引用其他资源')) + '</div>';
}
const SCENES = { mock: scenesTab };
const EXTRA = { mock: streamTab };

/* ---------- 专家模式外壳：页头 + 流程条 + 分区标签页 ---------- */
const EXPERT = {
  mock: [['design', '配置设计'], ['scenes', '场景响应'], ['stream', '流式响应'], ['debug', '运行调试'], ['versions', '版本'], ['deps', '依赖关系']],
  client: [['design', '配置设计'], ['debug', '运行调试'], ['versions', '版本'], ['deps', '依赖关系']],
  dbapi: [['design', '配置设计'], ['debug', '运行调试'], ['versions', '版本'], ['deps', '依赖关系']],
  forward: [['design', '配置设计'], ['canvas', '高级编排'], ['debug', '运行调试'], ['versions', '版本'], ['deps', '依赖关系']]
};
const DESIGN = { mock: mockDesign, client: clientDesign, dbapi: dbapiDesign, forward: forwardDesign };
function expertTabs(it, kind, active) {
  const n = { scenes: (it.scenarios || []).length, versions: it.version };
  return tabs(EXPERT[kind].map(t => t.concat(n[t[0]] ? [n[t[0]]] : [])), active, 'expert-tab', { label: '配置分区' });
}
function expertPage(app, kind) {
  const it = cur(app), st = app.st, P = P0(app), want = st.tab[it.id];
  st.mode[it.id] = 'expert';
  const tab = want !== 'canvas' && EXPERT[kind].some(t => t[0] === want) ? want : 'design';
  let pane;
  if (tab === 'design') pane = '<div class="editor"><div class="formstack">' + DESIGN[kind](app, it, P) + '</div><div class="formstack">' + AF.trialPanel(app, it) + AF.nextPanel(app, it) + '</div></div>';
  else if (tab === 'debug') pane = debugTab(app, it);
  else if (tab === 'versions') pane = versionsTab(app, it);
  else if (tab === 'deps') pane = depsTab(app, it);
  else pane = (tab === 'scenes' ? SCENES : EXTRA)[kind](app, it, P);
  return AF.editorShell(app, it, '<div class="tabpad"><div class="stack">' + expertTabs(it, kind, tab) + '<div role="tabpanel" id="panel-' + tab + '" aria-labelledby="tab-' + tab + '">' + pane + '</div></div></div>');
}
Object.keys(AF.KIND).forEach(k => { AF.screens[AF.KIND[k].expert] = app => expertPage(app, k); });

/* ---------- 组合接口 · 高级编排画布 ---------- */
const bindable = x => x.type === 'service' || x.type === 'fetch';
AF.PARENT['forward-canvas'] = 'forwards';
AF.screens['forward-canvas'] = app => {
  const it = cur(app), st = app.st, P = P0(app);
  st.mode[it.id] = 'expert';
  if (!Array.isArray(it.steps)) it.steps = [];
  const key = 'cv:' + it.id, n = it.steps.length, selIdx = Math.min(Number(st.pageTab[key] || 0), Math.max(n - 1, 0));
  const fetchN = it.steps.filter(s => s.type === 'fetch').length, s = it.steps[selIdx];
  const cands = app.st.items.filter(x => x.kind !== 'forward' && x.stage >= 1 && !x.stream).map(optOf);
  const bind = s && (s.type === 'service' || s.type === 'fetch');
  const inspector = !s ? empty('flow', '画布上还没有节点', '从左侧节点类型里加一个。') :
    panel('节点配置', '<div class="formstack">' + (bind ? field('目标接口', sel([['', '请选择目标接口']].concat(cands.map(o => [o, o])), { model: P + 'steps.' + selIdx + '.uses', value: cands.indexOf(s.uses) >= 0 ? s.uses : '', attr: 'data-rerender aria-label="目标接口"' }), { req: true, hint: s.type === 'fetch' ? '数据源转发最多 2 个节点；流式接口不在可选范围内。' : '' }) : '') +
      field('传入', ta({ model: P + 'steps.' + selIdx + '.with', value: s.with, rows: 2 }), { hint: '写上一步结果的字段路径，或用 $param.键名 引用入参。' }) +
      field('得到', inp({ model: P + 'steps.' + selIdx + '.out', value: s.out, attr: 'aria-label="得到什么"' })) +
      '<div class="row">' + tag(AF.nodeName(s.type), 'neutral') + '<span class="spacer"></span>' + (s.type === 'service' || s.type === 'output' ? '' : btn('删除这个节点', { act: 'cv-del', val: selIdx, icon: 'trash' })) + '</div></div>', { label: '节点配置', meta: '第 ' + (selIdx + 1) + ' 步' });
  const palette = panel('节点', '<div class="rail">' + AF.NODES.map(x => '<button type="button" class="rowitem" data-act="cv-add" data-val="' + x[0] + '"' + ((x[0] === 'fetch' && fetchN >= 2) || (x[0] === 'output' && n && it.steps[n - 1].type === 'output') ? ' disabled' : '') + '><span class="t">' + x[1] + '</span>' + (x[0] === 'fetch' ? '<span class="tag tag--neutral">' + fetchN + ' / 2</span>' : '') + '</button>').join('') + '</div><div class="panel-body"><p class="hint">点节点类型加到末尾，点画布上的节点改配置。</p></div>', { flush: true, label: '节点类型' });
  const track = it.steps.map((x, i) => '<button type="button" class="cv-node" aria-pressed="' + (i === selIdx) + '" data-act="cv-select" data-val="' + i + '"><span class="cv-no">' + (i + 1).toString().padStart(2, '0') + '</span><span class="cv-title">' + esc(x.name) + '</span><span class="cv-sub">' + esc(bindable(x) ? x.uses || '未选择目标接口' : x.out) + '</span></button>' +
    (i < it.steps.length - 1 ? '<span class="cv-arrow" aria-hidden="true"><span class="cv-label">' + esc(it.steps[i + 1].with === '—' ? '' : it.steps[i + 1].with) + '</span></span>' : '')).join('');
  return AF.editorShell(app, it, '<div class="tabpad"><div class="stack">' + expertTabs(it, 'forward', 'canvas') + '<div role="tabpanel" id="panel-canvas" aria-labelledby="tab-canvas"><div class="cv-wrap">' + palette + '<div class="canvasbox"><div class="cv-track">' + track + '</div></div>' + inspector + '</div></div></div></div>');
};
/* 试运行时逐步给出输入输出：第一层取入参，绑定目标的步骤取目标接口的返回示例 */
AF.trialHook = (it, app) => {
  if (it.kind !== 'forward' || !Array.isArray(it.steps) || !it.steps.length) return;
  const carry = {}, pick = (o, ks) => ks.reduce((a, k) => { a[k] = o[k]; return a; }, {});
  it.inputs.forEach(x => { carry[x.name] = AF.defaultSample(x.name); });
  it.trial.steps = it.steps.map(x => {
    const r = refOf(x.uses), target = r ? app.st.items.find(t => t.name === r.name && t.kind !== 'forward') : null, input = clone(carry);
    const ids = (x.out || '').match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
    let body;
    if (target || bindable(x)) {
      body = target ? H.sampleOf(target.outputs) : { 说明: r ? '目标接口「' + r.name + '」的返回' : '尚未绑定目标接口' };
      ids.forEach(k => { carry[k] = target && k in body ? body[k] : body; });
      body = ids.length ? pick(carry, ids) : body;
    } else {
      ids.forEach(k => { if (!(k in carry)) carry[k] = '示例值'; });
      body = ids.length ? pick(carry, ids) : clone(input);
    }
    return { name: x.name, status: 200, ms: 18 + Math.floor(Math.random() * 60), input, output: body };
  });
};
AF.stepTrial = it => it.trial && it.trial.steps && it.trial.steps.length ? '<div class="stack">' + it.trial.steps.map((x, i) => '<details class="stepio"' + (i === 0 ? ' open' : '') + '><summary>第 ' + (i + 1) + ' 步 · ' + esc(x.name) + '<span class="stepio-meta">' + x.status + ' · ' + x.ms + ' ms</span></summary><dl class="io"><dt>输入</dt><dd>' + code(JSON.stringify(x.input, null, 2), { lang: 'json' }) + '</dd><dt>输出</dt><dd>' + code(JSON.stringify(x.output, null, 2), { lang: 'json' }) + '</dd></dl></details>').join('') + '</div>' : '';

/* ---------- 数据接口 · SQL 编辑器 ---------- */
const SCHEMA = [
  ['orders', '订单表', [['id', 'bigint', 'pk', '订单号'], ['user_id', 'bigint', '', '用户编号'], ['status', 'varchar', '', '订单状态'], ['amount', 'decimal', '', '实付金额'], ['paid_at', 'datetime', '', '支付时间'], ['created_at', 'datetime', '', '创建时间']]],
  ['order_items', '订单明细', [['id', 'bigint', 'pk', ''], ['order_id', 'bigint', '', '订单号'], ['sku', 'varchar', '', '商品编码'], ['qty', 'int', '', '数量'], ['price', 'decimal', '', '单价']]],
  ['users', '用户表', [['id', 'bigint', 'pk', '用户编号'], ['nickname', 'varchar', '', '昵称'], ['vip', 'tinyint', '', '是否会员']]],
  ['login_logs', '登录日志', [['id', 'bigint', 'pk', ''], ['user_id', 'bigint', '', '用户编号'], ['login_day', 'date', '', '登录日期']]]
];
AF.screens['dbapi-sql'] = app => {
  const it = cur(app), st = app.st, P = P0(app), vars = sqlVars(it.sql), q = (st.query.schema || '').trim().toLowerCase();
  st.mode[it.id] = 'expert';
  const tables = SCHEMA.filter(t => !q || (t[0] + t[1]).toLowerCase().includes(q));
  const left = panel('库表结构', '<div class="rail-search">' + inp({ model: 'query.schema', value: st.query.schema || '', ph: '搜索库表...', attr: 'data-rerender aria-label="搜索库表"' }) + '</div><div class="panel-body hint">' + SCHEMA.length + ' 张表 · ' + esc(it.instance) + '</div>' +
    (tables.length ? tables.map(t => '<div class="schema-table"><div class="schema-head">' + ic('chevron') + ic('table', 14) + '<span>' + t[0] + '</span><span class="hint">' + t[1] + ' · ' + t[2].length + ' 字段</span><span class="spacer"></span>' + btn('插入模板', { act: 'sql-insert', val: t[0], size: 'xs' }) + '</div><ul class="schema-fields">' + t[2].map(f => '<li>' + (f[2] === 'pk' ? ic('key', 12) : '') + '<span class="mono">' + f[0] + '</span><span class="t">' + f[1] + '</span>' + (f[3] ? '<span class="hint">' + f[3] + '</span>' : '') + '</li>').join('') + '</ul></div>').join('') : '<div class="panel-body hint">没有匹配的表。</div>'), { flush: true, label: '库表结构' });
  const center = panel('命令编写区', '<div class="toolbar">' + btn('美化命令', { act: 'sql-pretty', size: 'sm' }) + btn('识别变量', { act: 'sql-ident', val: vars.length, size: 'sm' }) + btn('运行预览', { act: 'sql-run', icon: 'play', size: 'sm' }) + '<span class="spacer"></span>' + btn('保存', { act: 'save-item', variant: 'secondary', size: 'sm' }) + '</div>' +
    '<div class="panel-body codeedit"><div class="formstack">' + ta({ model: P + 'sql', value: it.sql, rows: 12, attr: 'aria-label="命令编写区"' }) +
      '<div class="row"><span class="hint">' + (vars.length ? vars.length + ' 个变量已同步识别：' + vars.map(v => '{{' + esc(v) + '}}').join('、') : '可直接继续调整后运行预览') + '</span></div>' +
      (st.modelReady ? '' : banner('warning', 'alert', '请先配置 AI 模型后才能用 AI 改写命令。', btn('前往模型管理', { go: 'models', variant: 'secondary', size: 'sm' }))) +
      field('当前需求', ta({ model: P + 'plain', value: it.plain || it.desc, rows: 2, ph: '用业务语言描述要取什么数' }), { hint: 'AI 会结合表结构、字段指标、整表说明和当前命令草稿，把需求改写成可直接运行的命令。' }) +
      '<div class="row">' + btn(st.sqlBusy ? '生成中...' : '发送，并自动应用到命令编写区', { act: 'sql-ai', icon: 'send', variant: 'secondary', size: 'sm', disabled: !st.modelReady || !!st.sqlBusy }) + btn('用当前 Prompt 再生成', { act: 'sql-ai', size: 'sm', disabled: !st.modelReady || !!st.sqlBusy }) + '<span class="hint">Ctrl / Command + Enter 发送</span></div>' +
      (it.aiPrompt ? '<details><summary>本次生成 Prompt</summary>' + code(it.aiPrompt, { lang: 'text' }) + '<div class="row">' + btn('恢复原始 Prompt', { act: 'sql-prompt-reset', size: 'sm' }) + '</div></details>' : '') +
      '</div></div>', { flush: true, label: '命令编写区' });
  const right = panel('运行预览', '<div class="formstack">' + '<div class="row"><span class="hint">预览上限</span>' + sel(['50', '100', '200', '500'], { model: 'sqlLimit', value: st.sqlLimit || '50', attr: 'aria-label="预览上限"' }) + '</div><p class="hint">值将替换命令中对应的 {{变量}} 占位参与本次预览</p>' +
    AF.sampleForm(app, it, 'sample.' + it.id + '.') + '<div class="row">' + btn('运行预览', { act: 'sql-run', icon: 'play', variant: 'secondary' }) + '</div>' +
    (st.sqlRun ? '<div class="row"><span class="hint">共 ' + st.sqlRun.rows.length + ' 行 · 耗时 ' + st.sqlRun.ms + ' ms</span></div>' + table(st.sqlRun.cols, st.sqlRun.rows.map(r => r.map(c => '<span class="mono">' + esc(c) + '</span>')), { label: '预览结果' }) : '') + '</div>', { label: '运行预览' });
  return '<div class="itemhead">' + btn('返回主配置页', { go: 'dbapi-expert', param: it.id, icon: 'arrow-left', variant: 'secondary', size: 'sm' }) + '<div class="grow"><h1>' + esc(it.name) + '</h1><div class="sub">SQL 编辑器 · ' + esc(it.instance) + ' · 命令保存后回到主配置页绑定参数</div></div>' + H.statusOf(it) + '</div>' +
    '<div data-dirty-slot' + (st.dirty ? '' : ' hidden') + '>' + (st.dirty ? H.dirtyBanner(app) : '') + '</div><div class="sqled">' + left + center + right + '</div>';
};

/* ---------- 自然语言取数 ---------- */
const NL = [
  { q: '最近 7 天每天的成交额是多少？', re: /成交额|销售额/, ds: '订单库（只读）', ms: 86, cols: ['day', 'gmv'], rows: [['2026-12-12', '41230.0'], ['2026-12-13', '44820.5'], ['2026-12-14', '39870.0'], ['2026-12-15', '47610.0'], ['2026-12-16', '46105.5'], ['2026-12-17', '48210.5'], ['2026-12-18', '12048.0']],
    sql: "SELECT DATE(paid_at) AS day, SUM(amount) AS gmv\nFROM orders\nWHERE paid_at >= CURRENT_DATE - INTERVAL 7 DAY\n  AND status = 'PAID'\nGROUP BY day\nORDER BY day;" },
  { q: '昨天下单但还没付款的订单有多少？', re: /没付款|未付款|待付款/, ds: '订单库（只读）', ms: 41, cols: ['pending'], rows: [['37']],
    sql: "SELECT COUNT(*) AS pending\nFROM orders\nWHERE status = 'PENDING'\n  AND created_at >= CURRENT_DATE - INTERVAL 1 DAY\n  AND created_at < CURRENT_DATE;" },
  { q: '每个用户的会员状态和昵称', re: /会员|昵称/, ds: '订单库（只读）', ms: 33, cols: ['id', 'nickname', 'vip'], rows: [['1024', '示例用户', '1'], ['1025', '林小满', '0'], ['1026', '陈一', '1']],
    sql: "SELECT id, nickname, vip\nFROM users\nORDER BY id\nLIMIT 20;" }
];
function nlAsk(app, q) {
  q = q.trim();
  const nl = app.st.nl;
  if (nl.busy) return;
  if (!q) return H.toast(app, '先写一句想查什么', 'info');
  nl.turns.push({ q, qa: null }); nl.question = ''; nl.busy = true; nl.history = [q].concat(nl.history).slice(0, 3);
  H.renderApp(app);
  app.later(() => {
    const qa = NL.find(x => x.re.test(q));
    nl.busy = false; nl.result = qa ? clone(qa) : null; nl.turns[nl.turns.length - 1].qa = qa ? NL.indexOf(qa) : -1;
    H.renderApp(app);
  }, 900);
}
AF.screens.nl2data = app => {
  const st = app.st, nl = st.nl, r = nl.result;
  const thread = '<div class="nl-thread" role="log" aria-label="取数记录">' + (nl.turns.length ? nl.turns.map(t => '<div class="msg msg--user"><span class="msg-avatar" aria-hidden="true">我</span><div class="msg-body">' + esc(t.q) + '</div></div>' +
    (t.qa == null ? '' : t.qa < 0 ? '<div class="msg"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>这个回答不了：原型里只内置了 3 个示例问题，换一个下面的示例，或直接点示例提问。</p></div></div>'
      : '<div class="msg"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>已生成 SQL，取回 ' + NL[t.qa].rows.length + ' 行。</p>' + btn('查看这次结果', { act: 'nl-show', val: t.qa, size: 'xs' }) + '</div></div>')).join('') + (nl.busy ? '<div class="msg" role="status"><span class="msg-avatar" aria-hidden="true">AI</span><div class="msg-body"><p>正在查阅表结构与语义配置，生成 SQL…</p></div></div>' : '') : '<div class="empty"><div class="empty-ic">' + ic('message', 20) + '</div><h2>想查什么？</h2><p>用一句话描述，平台结合表结构和语义配置生成 SQL。</p></div>') + '</div>';
  const composer = '<div class="composer"><div class="composer-row">' + ta({ model: 'nl.question', value: nl.question, rows: 2, ph: '例如：最近 7 天每天的成交额是多少？', attr: 'aria-label="取数问题"' }) + btn('提问', { act: 'nl-send', variant: 'primary', icon: 'send', disabled: nl.busy }) + '</div>' +
    '<div class="row row--wrap"><span class="hint">示例：</span>' + NL.map((x, i) => '<button type="button" class="chip" data-act="nl-ask" data-val="' + i + '" data-k="nl-ask:' + i + '">' + esc(x.q) + '</button>').join('') + '</div></div>';
  const result = !r ? empty('table', '还没有取数结果', '提问后，这里显示生成的 SQL 和查询结果，满意就变成接口。') :
    '<div class="stack">' + panel('生成的 SQL', '<div class="toolbar">' + tag('只读', 'neutral') + '<span class="hint">' + esc(r.ds) + ' · ' + esc(r.q) + '</span><span class="spacer"></span>' + btn('存为查询模板', { act: 'nl-save-tpl', icon: 'bookmark', size: 'sm' }) + btn('重新执行', { act: 'nl-rerun', icon: 'refresh', size: 'sm' }) + '</div>' + code(r.sql, { lang: 'sql', bar: 'SELECT · 只读' }), { flush: true, label: '生成的 SQL' }) +
    panel('查询结果', '<div class="toolbar"><span class="hint">' + r.rows.length + ' 行 · 耗时 ' + r.ms + ' ms</span><span class="spacer"></span>' + btn('把这次取数变成接口', { variant: 'primary', act: 'nl-to-api', icon: 'plus' }) + '</div>' + table(r.cols, r.rows.map(row => row.map(c => '<span class="mono">' + esc(c) + '</span>')), { label: '查询结果' }), { flush: true, label: '查询结果' }) + '</div>';
  return pageHead('自然语言取数', '', '用一句话向数据库提问，拿到 SQL 和结果，再变成接口给调用方。') +
    '<div class="nl">' + panel('', '<div class="toolbar"><span class="hint">数据源</span>' + sel(['订单库（只读）', '报表库（只读）'], { model: 'nl.ds', value: nl.ds, attr: 'aria-label="数据源"' }) + '<span class="spacer"></span>' + btn('新对话', { act: 'nl-clear', size: 'sm', disabled: !nl.turns.length }) + '</div>' + thread + composer, { flush: true, label: '取数对话' }) + result + '</div>';
};

/* ---------- Agent 接入 ---------- */
const RES = [['datasources', '数据库源'], ['mocks', '模拟数据'], ['clients', '接入外部接口'], ['db-apis', '数据接口'], ['forwards', '组合接口']];
const ACTS = [['trial', '试运行'], ['write', '写配置'], ['publish', '发布及创建可调用路由']];
const BASE = 'https://api-forge.example.com';
const agentSnippet = a => a.client === 'env' ? 'XINSD_API_URL=' + BASE + '\nXINSD_API_TOKEN=' + (a.token || '（签发令牌后粘贴到这里）') : 'export XINSD_API_URL="' + BASE + '"\nexport XINSD_API_TOKEN="' + (a.token || '（签发令牌后粘贴到这里）') + '"';
AF.screens.agent = app => {
  const st = app.st, a = st.agent;
  const stepNo = i => '<span class="step-no" aria-hidden="true">' + (i < a.step ? ic('check', 12) : i + 1) + '</span>';
  const step = (i, body) => '<section class="step' + (i < a.step ? ' done' : '') + '"' + (i === a.step ? ' aria-current="step"' : '') + '>' + stepNo(i) + '<div>' + body + '</div></section>';
  const tokenTable = panel('已签发令牌', st.tokens.length ? table(['名称', '资源', '操作', '有效期', ''], st.tokens.map(t => [
    '<span class="rowtitle">' + esc(t.name) + '</span>', t.resources.map(k => esc((RES.find(x => x[0] === k) || ['', k])[1])).join('、') || '只读',
    t.actions.length ? t.actions.map(k => esc((ACTS.find(x => x[0] === k) || ['', k])[1])).join('、') : '只读', t.expiresAt === 0 ? '永久有效' : t.expiresAt + ' 到期',
    '<div class="rowact">' + btn('撤销', { act: 'agent-revoke', val: t.id, size: 'xs' }) + '</div>']), { label: '已签发令牌' }) : '<div class="panel-body hint">暂无令牌</div>', { flush: true, label: '已签发令牌' });
  let main;
  if (a.skill === 'platform') {
    main = panel('', step(0, '<h2>下载平台操作 Skill</h2><p class="lead">用于配置数据源、接口和编排。解压到 Agent 的 skills 目录，并配置平台地址和管理令牌。</p>' +
      '<div class="formgrid">' + field('平台地址', inp({ value: BASE, readonly: true, attr: 'aria-label="平台地址"' })) + '<div class="field"><span class="field-label">Skill 包</span><div class="row">' + btn('复制地址', { act: 'copy', val: BASE }) + btn('下载平台操作 Skill', { act: 'stub', val: '下载平台操作 Skill', icon: 'download', variant: 'secondary' }) + btn('下一步', { act: 'agent-step', val: 1, variant: 'primary', size: 'sm' }) + '</div></div></div>') +
      step(1, '<h2>签发管理令牌</h2><p class="lead">新令牌永久有效，可在下方随时撤销。</p><div class="formgrid">' + field('令牌名称', inp({ model: 'agent.name', value: a.name, ph: '例如，订单联调助手', attr: 'maxlength="120"' }), { req: true }) + '<div class="field"><span class="field-label">资源范围</span><div class="checks">' + RES.map(x => H.check(x[1], 'agent.res.' + x[0], a.res[x[0]])).join('') + '</div></div>' +
        '<div class="field"><span class="field-label">允许操作</span><div class="checks">' + ACTS.map(x => H.check(x[1], 'agent.act.' + x[0], a.act[x[0]])).join('') + '</div></div></div>' +
        (a.err ? '<p class="field-error" role="alert">' + a.err + '</p>' : '') + '<div class="row">' + btn('创建令牌', { act: 'agent-issue', variant: 'primary' }) + '</div>') +
      step(2, '<h2>写入配置并验证</h2><p class="lead">把平台地址和令牌写进 Agent 的环境变量，再验证一次连通。</p>' +
        (a.token ? '<div class="keyplate"><span class="hint">令牌仅在本次签发后显示</span><code>' + esc(a.token) + '</code><span class="spacer"></span>' + btn('复制令牌', { act: 'copy', val: a.token }) + btn('隐藏', { act: 'agent-hide' }) + '</div>' : '<p class="hint">还没有可用的令牌，先回到上一步签发。</p>') +
        '<div class="row">' + '<span class="hint">配置格式</span>' + seg([['shell', 'shell export'], ['env', '.env']], a.client, 'agent-client', { label: '配置格式' }) + '</div>' + code(agentSnippet(a), { lang: 'text', bar: '环境变量', copy: agentSnippet(a) }) +
        '<div class="row">' + btn('验证连通', { act: 'agent-verify', icon: 'zap', variant: 'primary', disabled: !a.token || a.verified === 'busy' }) + '<span class="hint">用这组配置访问 ' + BASE + '/api/agent/v1</span></div>' +
        (a.verified === 'busy' ? '<p role="status" class="hint">正在验证…</p>' : a.verified ? banner('success', 'check-circle', '已连通：平台地址可达，令牌有效。Agent 现在可以按授权范围操作平台。') : '')), { flush: true, label: '接入步骤' }) + tokenTable;
  } else {
    const p = st.projects.find(x => x.id === a.projectId);
    main = panel('下载项目应用 Skill', '<div class="formstack"><p class="hint">选择项目，下载包含该项目接口清单的 Skill。将项目密钥注入 XINSD_PROJECT_KEY，调用时使用 api-forge-key 请求头。</p><div class="formgrid">' +
      field('项目应用', sel([['', '选择已启用的项目']].concat(st.projects.map(x => [x.id, x.name + ' · ' + x.apis + ' 个接口' + (x.enabled ? '' : ' · 已停用')])), { model: 'agent.projectId', value: a.projectId, attr: 'data-rerender' }), { req: true, hint: '停用的项目不能下载。' }) +
      field('平台地址', inp({ value: BASE, readonly: true, attr: 'aria-label="平台地址"' })) + '</div>' + code('XINSD_API_URL=' + BASE + '\nXINSD_PROJECT_KEY=（在「调用方与密钥」里创建项目后获得）', { lang: 'text', bar: '环境变量' }) +
      '<div class="row">' + btn('下载项目应用 Skill', { act: 'stub', val: '下载项目应用 Skill', icon: 'download', variant: 'primary', disabled: !p || !p.enabled }) + btn('管理项目与密钥', { go: 'apps', variant: 'secondary' }) + '</div></div>', { label: '项目应用 Skill' });
  }
  return pageHead('Agent 接入', '', '让 Agent 替你配置数据源、接口和编排，或者用项目密钥调用已上线的接口。') + '<div class="stack">' + panel('', '<div class="row">' + seg([['platform', '平台操作 Skill'], ['project', '项目应用 Skill']], a.skill, 'agent-skill', { label: 'Skill 类型' }) + '</div>', { label: 'Skill 类型' }) + main +
    panel('Agent 操作记录', table(['时间', '令牌', '操作', '结果'], st.agentLog.map(x => [esc(x.time), esc(x.token), esc(x.op), x.result === '成功' ? tag('成功', 'success') : tag('拒绝', 'danger')]), { label: 'Agent 操作记录' }), { flush: true, label: 'Agent 操作记录' }) + '</div>';
};

/* ---------- 本组界面的操作 ---------- */
Object.assign(AF.actions, {
  'expert-tab': (app, v) => {
    if (v === 'canvas') return app.go('forward-canvas', app.st.param);
    app.st.tab[app.st.param] = v;
    if (app.st.route === 'forward-canvas') app.go('forward-expert', app.st.param); else H.renderApp(app);
  },
  'kv-add': (app, p) => { const a = H.getPath(app.st, p); if (!Array.isArray(a)) throw new Error('不是数组：' + p); a.push({ name: '', value: '' }); H.renderApp(app); },
  'kv-del': (app, v) => { const ks = v.split('.'), j = Number(ks.pop()); H.getPath(app.st, ks.join('.')).splice(j, 1); H.renderApp(app); },
  'block-add': app => { const it = cur(app); (it.blocks = it.blocks || []).push({ content: 'event: message\ndata: {}', interval: '1000' }); H.renderApp(app); },
  'block-del': (app, j) => { cur(app).blocks.splice(Number(j), 1); H.renderApp(app); },
  'sample-save': app => { const it = cur(app), s = {}; it.inputs.forEach(x => { s[x.name] = H.getPath(app.st, 'sample.' + it.id + '.' + x.name) || AF.defaultSample(x.name); }); it.savedSample = s; H.renderApp(app); H.toast(app, '已保存为样例'); },
  'ver-live': (app, v) => { const it = cur(app); it.version = Number(v); H.renderApp(app); H.toast(app, 'v' + v + ' 已设为生效'); },
  'ver-del': (app, v, el) => H.openModal(app, 'confirm', { title: '删除版本 v' + v, text: '删除后，固定引用 v' + v + ' 的组合接口将无法执行。', ok: '删除', act: 'ver-del-ok', val: v }, el),
  'ver-del-ok': app => { const it = cur(app); it.version -= 1; (app.st.notes[it.id] || []).pop(); H.closeModal(app); H.toast(app, '已删除最新版本'); },
  'fwd-bind': app => { const it = cur(app); it.steps.unshift({ type: 'service', name: '调用后端服务', uses: '', with: '入参原样传入', out: '服务返回数据' }); app.st.tab[it.id] = 'design'; H.renderApp(app); },
  'cv-select': (app, v) => { app.st.pageTab['cv:' + app.st.param] = Number(v); H.renderApp(app); },
  'cv-add': (app, type) => {
    const it = cur(app), steps = it.steps, at = steps.length && steps[steps.length - 1].type === 'output' ? steps.length - 1 : steps.length;
    steps.splice(at, 0, { type, name: AF.nodeName(type), uses: '', with: '—', out: type === 'service' || type === 'fetch' ? '服务返回数据' : '上一步处理后的结果' });
    app.st.pageTab['cv:' + it.id] = at; if (it.trial) AF.runTrial(it, app); H.renderApp(app);
  },
  'cv-del': (app, v) => { const it = cur(app); it.steps.splice(Number(v), 1); app.st.pageTab['cv:' + it.id] = 0; if (it.trial) AF.runTrial(it, app); H.renderApp(app); },
  'sql-insert': (app, table_) => {
    const it = cur(app);
    if ((it.sql || '').trim()) return H.toast(app, '编辑框中已存在命令，未插入模板', 'danger');
    it.sql = 'SELECT *\nFROM "' + table_ + '"\nLIMIT 10;'; H.markDirty(app); H.renderApp(app);
  },
  'sql-pretty': app => H.toast(app, '命令已格式化'),
  'sql-ident': app => H.toast(app, '已识别 ' + sqlVars(cur(app).sql).length + ' 个变量'),
  'sql-run': app => { const it = cur(app); app.st.sqlRun = { cols: previewRows(it).length ? Object.keys(previewRows(it)[0]) : [], rows: previewRows(it).map(r => Object.keys(r).map(k => String(r[k]).replace(/^"|"$/g, ''))), ms: 20 + Math.floor(Math.random() * 60) }; H.renderApp(app); },
  'sql-ai': app => {
    const it = cur(app);
    if (!app.st.modelReady) throw new Error('未配置 AI 模型时不能生成命令');
    if (!it.aiPrompt) it.aiPrompt = '表结构：' + SCHEMA.map(t => t[0]).join('、') + '。\n当前命令草稿：\n' + (it.sql || '（空）') + '\n需求：' + (it.plain || it.desc);
    app.st.sqlBusy = true; H.renderApp(app);
    app.later(() => { app.st.sqlBusy = false; H.markDirty(app); H.renderApp(app); H.toast(app, '已自动应用到命令编写区。识别变量: ' + (sqlVars(it.sql).map(v => '{{' + v + '}}').join('、') || '无')); }, 900);
  },
  'sql-prompt-reset': app => { delete cur(app).aiPrompt; H.renderApp(app); },
  'nl-send': app => nlAsk(app, app.st.nl.question),
  'nl-ask': (app, i) => nlAsk(app, NL[Number(i)].q),
  'nl-show': (app, i) => { app.st.nl.result = clone(NL[Number(i)]); H.renderApp(app); },
  'nl-clear': app => { app.st.nl.turns = []; app.st.nl.result = null; H.renderApp(app); },
  'nl-rerun': app => { app.st.nl.result.ms = 20 + Math.floor(Math.random() * 80); H.renderApp(app); },
  'nl-save-tpl': app => { const r = app.st.nl.result; AF.addTemplate({ name: r.q, kind: 'tpl' }); H.toast(app, '已存为查询模板'); },
  'nl-to-api': app => H.openModal(app, 'to-api', {}, null, '.modal input'),
  'agent-skill': (app, v) => { app.st.agent.skill = v; H.renderApp(app); },
  'agent-client': (app, v) => { app.st.agent.client = v; H.renderApp(app); },
  'agent-step': (app, v) => { app.st.agent.step = Number(v); H.renderApp(app); },
  'agent-issue': app => {
    const a = app.st.agent, res = Object.keys(a.res).filter(k => a.res[k]), name = a.name.trim();
    a.err = !res.length ? '请至少选择一种资源' : !name ? '请填写令牌名称' : '';
    if (a.err) return H.renderApp(app);
    app.st.tokens.push({ id: H.uid('t'), name, resources: res, actions: Object.keys(a.act).filter(k => a.act[k]), expiresAt: 0 });
    a.token = 'xfa_' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10); a.step = 2; a.verified = null;
    H.renderApp(app); H.toast(app, '令牌已签发，仅在本次显示');
  },
  'agent-hide': app => { app.st.agent.token = null; app.st.agent.verified = null; H.renderApp(app); },
  'agent-verify': app => { app.st.agent.verified = 'busy'; H.renderApp(app); app.later(() => { app.st.agent.verified = true; app.st.agent.step = 3; H.renderApp(app); }, 800); },
  'agent-revoke': (app, id, el) => { const t = app.st.tokens.find(x => x.id === id); if (!t) throw new Error('找不到令牌：' + id); H.openModal(app, 'revoke-token', { id }, el); }
});
})();
