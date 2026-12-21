// 功能冒烟：针对隔离实例(BASE)逐模块验证读接口与核心写链路。
// 用法: VERIFY_PASSWORD=xxx node scripts/verify/smoke.mjs [--no-cleanup] [--with-lock]   （匿名模式不传 VERIFY_PASSWORD）
//   --no-cleanup  跑完不清理（随后用 wipe.mjs 清）
//   --with-lock   末尾追加登录限流用例（会锁登录 15 分钟，平时不跑）
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE, PW, OUT, VERIFY_DB, redis, mysql, request, login, assertIsolated } from './lib/common.mjs';

const DO_CLEANUP = !process.argv.includes('--no-cleanup');
const WITH_LOCK = process.argv.includes('--with-lock');
const P = '/verify-';
const G = 'VERIFY';

assertIsolated();
const R = [];
let cookie = '';
const call = (method, path, opt = {}) => request(method, path, { ...opt, cookie: opt.anon ? '' : cookie });
// 运行时调用：不带管理会话 Cookie，模拟外部调用方
const rtCall = (method, path, opt = {}) => call(method, path, { anon: true, ...opt });
function rec(id, name, pass, detail = '') {
  const ok = pass === true;
  R.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail: String(detail ?? '').slice(0, 400) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${name}${ok ? '' : '\n        ↳ ' + String(detail ?? '').slice(0, 320)}`);
}
const brief = (r) => `HTTP ${r.status} ${String(r.text).slice(0, 200)}`;
const ok200 = (r) => r.status === 200;
const is4xx = (r) => r.status >= 400 && r.status < 500;
async function section(name, fn) { try { await fn(); } catch (e) { rec(`${name}-EXC`, `${name} 段执行异常`, false, e && e.stack ? e.stack.slice(0, 380) : e); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ids = {};
const findOne = (list, pred) => (Array.isArray(list) ? list.find(pred) : null);

// ---------------------------------------------------------------- A 鉴权
let mode = 'anonymous';
await section('AUTH', async () => {
  const r0 = await call('GET', '/api/auth/init');
  if (r0.status === 200) {
    const sc0 = r0.headers.getSetCookie();
    const sess0 = sc0.find((c) => c.startsWith('xinsd-api-session='));
    cookie = sess0 ? sess0.split(';')[0] : '';
    rec('AUTH-01', '匿名模式：/api/auth/init 自动签发会话(200 + 会话 Cookie)', r0.json?.sessionInitialized === true && !!cookie, `HTTP ${r0.status} set-cookie=${sc0.map((c) => c.replace(/=[^;]+/, '=…')).join(' | ')} ${brief(r0).slice(0, 80)}`);
  } else {
    mode = 'password';
    rec('AUTH-01', '口令模式：未登录 /api/auth/init 返回 401「未登录」', r0.status === 401 && r0.json?.error === '未登录', brief(r0));
    const bad = await call('POST', '/api/auth/login', { body: { password: 'wrong-' + Date.now() } });
    rec('AUTH-02', '错误口令登录 401', bad.status === 401, brief(bad));
    const no = await call('GET', '/api/mocks');
    rec('AUTH-03', '未登录访问受保护接口 401', no.status === 401, brief(no));
    const ok = await call('POST', '/api/auth/login', { body: { password: PW } });
    const sc = ok.headers.getSetCookie();
    const sess = sc.find((c) => c.startsWith('xinsd-api-session='));
    cookie = sess ? sess.split(';')[0] : '';
    rec('AUTH-04', '正确口令登录 200 + HttpOnly 会话 Cookie', ok.status === 200 && /HttpOnly/i.test(sess || ''), `HTTP ${ok.status} set-cookie=${sc.map((c) => c.replace(/=[^;]+/, '=…')).join(' | ')}`);
  }
  const init = await call('GET', '/api/auth/init');
  rec('AUTH-05', '登录后 /api/auth/init 200 且 sessionInitialized=true', init.status === 200 && init.json?.sessionInitialized === true, brief(init));
  const h = await call('GET', '/api/health');
  rec('AUTH-06', '/api/health 200 且 MySQL ok', h.status === 200 && h.json?.db?.mysql === 'ok', brief(h));
  // 会话过期清理：过期行过去只在同一个过期 Cookie 再次被带上时才删，表只增不减；现在建新会话时会顺带清掉过期行，未过期的要留着
  const oldSess = 'verify-session-expired', liveSess = 'verify-session-live';
  const purgeRows = `'${oldSess}', '${liveSess}'`;
  mysql(`DELETE FROM sessions WHERE id IN (${purgeRows})`);
  mysql(`INSERT INTO sessions (id, user_id, workspace_id, created_at) VALUES ('${oldSess}', 'u', 'w', '2000-01-01T00:00:00Z'), ('${liveSess}', 'u', 'w', '${new Date().toISOString()}')`);
  const fresh = await login(); // 不带已有会话再进一次：一定会建新会话，从而触发清理
  const purgeLeft = mysql(`SELECT id FROM sessions WHERE id IN (${purgeRows})`);
  mysql(`DELETE FROM sessions WHERE id IN ('${liveSess}', '${fresh.split('=')[1]}')`);
  rec('AUTH-07', '建新会话时清掉过期会话，未过期的会话保留', purgeLeft === liveSess, `剩余行: ${JSON.stringify(purgeLeft)}`);
});

// ---------------------------------------------------------------- B 读接口
await section('READ', async () => {
  const reads = [
    'api/mocks', 'api/api-client', 'api/forwards', 'api/db-apis', 'api/database-instances', 'api/ai-models',
    'api/nl2data/history', 'api/project-apps', 'api/official-apis', 'api/official-call-logs', 'api/official-call-logs/status',
    'api/official-call-logs/stats', 'api/official-call-logs/counts', 'api/official-call-logs/live-counts', 'api/official-call-logs/qps-peaks',
    'api/scheduled-tasks', 'api/scheduled-tasks/handlers', 'api/scheduled-tasks/xxl-console', 'api/scheduled-tasks/xxl-jobs', 'api/scheduled-tasks/xxl-jobs/groups',
    'api/webhooks', 'api/webhook-events', 'api/audit-logs', 'api/api-contracts', 'api/api-contracts/targets',
    'api/query-library', 'api/test-center/cases', 'api/test-center/runs', 'api/agent-access/tokens', `api/groups/${G}/variables`,
  ];
  for (const p of reads) {
    const r = await call('GET', '/' + p);
    rec('READ ' + p, `GET /${p}`, r.status === 200, r.status === 200 ? `${Array.isArray(r.json) ? r.json.length + ' 条' : typeof r.json} (${r.ms}ms)` : brief(r));
  }
  const inst = await call('GET', '/api/database-instances');
  const seeded = findOne(inst.json, (x) => x.type === 'redis');
  ids.redis = seeded?.id;
  rec('SEED-01', 'PlatformInstanceSeeder（删减过的类）播种 platform-redis', seeded?.id === 'platform-redis' && /redis:\/\/127\.0\.0\.1:6379/.test(seeded?.connectionUriDisplay || ''), brief(inst).slice(0, 160));
  // 缺必填参数 / 参数类型不匹配是 400，不能落成 500
  const missing = await call('GET', '/api/official-call-logs/project-windows');
  rec('READ-Q', 'project-windows 缺必填 projectAppId → 400 并指出参数名', missing.status === 400 && missing.json?.error === '缺少必填参数：projectAppId', brief(missing));
  const missing2 = await call('GET', '/api/official-call-logs/trend');
  rec('READ-Q2', 'trend 缺必填 granularity/timeZone → 400 并指出参数名', missing2.status === 400 && /缺少必填参数：(granularity|timeZone)/.test(missing2.json?.error || ''), brief(missing2));
});

// ---------------------------------------------------------------- C Mock
await section('MOCK', async () => {
  const noPath = await call('POST', '/api/mocks', { body: { name: 'VERIFY-缺路径' } });
  rec('MOCK-01', '新建 Mock 缺 path → 400', noPath.status === 400, brief(noPath));
  const c = await call('POST', '/api/mocks', { body: { name: 'VERIFY-Mock', path: `${P}mock-tc`, method: 'post', description: 'verify', responseBody: '{"code":0,"msg":"{{name}}","data":{"id":"{{id}}"}}', requestParams: [], requestHeaders: [], responseDelay: 20 } });
  ids.mock = c.json?.id;
  rec('MOCK-02', '新建 Mock 201', c.status === 201 && !!ids.mock, brief(c));
  const dup = await call('POST', '/api/mocks', { body: { name: 'VERIFY-重复路径', path: `${P}mock-tc`, method: 'GET' } });
  rec('MOCK-03', '重复 path → 400', dup.status === 400, brief(dup));
  const got = await call('GET', `/api/mocks/${ids.mock}`);
  rec('MOCK-04', 'GET 详情 200', got.status === 200 && got.json?.path === `${P}mock-tc`, brief(got));
  const dep = await call('GET', `/api/dependency/mock/${ids.mock}`);
  rec('MOCK-05', '依赖关系查询 200', dep.status === 200, brief(dep));

  const issue = async (apiId) => (await call('POST', '/api/runtime-keys', { body: { kind: 'mock', apiId } })).json?.key;
  ids.mockKey = await issue(ids.mock);
  rec('MOCK-06', '签发 12h 运行密钥 200', !!ids.mockKey && !String(ids.mockKey).includes('•'), `key=${ids.mockKey ? '已签发' : '缺失'}`);
  const rt = `/mock${P}mock-tc`;
  const post = (opt = {}) => rtCall('POST', rt, { body: {}, ...opt });
  const noKey = await post();
  rec('MOCK-07', '运行时缺 api-forge-key → 401', noKey.status === 401, brief(noKey));
  const badKey = await post({ key: 'invalid-key' });
  rec('MOCK-08', '运行时无效密钥 → 401', badKey.status === 401, brief(badKey));
  // 响应模板只渲染分组变量与路径参数，请求参数不注入模板（{{name}} 原样返回）——与项目 e2e TC-MOCK-020 口径一致，属设计
  const hit = await post({ key: ids.mockKey, body: { name: 'Tom', id: 7 } });
  rec('MOCK-09', '运行时命中 200；请求参数不注入模板（{{name}}/{{id}} 原样返回，按设计）', hit.status === 200 && hit.json?.code === 0 && hit.json?.msg === '{{name}}' && String(hit.json?.data?.id) === '{{id}}', brief(hit));
  // Mock 上声明的请求参数/请求头是「匹配条件」：声明项全部满足才命中，多余的不影响
  const mm = await call('POST', '/api/mocks', { body: { name: 'VERIFY-参数匹配', path: `${P}mock-match`, method: 'GET', responseBody: '{"ok":1}', requestParams: [{ key: 'n', value: '1' }], requestHeaders: [{ key: 'X-V', value: '1' }] } });
  const km = await issue(mm.json?.id);
  const mmGet = (q, h) => rtCall('GET', `/mock${P}mock-match${q}`, { key: km, headers: h });
  const mOk = await mmGet('?n=1&x=9', { 'X-V': '1' });
  const mBadQ = await mmGet('?n=2', { 'X-V': '1' });
  const mBadH = await mmGet('?n=1', { 'X-V': '2' });
  rec('MOCK-09b', '声明的请求参数/请求头作为匹配条件：全满足(含多余参数) 200，任一不符 404', mOk.status === 200 && mBadQ.status === 404 && mBadH.status === 404, `${mOk.status}/${mBadQ.status}/${mBadH.status}`);
  const wrongMethod = await rtCall('GET', rt, { key: ids.mockKey });
  rec('MOCK-10', '密钥有效但不匹配该方法/路径 → 403', wrongMethod.status === 403, brief(wrongMethod));
  const k2 = await issue(ids.mock);
  const rv = await call('DELETE', `/api/runtime-keys/${ids.mock}`);
  const afterRv = await post({ key: k2 });
  rec('MOCK-11', '撤销临时密钥后该密钥 → 401', rv.status === 200 && afterRv.status === 401, `${brief(rv)} / 撤销后 ${afterRv.status}`);
  ids.mockKey = await issue(ids.mock);

  const pp = await call('POST', '/api/mocks', { body: { name: 'VERIFY-路径参数', path: `${P}user/:id`, method: 'GET', responseBody: '{"got":"{{id}}"}' } });
  const kpp = await issue(pp.json?.id);
  const rpp = await rtCall('GET', `/mock${P}user/42`, { key: kpp });
  rec('MOCK-12', '路径参数 :id 渲染', rpp.status === 200 && rpp.json?.got === '42', brief(rpp));

  const bm = await call('PUT', `/api/mocks/${ids.mock}`, { body: { requestBody: '{"a":1,"b":""}', requestParams: [], requestHeaders: [] } });
  const b1 = await post({ key: ids.mockKey, body: { a: 1, b: 'anything', c: 3 } });
  const b2 = await post({ key: ids.mockKey, body: { a: 2 } });
  rec('MOCK-13', '请求体匹配：部分匹配+空串通配 200 / 标量不等 404', bm.status === 200 && b1.status === 200 && b2.status === 404, `匹配 ${b1.status} / 不匹配 ${b2.status} ${b2.text.slice(0, 80)}`);
  await call('PUT', `/api/mocks/${ids.mock}`, { body: { requestBody: '' } });

  const gv = await call('PUT', `/api/groups/${G}/variables`, { body: [{ key: 'envName', value: 'prod' }] });
  const gbad = await call('PUT', `/api/groups/${G}/variables`, { body: { not: 'array' } });
  const gget = await call('GET', `/api/groups/${G}/variables`);
  rec('MOCK-14', '分组变量：PUT 数组 200 / 非数组 400 / GET 回读', gv.status === 200 && gbad.status === 400 && gget.status === 200 && gget.json?.[0]?.value === 'prod', `${gv.status}/${gbad.status}/${gget.status} ${gget.text.slice(0, 80)}`);
  const gm = await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: G, responseBody: '{"env":"#envName","env2":"{{envName}}"}' } });
  const gr = await post({ key: ids.mockKey });
  rec('MOCK-15', '分组变量 #变量 与 {{变量}} 两种语法均生效', gm.status === 200 && gr.json?.env === 'prod' && gr.json?.env2 === 'prod', brief(gr));

  const sc = await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: G, scenarios: [{ name: 'vip', priority: 1, match: { headers: { 'X-User': 'vip' }, params: {} }, status: 200, body: '{"tier":"gold"}' }] } });
  const s1 = await post({ key: ids.mockKey, headers: { 'X-User': 'vip' } });
  const s0 = await post({ key: ids.mockKey });
  rec('MOCK-16', '场景响应：命中请求头条件走场景，否则走默认', sc.status === 200 && s1.json?.tier === 'gold' && s0.json?.env === 'prod', `保存 ${sc.status} / 场景 ${s1.text.slice(0, 60)} / 默认 ${s0.text.slice(0, 60)}`);
  const scBad = await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: G, scenarios: [{ name: 'nocond', priority: 1, match: {}, status: 200, body: '{}' }] } });
  const scNone = await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: G, scenarios: [{ name: 'nomatch', priority: 1, status: 200, body: '{}' }] } });
  rec('MOCK-17', '场景无匹配条件（match 为空 / 缺 match）→ 400「至少要配置一个匹配条件」（不是空指针 500）', scBad.status === 400 && scNone.status === 400 && /至少要配置一个匹配条件/.test(scBad.text), `match:{} ${scBad.status} ${scBad.text.slice(0, 80)} / 缺 match ${scNone.status} ${scNone.text.slice(0, 80)}`);
  // match 只配 headers（没有 params 键）是合法的：能保存，且场景照常命中
  const scHalf = await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: G, scenarios: [{ name: 'only-header', priority: 1, match: { headers: { 'X-User': 'vip' } }, status: 200, body: '{"tier":"gold"}' }] } });
  const h1 = await post({ key: ids.mockKey, headers: { 'X-User': 'vip' } });
  const h0 = await post({ key: ids.mockKey });
  rec('MOCK-17b', '场景 match 只配 headers（缺 params 键）：保存 200，命中请求头走场景、否则走默认', scHalf.status === 200 && h1.json?.tier === 'gold' && h0.json?.env === 'prod', `保存 ${scHalf.status} ${scHalf.text.slice(0, 80)} / 场景 ${h1.text.slice(0, 60)} / 默认 ${h0.text.slice(0, 60)}`);
  await call('PUT', `/api/mocks/${ids.mock}`, { body: { apiGroup: '', scenarios: [] } });

  const st = await call('PUT', `/api/mocks/${ids.mock}`, { body: { isStream: true, streamConfig: { chunkDelay: 20, chunks: ['你好', '世界'] } } });
  const sse = await post({ key: ids.mockKey, headers: { Accept: 'text/event-stream' }, body: { name: 'plain' } });
  const ct = sse.headers.get('content-type') || '';
  rec('MOCK-18', '流式响应：text/event-stream 且分片内容完整、不渲染模板变量', st.status === 200 && sse.status === 200 && ct.includes('text/event-stream') && sse.text.includes('你好') && sse.text.includes('世界') && !sse.text.includes('{{'), `HTTP ${sse.status} ${ct} ${sse.text.slice(0, 80)}`);
  await call('PUT', `/api/mocks/${ids.mock}`, { body: { isStream: false, responseBody: '{"code":0,"msg":"{{name}}"}' } });

  const tg = await call('POST', '/api/mocks', { body: { action: 'toggle', id: ids.mock } });
  const off = await post({ key: ids.mockKey, body: { name: 'off' } });
  const tg2 = await call('POST', '/api/mocks', { body: { action: 'toggle', id: ids.mock } });
  const on = await post({ key: ids.mockKey, body: { name: 'back' } });
  rec('MOCK-20', '启停：停用后运行时 404，恢复后 200', tg.status === 200 && off.status === 404 && tg2.status === 200 && on.status === 200 && on.json?.code === 0, `${tg.status}/${off.status}/${tg2.status}/${on.status}`);

  const spec = { openapi: '3.0.0', info: { title: 'verify', version: '1' }, paths: {} };
  spec.paths[`${P}imp/pets`] = { get: { responses: { '200': { description: 'ok', content: { 'application/json': { example: { a: 1 } } } } } } };
  const imp = await call('POST', '/api/mocks/import-openapi', { body: { content: JSON.stringify(spec), apiGroup: G } });
  const imported = (await call('GET', '/api/mocks')).json?.filter((m) => m.path === `${P}imp/pets`) || [];
  rec('MOCK-21', '导入 OpenAPI 文档建 Mock', ok200(imp) && imported.length === 1, `${brief(imp).slice(0, 160)} / 列表命中 ${imported.length}`);
});

// ---------------------------------------------------------------- D API 接入 + 代理
await section('CLIENT', async () => {
  const src = await call('POST', '/api/mocks', { body: { name: 'VERIFY-上架源', path: `${P}off-src`, method: 'GET', responseBody: '{"src":"mock-v-live"}' } });
  ids.src = src.json?.id;
  const noUrl = await call('POST', '/api/api-client', { body: { name: 'VERIFY-缺URL' } });
  rec('CLIENT-01', '新建 API 接入缺 url → 400', noUrl.status === 400, brief(noUrl));
  const c = await call('POST', '/api/api-client', { body: { name: 'VERIFY-接入', url: `${BASE}/mock${P}off-src`, method: 'GET', apiGroup: G, description: 'verify', requestHeaders: [{ key: 'X-V', value: '1' }] } });
  ids.client = c.json?.id;
  rec('CLIENT-02', '新建 API 接入 201', c.status === 201 && !!ids.client, brief(c));
  const px = await call('POST', '/api/proxy', { body: { url: `${BASE}/mock${P}off-src`, method: 'GET', headers: {} } });
  const pd = px.json?.data && typeof px.json.data === 'object' ? px.json.data : (() => { try { return JSON.parse(px.json?.data); } catch { return null; } })();
  rec('CLIENT-03', '/api/proxy 自调用 Mock（内部令牌免 key）', px.status === 200 && px.json?.status === 200 && pd?.src === 'mock-v-live', brief(px));
  const ssrf = await call('POST', '/api/proxy', { body: { url: 'http://127.0.0.1:9200/', method: 'GET' } });
  rec('CLIENT-04', '/api/proxy 内网地址被 SSRF 拦截 → 4xx', is4xx(ssrf), brief(ssrf));

  const v1 = await call('POST', `/api/api-client/${ids.client}/versions`, { body: { comment: 'v1' } });
  const dup = await call('POST', `/api/api-client/${ids.client}/versions`, { body: { comment: 'dup' } });
  rec('CLIENT-05', '发布版本 v1 200 / 配置未变再发 → 400', v1.status === 200 && dup.status === 400, `${brief(v1)} / ${dup.status}`);
  await call('PUT', `/api/api-client/${ids.client}`, { body: { description: 'v2改动' } });
  const v2 = await call('POST', `/api/api-client/${ids.client}/versions`, { body: { comment: 'v2' } });
  const vl = await call('GET', `/api/api-client/${ids.client}/versions`);
  const latest = findOne(vl.json, (v) => v.latest);
  rec('CLIENT-06', '配置变更后可发 v2，latest 指向 v2', v2.status === 200 && Array.isArray(vl.json) && vl.json.length === 2 && latest?.id === v2.json?.id, `${v2.status} ${vl.text.slice(0, 160)}`);
  const vd = await call('GET', `/api/api-client/${ids.client}/versions/${v1.json?.id}`);
  rec('CLIENT-07', '版本详情含 config 快照', vd.status === 200 && !!vd.json?.config, brief(vd));
  const rs = await call('POST', `/api/api-client/${ids.client}/versions/${v1.json?.id}/restore`);
  rec('CLIENT-08', '恢复到 v1 后描述还原', rs.status === 200 && rs.json?.description === 'verify', brief(rs));
  const dv = await call('DELETE', `/api/api-client/${ids.client}/versions/${v2.json?.id}`);
  rec('CLIENT-09', '删除版本 200', dv.status === 200 && dv.json?.success === true, brief(dv));
});

// ---------------------------------------------------------------- E 编排 + 转发
await section('FWD', async () => {
  const orch = (nodes, edges, sampleData, extra = {}) => ({ orchestration: { nodes, edges }, sampleData, runParams: {}, mode: 'full', ...extra });
  const IN = { id: '__input__', type: 'input', config: {} }, OUT = { id: '__output__', type: 'output', config: {} };
  const link = (...ns) => [IN, ...ns, OUT].slice(0, -1).map((n, i, a) => ({ source: n.id, target: [IN, ...ns, OUT][i + 1].id }));

  const m = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'origin', to: 'src' }] } }, OUT], link({ id: 'm1' }), { origin: 'mock', x: 1 }) });
  rec('FWD-01', '编排 map 节点（full）', m.status === 200 && m.json?.result?.src === 'mock' && m.json?.result?.x === 1, brief(m));
  const f = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'f1', type: 'filter', config: { fields: ['keep'], mode: 'include' } }, OUT], link({ id: 'f1' }), { keep: 1, drop: 2 }) });
  rec('FWD-02', '编排 filter 节点 include', f.status === 200 && f.json?.result?.keep === 1 && f.json?.result?.drop === undefined, brief(f));
  const arr = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'items[].name', to: 'items[].title' }] } }, OUT], link({ id: 'm1' }), { items: [{ name: 'a', price: 2 }, { name: 'b', price: 1 }] }) });
  const it = arr.json?.result?.items;
  rec('FWD-03', '数组项映射 items[].name → items[].title', arr.status === 200 && Array.isArray(it) && it[0]?.title === 'a' && it[1]?.title === 'b' && it[0]?.name === undefined, brief(arr));
  const idx = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'items[0].name', to: 'first' }] } }, OUT], link({ id: 'm1' }), { items: [{ name: 'a' }, { name: 'b' }] }) });
  rec('FWD-04', '下标路径 items[0].name 取值', idx.status === 200 && idx.json?.result?.first === 'a', brief(idx));
  const nested = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'data.user.name', to: 'who' }] } }, OUT], link({ id: 'm1' }), { data: { user: { name: 'neo' } } }) });
  rec('FWD-05', '嵌套路径 data.user.name 取值', nested.status === 200 && nested.json?.result?.who === 'neo', brief(nested));
  const cp = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'c1', type: 'compute', config: { computations: [{ field: 'total', expression: '{{price}} * 2' }] } }, OUT], link({ id: 'c1' }), { price: 21 }) });
  rec('FWD-06', '编排 compute 表达式', cp.status === 200 && cp.json?.result?.total === 42, brief(cp));
  const cpArr = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'c1', type: 'compute', config: { computations: [{ field: 'data[].discountPrice', expression: '{{amount}} * 0.9' }] } }, OUT], link({ id: 'c1' }), { data: [{ amount: 100, name: 'x' }, { amount: 50, name: 'y' }] }) });
  rec('FWD-07', 'compute 数组项字段 data[].discountPrice', cpArr.status === 200 && cpArr.json?.result?.data?.[0]?.discountPrice === 90 && cpArr.json?.result?.data?.[1]?.discountPrice === 45, brief(cpArr));
  const so = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 's1', type: 'sort', config: { arrayPath: 'data', sortField: 'price', order: 'desc', limit: 2 } }, OUT], link({ id: 's1' }), { data: [{ price: 1 }, { price: 9 }, { price: 5 }] }) });
  rec('FWD-08', '编排 sort 节点（desc + limit）', so.status === 200 && so.json?.result?.data?.map((x) => x.price).join(',') === '9,5', brief(so));
  const single = await call('POST', '/api/forwards/orchestrate', { body: { ...orch([{ id: 'm1', type: 'map', config: { mappings: [{ from: 'origin', to: 'src' }] } }], [], { origin: 'mock' }), mode: 'single', nodeId: 'm1' } });
  rec('FWD-09', '单节点调试 mode=single', single.status === 200 && single.json?.result?.src === 'mock' && single.json?.nodeId === 'm1', brief(single));
  const ssrf = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, { id: 'h1', type: 'fetch', config: { sourceType: 'http', url: 'http://127.0.0.1:9200/' } }, OUT], link({ id: 'h1' }), {}) });
  rec('FWD-10', 'fetch 节点访问内网被 SSRF 拦截 → 4xx', is4xx(ssrf), brief(ssrf));

  const mk = async (path, body, extra = {}) => (await call('POST', '/api/mocks', { body: { name: 'VERIFY-' + path, path, method: 'POST', responseBody: JSON.stringify(body), ...extra } })).json?.id;
  // 目标 Mock 用场景按入参 n 区分响应，用来验证编排是否真把入参传到了目标
  const scen = (n, word, priority) => ({ name: word, priority, match: { headers: {}, params: { n } }, status: 200, body: JSON.stringify({ origin: 'mock', n: word }) });
  ids.tFwd = await mk(`${P}fwd-target`, { origin: 'mock', n: 'none' }, { scenarios: [scen('1', 'one', 1), scen('7', 'seven', 2), scen('9', 'nine', 3)] });
  ids.tA = await mk(`${P}join-a`, [{ id: 1, n: 'x' }, { id: 2, n: 'y' }]);
  ids.tB = await mk(`${P}join-b`, [{ id: 2, tag: 't2' }]);
  const fetchNode = (id, targetId, key) => ({ id, type: 'fetch', config: { sourceType: 'mock', targetId, outputKey: key } });
  const join = await call('POST', '/api/forwards/orchestrate', { body: orch([IN, fetchNode('fa', ids.tA, 'a'), fetchNode('fb', ids.tB, 'b'), { id: 'j', type: 'join', config: { left: '$source.a', right: '$source.b', leftKey: 'id', rightKey: 'id', as: 'detail' } }, OUT], [{ source: '__input__', target: 'fa' }, { source: 'fa', target: 'fb' }, { source: 'fb', target: 'j' }, { source: 'j', target: '__output__' }], {}) });
  const jr = join.json?.result;
  rec('FWD-11', 'fetch 取数(Mock 目标) + join 节点左关联', join.status === 200 && Array.isArray(jr) && jr.length === 2 && JSON.stringify(jr).includes('t2') && JSON.stringify(jr).includes('"x"'), brief(join).slice(0, 300));

  const noTarget = await call('POST', '/api/forwards', { body: { name: 'VERIFY-缺target', path: `${P}fwd-x`, method: 'POST' } });
  rec('FWD-12', '新建编排缺目标 → 400', noTarget.status === 400, brief(noTarget));
  const c = await call('POST', '/api/forwards', { body: { name: 'VERIFY-编排', path: `${P}fwd-tc`, method: 'POST', targetType: 'mock', targetId: ids.tFwd, customParams: [{ key: 'n', type: 'string', defaultValue: '1' }], paramBindings: [{ customParamKey: 'n', targetParamKey: 'n', targetLocation: 'query' }] } });
  ids.fwd = c.json?.id;
  rec('FWD-13', '新建编排 201', c.status === 201 && !!ids.fwd, brief(c));
  const dup = await call('POST', '/api/forwards', { body: { name: 'VERIFY-重复', path: `${P}fwd-tc`, method: 'POST', targetType: 'mock', targetId: ids.tFwd } });
  rec('FWD-14', '重复 path → 400', dup.status === 400, brief(dup));
  const three = await call('POST', '/api/forwards', { body: { name: 'VERIFY-三fetch', path: `${P}fwd-3fetch`, method: 'POST', targetType: 'mock', targetId: ids.tFwd, orchestration: { nodes: [fetchNode('f1', ids.tFwd, 'a'), fetchNode('f2', ids.tFwd, 'b'), fetchNode('f3', ids.tFwd, 'c'), OUT], edges: [] } } });
  rec('FWD-15', 'fetch 节点超过 2 个 → 400', three.status === 400, brief(three));
  const k = await call('POST', '/api/runtime-keys', { body: { kind: 'forward', apiId: ids.fwd } });
  ids.fwdKey = k.json?.key;
  const fw = `/api-forward${P}fwd-tc`;
  const noKey = await rtCall('POST', fw, { body: {} });
  const rt = await rtCall('POST', fw, { key: ids.fwdKey, body: {} });
  // 编排发给目标的是「目标自身声明的参数 + 参数绑定」；入参要到达目标必须配 paramBindings（customParams 的默认值只用于调试表单预填）
  rec('FWD-16', '运行时 /api-forward：缺 key 401 / 带 key 转发到目标（返回目标默认响应）', noKey.status === 401 && rt.status === 200 && rt.json?.origin === 'mock' && rt.json?.n === 'none', `缺key ${noKey.status} / ${brief(rt)}`);
  const rt9 = await rtCall('POST', fw, { key: ids.fwdKey, body: { n: '9' } });
  const rt7 = await rtCall('POST', `${fw}?n=7`, { key: ids.fwdKey, body: {} });
  rec('FWD-16b', '入参经参数绑定传到目标：请求体 n=9 / 查询串 n=7', rt9.status === 200 && rt9.json?.n === 'nine' && rt7.status === 200 && rt7.json?.n === 'seven', `${brief(rt9)} / ${brief(rt7)}`);
  const ex = await call('POST', '/api/forwards/execute', { body: { forwardConfig: (await call('GET', `/api/forwards/${ids.fwd}`)).json, runParams: { n: '7' } } });
  rec('FWD-17', 'POST /api/forwards/execute 调试执行（入参透传到目标）', ex.status === 200 && ex.json?.status === 200 && ex.json?.data?.n === 'seven', brief(ex).slice(0, 220));

  const withOrch = await call('POST', '/api/forwards', { body: { name: 'VERIFY-编排链', path: `${P}fwd-orch`, method: 'POST', targetType: 'mock', targetId: ids.tFwd, orchestration: { nodes: [IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'origin', to: 'src' }] } }, { id: 'c1', type: 'compute', config: { computations: [{ field: 'double', expression: '{{len}} * 2' }] } }, OUT], edges: [{ source: '__input__', target: 'm1' }, { source: 'm1', target: 'c1' }, { source: 'c1', target: '__output__' }] } } });
  ids.fwdOrch = withOrch.json?.id;
  await call('PUT', `/api/mocks/${ids.tFwd}`, { body: { responseBody: '{"origin":"mock","len":21}' } });
  const ko = await call('POST', '/api/runtime-keys', { body: { kind: 'forward', apiId: ids.fwdOrch } });
  const ro = await rtCall('POST', `/api-forward${P}fwd-orch`, { key: ko.json?.key, body: {} });
  await call('PUT', `/api/mocks/${ids.tFwd}`, { body: { responseBody: '{"origin":"mock","n":"none"}' } });
  rec('FWD-18', '运行时按编排执行（map + compute）', withOrch.status === 201 && ro.status === 200 && ro.json?.src === 'mock' && ro.json?.double === 42, brief(ro));

  // 编排版本：用独立编排。v1 后编排未变不能再发；改动编排后发 v2 并生效
  const verBody = (to) => ({ name: 'VERIFY-编排版本', path: `${P}fwd-ver`, method: 'POST', targetType: 'mock', targetId: ids.tFwd, orchestration: { nodes: [IN, { id: 'm1', type: 'map', config: { mappings: [{ from: 'origin', to }] } }, OUT], edges: [{ source: '__input__', target: 'm1' }, { source: 'm1', target: '__output__' }] } });
  const fv = await call('POST', '/api/forwards', { body: verBody('src') });
  ids.fwdVer = fv.json?.id;
  const v1 = await call('POST', `/api/forwards/${ids.fwdVer}/versions`, { body: { comment: 'v1' } });
  const same = await call('POST', `/api/forwards/${ids.fwdVer}/versions`, { body: { comment: 'dup' } });
  const upd = await call('PUT', `/api/forwards/${ids.fwdVer}`, { body: verBody('src2') });
  const v2 = await call('POST', `/api/forwards/${ids.fwdVer}/versions`, { body: { comment: 'v2' } });
  const vl = await call('GET', `/api/forwards/${ids.fwdVer}/versions`);
  const activeV2 = findOne(vl.json, (x) => x.id === v2.json?.id)?.active === true;
  rec('FWD-19', '编排版本：发 v1；编排未变再发 → 400；改动后发 v2 且 v2 生效', v1.status === 200 && same.status === 400 && upd.status === 200 && v2.status === 200 && activeV2, `v1 ${v1.status} / 重复 ${same.status} / 改编排 ${upd.status} / v2 ${v2.status} / v2生效 ${activeV2}`);
  const delActive = await call('DELETE', `/api/forwards/${ids.fwdVer}/versions/${v2.json?.id}`);
  const act = await call('POST', `/api/forwards/${ids.fwdVer}/versions/${v1.json?.id}/activate`);
  const del2 = await call('DELETE', `/api/forwards/${ids.fwdVer}/versions/${v2.json?.id}`);
  const cur = await call('GET', `/api/forwards/${ids.fwdVer}`);
  const rst = await call('POST', `/api/forwards/${ids.fwdVer}/versions/${v1.json?.id}/restore`);
  const afterRst = (await call('GET', `/api/forwards/${ids.fwdVer}`)).json;
  // currentOrchestrationVersion 存的是版本号（不是版本 id）
  rec('FWD-20', '生效版本不可删(400)；切换生效指针后可删；restore 把版本编排写回编辑区', delActive.status === 400 && act.status === 200 && del2.status === 200 && cur.json?.currentOrchestrationVersion === v1.json?.version && rst.status === 200 && afterRst?.orchestration?.nodes?.[1]?.config?.mappings?.[0]?.to === 'src', `删生效 ${delActive.status} / 切换 ${act.status} / 删v2 ${del2.status} current=v${cur.json?.currentOrchestrationVersion} / restore ${rst.status}`);
  const vd = await call('GET', `/api/forwards/${ids.fwdVer}/versions/${v1.json?.id}`);
  rec('FWD-21', '编排版本详情含 config 快照', vd.status === 200 && !!vd.json?.config, brief(vd).slice(0, 120));
  const fwdV1 = await call('POST', `/api/forwards/${ids.fwd}/versions`, { body: { comment: 'v1' } });
  rec('FWD-22', '基础编排发布 v1（供正式接口上架冻结）', fwdV1.status === 200, brief(fwdV1));

  const ai = await call('POST', '/api/forwards/ai-chat', { body: { message: '查一下', config: { targetType: 'mock' } } });
  rec('FWD-23', 'forwards/ai-chat 缺 selectedModel → 400 并提示先选模型（不是空指针 500）', ai.status === 400 && /请先在模型管理中配置并选择可用模型/.test(ai.text), brief(ai));
});

// ---------------------------------------------------------------- F 数据库实例 + DB API
await section('DB', async () => {
  const bad = await call('POST', '/api/database-instances', { body: { name: 'VERIFY-坏地址', type: 'mysql', host: '127.0.0.1', database: 'x', username: 'u', connectionUri: 'not-a-jdbc-url' } });
  rec('DB-01', '新建实例非法 JDBC 地址 → 400', bad.status === 400, brief(bad));
  const val = await call('POST', '/api/database-instances/validate', { body: { name: 'VERIFY-连通', type: 'mysql', connectionUri: `jdbc:mysql://127.0.0.1:3306/${VERIFY_DB}`, username: 'root', password: 'root' } });
  rec('DB-02', '实例连通性 validate：200 且提示连接验证通过（口令在签名里以掩码出现）', val.status === 200 && /连接验证通过/.test(val.text) && !val.text.includes('"password":"root"'), brief(val).slice(0, 160));
  const c = await call('POST', '/api/database-instances', { body: { name: 'VERIFY MySQL', type: 'mysql', host: '127.0.0.1', port: 3306, database: VERIFY_DB, username: 'root', password: 'root', connectionUri: `jdbc:mysql://127.0.0.1:3306/${VERIFY_DB}` } });
  ids.mysql = c.json?.id;
  rec('DB-03', '新建 MySQL 实例 201', c.status === 201 && !!ids.mysql, brief(c));
  const list = await call('GET', '/api/database-instances');
  const me = findOne(list.json, (x) => x.id === ids.mysql);
  const leaked = /"password":"root"|:root@|password=root/.test(list.text);
  rec('DB-04', '实例凭据响应掩码（口令不回明文，连接地址以 display 字段展示）', !!me && !leaked && String(me.connectionUriDisplay || me.connectionUri || '').includes(VERIFY_DB), `leaked=${leaked} ${JSON.stringify(me).slice(0, 240)}`);
  const sch = await call('GET', `/api/database-instances/${ids.mysql}/schema`);
  rec('DB-05', '实例 schema 读取 200', sch.status === 200 && /mock_apis/.test(sch.text), brief(sch).slice(0, 200));
  // 同属主键+外键的列曾被 information_schema 关联查成两行（表结构浏览出现重复列）
  const cols = sch.json?.collections || [];
  const dupCols = cols.filter((t) => new Set(t.columns.map((c) => c.name)).size !== t.columns.length).map((t) => t.name);
  const ref = cols.find((t) => t.name === 'api_contract_versions')?.columns?.find((c) => c.name === 'contract_id');
  rec('DB-05b', 'MySQL 结构浏览：无重复列；主键+外键的列保留外键引用', dupCols.length === 0 && ref?.isPrimary === true && ref?.referencesTable === 'api_contracts', `重复列的表 ${dupCols.join(',') || '无'} / api_contract_versions.contract_id ${JSON.stringify(ref)}`);
  const q = await call('POST', `/api/database-instances/${ids.mysql}/query`, { body: { query: 'SELECT 41+1 AS v' } });
  rec('DB-06', '实例 SQL 查询 42', q.status === 200 && /42/.test(q.text), brief(q));
  const pv = await call('POST', `/api/database-instances/${ids.mysql}/preview`, { body: { name: 'mock_apis' } });
  rec('DB-07', '实例表预览 200', pv.status === 200, brief(pv).slice(0, 160));
  const mm = await call('PUT', `/api/database-instances/${ids.mysql}/metric-mappings`, { body: { mappings: [] } });
  const mmg = await call('GET', `/api/database-instances/${ids.mysql}/metric-mappings`);
  const smBad = await call('PUT', `/api/database-instances/${ids.mysql}/semantic-model`, { body: { semanticModel: 'not-object' } });
  rec('DB-08', '指标映射 PUT/GET 200；语义模型非法入参 4xx', mm.status === 200 && mmg.status === 200 && is4xx(smBad), `${mm.status}/${mmg.status}/${smBad.status} ${smBad.text.slice(0, 80)}`);
  const blocked = await call('POST', `/api/database-instances/${ids.mysql}/query`, { body: { query: 'DELETE FROM mock_apis' } });
  rec('DB-09', '实例查询拒绝写语句 → 4xx', is4xx(blocked), brief(blocked));

  const noSrc = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-无源', path: `${P}nosrc`, method: 'GET', sqlTemplate: 'SELECT 1' } });
  const badMethod = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-PUT', path: `${P}db-put`, method: 'PUT', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT 1' } });
  const noSlash = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-路径', path: 'nodash', method: 'GET', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT 1' } });
  rec('DB-10', 'DB API 校验：无数据源/PUT 方法/路径缺斜杠 → 400', noSrc.status === 400 && badMethod.status === 400 && noSlash.status === 400, `${noSrc.status}/${badMethod.status}/${noSlash.status}`);
  const d = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-DB', path: `${P}db-tc`, method: 'GET', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT {{n}} AS v', customParams: [{ key: 'n', type: 'integer', defaultValue: '1' }] } });
  ids.db = d.json?.id;
  rec('DB-11', '新建 DB API 201', d.status === 201 && !!ids.db, brief(d));
  const dup = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-重复', path: `${P}db-tc`, method: 'GET', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT 1' } });
  rec('DB-12', '重复 path → 400', dup.status === 400, brief(dup));
  const k = await call('POST', '/api/runtime-keys', { body: { kind: 'db-api', apiId: ids.db } });
  ids.dbKey = k.json?.key;
  const dq = `/db-api${P}db-tc`;
  const noKey = await rtCall('GET', `${dq}?n=5`);
  const rt = await rtCall('GET', `${dq}?n=5`, { key: ids.dbKey });
  rec('DB-13', '运行时 /db-api：缺 key 401 / 带 key 返回参数化查询结果', noKey.status === 401 && rt.status === 200 && rt.json?.data?.[0]?.v === 5, `缺key ${noKey.status} / ${brief(rt)}`);
  const inj = await rtCall('GET', `${dq}?n=1%20UNION%20SELECT%20password%20FROM%20users`, { key: ids.dbKey });
  rec('DB-14', '整型参数非法输入被拒 → 4xx', is4xx(inj), brief(inj));
  const detail = (await call('GET', `/api/db-apis/${ids.db}`)).json;
  const ex = await call('POST', '/api/db-apis/execute', { body: { config: detail, runParams: { n: 7 } } });
  rec('DB-15', 'POST /api/db-apis/execute 调试执行', ex.status === 200 && (ex.json?.rows?.[0]?.v === 7 || ex.json?.data?.[0]?.v === 7), brief(ex));
  // 只读护栏在执行环节：保存写语句不拦，执行必须拦且不得改数据
  const rows0 = mysql('SELECT COUNT(*) FROM mock_apis');
  const wr = await call('PUT', `/api/db-apis/${ids.db}`, { body: { sqlTemplate: 'DELETE FROM mock_apis' } });
  const wrRun = await rtCall('GET', dq, { key: ids.dbKey });
  const wrDbg = await call('POST', '/api/db-apis/execute', { body: { config: (await call('GET', `/api/db-apis/${ids.db}`)).json, runParams: {} } });
  const rows1 = mysql('SELECT COUNT(*) FROM mock_apis');
  const back = await call('PUT', `/api/db-apis/${ids.db}`, { body: { sqlTemplate: 'SELECT {{n}} AS v' } });
  rec('DB-16', 'DB API 写语句：保存放行，执行时（运行时+调试）被只读护栏拦为 4xx，表数据不变', wr.status === 200 && is4xx(wrRun) && is4xx(wrDbg) && rows0 === rows1 && back.status === 200, `保存 ${wr.status} / 运行时 ${wrRun.status} ${wrRun.text.slice(0, 70)} / 调试 ${wrDbg.status} ${wrDbg.text.slice(0, 70)} / 行数 ${rows0}→${rows1} / 还原 ${back.status}`);

  redis('SET', 'verify:k1', 'hello');
  const rd = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-Redis取数', path: `${P}db-redis`, method: 'GET', databaseInstanceId: ids.redis, sqlTemplate: 'MGET verify:k1' } });
  ids.dbRedis = rd.json?.id;
  const kr = await call('POST', '/api/runtime-keys', { body: { kind: 'db-api', apiId: ids.dbRedis } });
  const rr = await rtCall('GET', `/db-api${P}db-redis`, { key: kr.json?.key });
  rec('DB-17', 'Redis 实例取数（播种的 platform-redis）', rd.status === 201 && rr.status === 200 && rr.text.includes('hello'), `${rd.status} ${brief(rr)}`);
  const size0 = redis('DBSIZE');
  const rw = await call('PUT', `/api/db-apis/${ids.dbRedis}`, { body: { sqlTemplate: 'FLUSHALL' } });
  const rwRun = await rtCall('GET', `/db-api${P}db-redis`, { key: kr.json?.key });
  const size1 = redis('DBSIZE');
  const rback = await call('PUT', `/api/db-apis/${ids.dbRedis}`, { body: { sqlTemplate: 'MGET verify:k1' } });
  rec('DB-18', 'Redis 危险命令：保存放行，执行时被只读白名单拦为 4xx，键数不变', rw.status === 200 && is4xx(rwRun) && size0 === size1 && rback.status === 200, `保存 ${rw.status} / 执行 ${rwRun.status} ${rwRun.text.slice(0, 70)} / DBSIZE ${size0}→${size1} / 还原 ${rback.status}`);

  const wq = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-DB白名单', path: `${P}db-wl`, method: 'GET', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT COUNT(*) AS v FROM mock_apis' } });
  ids.dbWl = wq.json?.id;
  const kw = await call('POST', '/api/runtime-keys', { body: { kind: 'db-api', apiId: ids.dbWl } });
  const wqPath = `/db-api${P}db-wl`;
  const before = await rtCall('GET', wqPath, { key: kw.json?.key });
  const wl = await call('PUT', `/api/database-instances/${ids.mysql}/enabled-tables`, { body: { tables: ['flyway_schema_history'] } });
  const wlHit = await rtCall('GET', wqPath, { key: kw.json?.key });
  const wlClear = await call('PUT', `/api/database-instances/${ids.mysql}/enabled-tables`, { body: { tables: [] } });
  const afterWl = await rtCall('GET', wqPath, { key: kw.json?.key });
  rec('DB-19', '开放表白名单：未在白名单的表被拦，清空白名单后恢复', before.status === 200 && wl.status === 200 && wlHit.status !== 200 && wlClear.status === 200 && afterWl.status === 200, `初始 ${before.status} / 设置 ${wl.status} / 拦截 ${wlHit.status} ${wlHit.text.slice(0, 80)} / 清空 ${wlClear.status} / 恢复 ${afterWl.status}`);

  const v1 = await call('POST', `/api/db-apis/${ids.db}/versions`, { body: { comment: 'v1' } });
  const dupV = await call('POST', `/api/db-apis/${ids.db}/versions`, { body: { comment: 'dup' } });
  const vdetail = await call('GET', `/api/db-apis/${ids.db}/versions/${v1.json?.id}`);
  rec('DB-20', 'DB API 发布版本 v1 200 / 配置未变再发 → 400 / 版本详情含快照', v1.status === 200 && dupV.status === 400 && vdetail.status === 200 && !!vdetail.json?.config, `${v1.status}/${dupV.status}/${vdetail.status}`);
  const badType = await call('GET', `/api/db-apis/${ids.db}/versions/undefined`);
  rec('READ-Q3', '路径参数类型不匹配（/versions/undefined）→ 400', badType.status === 400 && /的值不合法/.test(badType.text), brief(badType));
  const ai = await call('POST', '/api/db-apis/ai-chat', { body: { message: '查一下', config: detail } });
  rec('DB-21', 'db-apis/ai-chat 缺 selectedModel → 400 并提示先选模型（不是空指针 500）', ai.status === 400 && /请先在模型管理中配置并选择可用模型/.test(ai.text), brief(ai));
});

// ---------------------------------------------------------------- G 正式接口 + 项目应用 + 调用日志(ES)
await section('OFFICIAL', async () => {
  const off = await call('POST', '/api/official-apis', { body: { sourceType: 'mock', sourceId: ids.src, comment: 'verify 首次' } });
  ids.off = off.json?.id;
  rec('OFF-01', '上架 Mock 源接口 200，对外路径 /open' + `${P}off-src`, off.status === 200 && off.json?.externalPath === `/open${P}off-src` && off.json?.currentVersion === 1, brief(off));
  const op = `/open${P}off-src`;
  const noKey = await rtCall('GET', op);
  rec('OFF-02', '/open 缺 api-forge-key → 401', noKey.status === 401, brief(noKey));
  const app = await call('POST', '/api/project-apps', { body: { name: 'VERIFY-项目应用', description: 'verify' } });
  ids.app = app.json?.id; ids.appKey = app.json?.apiKey;
  rec('OFF-03', '创建项目应用 200 并签发永久密钥（明文只在创建响应里出现一次）', app.status === 200 && !!ids.app && !!ids.appKey && /^[A-Za-z0-9_-]+$/.test(ids.appKey), `HTTP ${app.status} key=${ids.appKey ? '已签发' : '缺失'}`);
  if (!ids.appKey) throw new Error('项目应用密钥缺失，后续 /open 用例无法进行');
  const appList = await call('GET', '/api/project-apps');
  const masked = String(findOne(appList.json, (x) => x.id === ids.app)?.key || '');
  rec('OFF-03b', '列表里的密钥是掩码，不回明文', appList.status === 200 && masked.includes('•') && !appList.text.includes(ids.appKey), `key=${masked}`);
  const tempKey = await rtCall('GET', op, { key: ids.mockKey });
  rec('OFF-04', '12h 临时密钥不能访问 /open → 401/403', tempKey.status === 401 || tempKey.status === 403, brief(tempKey));
  const unbound = await rtCall('GET', op, { key: ids.appKey });
  const bind = await call('POST', `/api/project-apps/${ids.app}/apis`, { body: { officialApiId: ids.off, qps: 50 } });
  const hit = await rtCall('GET', op, { key: ids.appKey });
  rec('OFF-05', '绑定前不可调用；绑定后 /open 返回快照渲染', unbound.status !== 200 && bind.status === 200 && hit.status === 200 && hit.json?.src === 'mock-v-live', `绑定前 ${unbound.status} ${unbound.text.slice(0, 60)} / 绑定 ${bind.status} / ${brief(hit)}`);
  await call('PUT', `/api/mocks/${ids.src}`, { body: { responseBody: '{"src":"changed-live"}' } });
  const frozen = await rtCall('GET', op, { key: ids.appKey });
  rec('OFF-06', '源接口修改不影响已上架版本（按快照执行）', frozen.status === 200 && frozen.json?.src === 'mock-v-live', brief(frozen));
  const v2 = await call('POST', '/api/official-apis', { body: { sourceType: 'mock', sourceId: ids.src, comment: 'verify v2' } });
  const after = await rtCall('GET', op, { key: ids.appKey });
  rec('OFF-07', '再次上架产生 v2 并生效', v2.status === 200 && v2.json?.currentVersion === 2 && after.json?.src === 'changed-live', `${brief(v2)} / ${brief(after)}`);
  const same = await call('POST', '/api/official-apis', { body: { sourceType: 'mock', sourceId: ids.src, comment: 'verify same' } });
  rec('OFF-08', '配置与最新版本一致时不产生新版本', same.status === 200 && same.json?.currentVersion === 2, brief(same));
  const vl = await call('GET', `/api/official-apis/${ids.off}/versions`);
  const v1 = findOne(vl.json, (x) => x.version === 1);
  const rb = await call('POST', `/api/official-apis/${ids.off}/versions/${v1?.id}/rollback`, { body: {} });
  const rolled = await rtCall('GET', op, { key: ids.appKey });
  const vl2 = await call('GET', `/api/official-apis/${ids.off}/versions`);
  const active1 = findOne(vl2.json, (x) => x.version === 1)?.active === true;
  rec('OFF-09', '回退到 v1：切指针不产生新版本，调用恢复旧快照', rb.status === 200 && rolled.json?.src === 'mock-v-live' && active1 && vl2.json?.length === 2, `${rb.status} ${brief(rolled)} versions=${vl2.json?.length}`);
  const vd = await call('GET', `/api/official-apis/${ids.off}/versions/${v1?.id}`);
  rec('OFF-10', '正式接口版本详情含 config 快照', vd.status === 200 && !!vd.json?.config, `${vd.status}`);
  const tg = await call('POST', `/api/official-apis/${ids.off}/toggle`, { body: {} });
  const down = await rtCall('GET', op, { key: ids.appKey });
  const tg2 = await call('POST', `/api/official-apis/${ids.off}/toggle`, { body: {} });
  const up = await rtCall('GET', op, { key: ids.appKey });
  rec('OFF-11', '下架后 /open 404；重新上架恢复', tg.status === 200 && down.status === 404 && tg2.status === 200 && up.status === 200, `${tg.status}/${down.status}/${tg2.status}/${up.status}`);
  const noMatch = await rtCall('GET', `/open${P}no-such`, { key: ids.appKey });
  rec('OFF-12', '密钥有效但路径未绑定到该项目 → 403「无权访问该接口」', noMatch.status === 403, brief(noMatch));
  const rtCross = await rtCall('GET', `/mock${P}off-src`, { key: ids.appKey });
  rec('OFF-13', '项目密钥不能访问 /mock 运行时', rtCross.status === 401 || rtCross.status === 403, brief(rtCross));

  const dbsrc = await call('POST', '/api/db-apis', { body: { name: 'VERIFY-DB上架源', path: `${P}off-dbsrc`, method: 'GET', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT {{n}} AS v', customParams: [{ key: 'n', type: 'integer', defaultValue: '1' }] } });
  ids.dbsrc = dbsrc.json?.id;
  const dbNoVer = await call('POST', '/api/official-apis', { body: { sourceType: 'db-api', sourceId: ids.dbsrc, comment: 'verify-db' } });
  await call('POST', `/api/db-apis/${ids.dbsrc}/versions`, { body: { comment: 'v1' } });
  const offDb = await call('POST', '/api/official-apis', { body: { sourceType: 'db-api', sourceId: ids.dbsrc, comment: 'verify-db' } });
  ids.offDb = offDb.json?.id;
  const bindDb = await call('POST', `/api/project-apps/${ids.app}/apis`, { body: { officialApiId: ids.offDb, qps: 5 } });
  const callDb = await rtCall('GET', `/open${P}off-dbsrc?n=3`, { key: ids.appKey });
  rec('OFF-14', '上架 DB API 源：未发版本被拒(400)，发 v1 后可上架并调用', dbNoVer.status === 400 && offDb.status === 200 && bindDb.status === 200 && callDb.status === 200 && callDb.json?.data?.[0]?.v === 3, `未发版本 ${dbNoVer.status} ${dbNoVer.text.slice(0, 60)} / 上架 ${offDb.status} ${offDb.text.slice(0, 80)} / ${brief(callDb)}`);
  const fwdOff = await call('POST', '/api/official-apis', { body: { sourceType: 'forward', sourceId: ids.fwd, comment: 'verify-fwd' } });
  ids.offFwd = fwdOff.json?.id;
  const bindFwd = await call('POST', `/api/project-apps/${ids.app}/apis`, { body: { officialApiId: ids.offFwd } });
  const callFwd = await rtCall('POST', `/open${P}fwd-tc`, { key: ids.appKey, body: {} });
  rec('OFF-15', '上架编排源并调用（返回上游响应）', fwdOff.status === 200 && bindFwd.status === 200 && callFwd.status === 200 && callFwd.json?.origin === 'mock', `${fwdOff.status} ${fwdOff.text.slice(0, 80)} / ${brief(callFwd)}`);
  const clOff = await call('POST', '/api/official-apis', { body: { sourceType: 'api-client', sourceId: ids.client, comment: 'verify-client' } });
  ids.offClient = clOff.json?.id;
  const bindClient = await call('POST', `/api/project-apps/${ids.app}/apis`, { body: { officialApiId: ids.offClient } });
  const callClient = await rtCall('GET', `/open${P}verify-none`, { key: ids.appKey });
  const clientPath = (findOne((await call('GET', '/api/official-apis')).json, (x) => x.id === ids.offClient)?.externalPath) || '';
  const callClient2 = clientPath ? await rtCall('GET', clientPath, { key: ids.appKey }) : { status: 0, text: '无 externalPath' };
  rec('OFF-15b', '上架 API 接入源并调用（自调用 Mock）', clOff.status === 200 && bindClient.status === 200 && callClient2.status === 200 && /mock-v-live|changed-live/.test(callClient2.text), `${clOff.status} ${clOff.text.slice(0, 90)} / 绑定 ${bindClient.status} / ${callClient2.status} ${callClient2.text.slice(0, 90)}`);
  const tempOff = await call('POST', '/api/runtime-keys', { body: { kind: 'official', apiId: ids.off } });
  const withTemp = await rtCall('GET', op, { key: tempOff.json?.key });
  rec('OFF-16', 'kind=official 12h 临时密钥可调 /open', tempOff.status === 200 && withTemp.status === 200, `${tempOff.status} / ${withTemp.status}`);

  const pg = await call('GET', `/api/project-apps/${ids.app}`);
  const quota = await call('PUT', `/api/project-apps/${ids.app}/apis/${ids.off}`, { body: { qps: 20 } });
  const usage = await call('GET', `/api/project-apps/${ids.app}/usage`);
  rec('OFF-17', '项目详情/配额写入/用量查询 200', pg.status === 200 && quota.status === 200 && usage.status === 200, `${pg.status}/${quota.status}/${usage.status} ${usage.text.slice(0, 120)}`);
  const rot = await call('POST', `/api/project-apps/${ids.app}/rotate-key`, { body: {} });
  const oldKey = await rtCall('GET', op, { key: ids.appKey });
  const newKeyVal = rot.json?.apiKey;
  const newKey = newKeyVal ? await rtCall('GET', op, { key: newKeyVal }) : { status: 0, text: 'rotate 未返回 apiKey' };
  rec('OFF-18', '重置密钥：旧密钥 401，新密钥 200', rot.status === 200 && oldKey.status === 401 && newKey.status === 200, `${rot.status}/旧 ${oldKey.status}/新 ${newKey.status} ${newKey.text.slice(0, 60)}`);
  ids.appKey = newKeyVal || ids.appKey;
  const pOff = await call('POST', `/api/project-apps/${ids.app}/toggle`, { body: {} });
  const disabled = await rtCall('GET', op, { key: ids.appKey });
  const pOn = await call('POST', `/api/project-apps/${ids.app}/toggle`, { body: {} });
  const reOn = await rtCall('GET', op, { key: ids.appKey });
  rec('OFF-19', '停用项目后密钥 401「已停用」；恢复后可用', pOff.status === 200 && disabled.status === 401 && /停用/.test(disabled.text) && pOn.status === 200 && reOn.status === 200, `${pOff.status}/${disabled.status} ${disabled.text.slice(0, 60)}/${pOn.status}/${reOn.status}`);
  const pubEdit = await call('PUT', `/api/project-apps/${ids.app}`, { body: { name: 'VERIFY-项目应用-改', description: 'verify2' } });
  rec('OFF-20', '编辑项目名称说明 200', pubEdit.status === 200 && pubEdit.json?.name === 'VERIFY-项目应用-改', brief(pubEdit));

  // 调用日志（ES 异步写入）
  let logs = null;
  for (let i = 0; i < 10; i++) { await sleep(1500); logs = await call('GET', `/api/official-call-logs?officialApiId=${ids.off}&page=1&size=50`); if ((logs.json?.total ?? 0) >= 6) break; }
  const item = logs.json?.items?.[0];
  rec('LOG-01', '调用日志写入 ES：按接口查询 total≥6，含 spans', (logs.json?.total ?? 0) >= 6 && Array.isArray(item?.spans) && item?.spanCount >= 1, brief(logs).slice(0, 260));
  const st = await call('GET', '/api/official-call-logs/status');
  rec('LOG-02', 'ES 采集状态 connected 且无写入失败', st.status === 200 && st.json?.connected === true && st.json?.enabled === true && (st.json?.failedWrites ?? 0) === 0, brief(st));
  const byProject = await call('GET', `/api/official-call-logs?projectAppId=${ids.app}&page=1&size=100`);
  const fails = await call('GET', `/api/official-call-logs?officialApiId=${ids.off}&status=failure&page=1&size=100`);
  const byWord = await call('GET', `/api/official-call-logs?keyword=${encodeURIComponent('off-src')}&page=1&size=100`);
  const from = encodeURIComponent(new Date(Date.now() - 3600_000).toISOString());
  const to = encodeURIComponent(new Date(Date.now() + 3600_000).toISOString());
  const ranged = await call('GET', `/api/official-call-logs?officialApiId=${ids.off}&from=${from}&to=${to}&page=1&size=100`);
  rec('LOG-03', '调用日志筛选：项目 / 失败状态 / 关键字 / 时间范围', byProject.status === 200 && (byProject.json?.total ?? 0) >= 1 && fails.status === 200 && (fails.json?.total ?? 0) >= 1 && (byWord.json?.total ?? 0) >= 1 && (ranged.json?.total ?? 0) >= 6, `项目 ${byProject.status} ${byProject.json?.total} / 失败 ${fails.status} ${fails.json?.total} / 关键字 ${byWord.status} ${byWord.json?.total} / 时间范围 ${ranged.status} ${ranged.json?.total}`);
  const stats = await call('GET', `/api/official-call-logs/stats?officialApiId=${ids.off}`);
  rec('LOG-04', '调用统计 stats 聚合（OfficialCallMetrics）', stats.status === 200 && (stats.json?.total ?? 0) >= 6 && typeof stats.json?.avgMs === 'number' && Array.isArray(stats.json?.topErrors), brief(stats).slice(0, 220));
  const pstats = await call('GET', `/api/official-call-logs/stats?projectAppId=${ids.app}`);
  const counts = await call('GET', `/api/official-call-logs/counts?projectAppId=${ids.app}`);
  const qpk = await call('GET', `/api/official-call-logs/qps-peaks?projectAppId=${ids.app}`);
  const live = await call('GET', `/api/official-call-logs/live-counts?projectAppId=${ids.app}`);
  const qs = await call('GET', `/api/official-call-logs/qps-series?projectAppId=${ids.app}&from=${from}`);
  const pt = await call('GET', `/api/official-call-logs/qps-peak-trend?projectAppId=${ids.app}&granularity=hour&timeZone=Asia/Shanghai`);
  const pw = await call('GET', `/api/official-call-logs/project-windows?projectAppId=${ids.app}`);
  rec('LOG-05', '按项目统计 7 个端点 200', [pstats, counts, qpk, live, qs, pt, pw].every((r) => r.status === 200), [pstats, counts, qpk, live, qs, pt, pw].map((r) => r.status + ' ' + r.text.slice(0, 60)).join(' | '));
  const tr = await call('GET', `/api/official-call-logs/trend?officialApiId=${ids.off}&granularity=day&timeZone=Asia/Shanghai`);
  rec('LOG-06', '趋势 day 粒度：30 个桶', tr.status === 200 && tr.json?.buckets?.length === 30, brief(tr).slice(0, 160));
  rec('LOG-07', '项目滚动窗口统计含合计与接口明细', pw.status === 200 && pw.json?.projectId === ids.app && Array.isArray(pw.json?.apis) && pw.json?.apis?.length >= 2, brief(pw).slice(0, 260));
  const diag = await call('POST', '/api/official-call-logs/ai-diagnose', { body: { officialApiId: ids.off } });
  rec('LOG-08', 'AI 诊断缺默认模型 → 4xx 而非 500', is4xx(diag), brief(diag));
});

// ---------------------------------------------------------------- H 定时任务 + 同步策略
await section('SCHED', async () => {
  const mk = async (path, body) => (await call('POST', '/api/mocks', { body: { name: 'VERIFY-' + path, path, method: 'GET', responseBody: JSON.stringify(body) } })).json?.id;
  ids.tSched = await mk(`${P}sched-target`, { ok: 7 });
  ids.tSchedDb = await mk(`${P}sched-db`, { ok: 1, msg: 'a' });
  const bad1 = await call('POST', '/api/scheduled-tasks', { body: { name: 'VERIFY-cron错', cron: '0 0 5 * *', apiType: 'mock', apiId: 'x' } });
  const bad2 = await call('POST', '/api/scheduled-tasks', { body: { name: 'VERIFY-cron错2', cron: '0 0 5 * * * *', apiType: 'mock', apiId: 'x' } });
  const noSink = await call('POST', '/api/scheduled-tasks', { body: { name: 'VERIFY-无sink', cron: '0 0 5 * * ?', apiType: 'mock', apiId: ids.tSched } });
  rec('SCHED-01', '非法 cron ×2 → 400；无写入目标 → 4xx', bad1.status === 400 && bad2.status === 400 && is4xx(noSink), `${bad1.status}/${bad2.status}/${noSink.status} ${noSink.text.slice(0, 60)}`);
  const c = await call('POST', '/api/scheduled-tasks', { body: { name: 'VERIFY-调度', cron: '0 0 5 * * ?', apiType: 'mock', apiId: ids.tSched, enabled: true, description: 'verify', jobHandler: 'scheduledApiTask', redisSink: { enabled: true, instanceId: ids.redis, key: 'verify-sched-{{response.ok}}', expireSeconds: 60, mappings: [{ column: 'v', source: 'response.ok' }] } } });
  ids.task = c.json?.id;
  rec('SCHED-02', '新建定时任务（Redis sink）201', c.status === 201 && !!ids.task, brief(c));
  redis('DEL', 'verify-sched-7');
  const run = await call('POST', `/api/scheduled-tasks/${ids.task}/run`, { body: {} });
  const rkType = redis('TYPE', 'verify-sched-7');
  const rk = rkType === 'string' ? redis('GET', 'verify-sched-7') : redis('HGETALL', 'verify-sched-7');
  rec('SCHED-03', '立即执行：调用目标并把结果写入 Redis（key 模板占位符）', run.status === 200 && /7/.test(rk), `${brief(run).slice(0, 160)} redis(${rkType})= ${rk}`);
  mysql('CREATE TABLE IF NOT EXISTS verify_sink(k VARCHAR(32) PRIMARY KEY, v VARCHAR(64))');
  mysql('DELETE FROM verify_sink');
  const c2 = await call('POST', '/api/scheduled-tasks', { body: { name: 'VERIFY-调度DB', cron: '0 0 5 * * ?', apiType: 'mock', apiId: ids.tSchedDb, enabled: true, description: 'verify', jobHandler: 'scheduledApiTask', databaseSink: { enabled: true, instanceId: ids.mysql, table: 'verify_sink', matchColumns: ['k'], mappings: [{ column: 'k', source: 'response.ok' }, { column: 'v', source: 'response.msg' }] } } });
  ids.taskDb = c2.json?.id;
  const r1 = await call('POST', `/api/scheduled-tasks/${ids.taskDb}/run`, { body: {} });
  const r2 = await call('POST', `/api/scheduled-tasks/${ids.taskDb}/run`, { body: {} });
  const rows = mysql('SELECT CONCAT(k,\'=\',v) FROM verify_sink ORDER BY k');
  rec('SCHED-04', '数据库 sink upsert：执行两次按匹配列幂等', c2.status === 201 && r1.status === 200 && r2.status === 200 && rows === '1=a', `建 ${c2.status} 跑 ${r1.status}/${r2.status} 表数据 [${rows}] ${c2.status !== 201 ? c2.text.slice(0, 100) : ''}`);
  const dbg = await call('POST', '/api/scheduled-tasks/debug', { body: { apiType: 'mock', apiId: ids.tSched, runParams: {} } });
  rec('SCHED-05', '调度调试端点 200', dbg.status === 200, brief(dbg).slice(0, 160));
  const cur = (await call('GET', `/api/scheduled-tasks/${ids.task}`)).json;
  const upd = await call('PUT', `/api/scheduled-tasks/${ids.task}`, { body: { ...cur, description: 'verify-v1', versionComment: 'v1' } });
  const vl = await call('GET', `/api/scheduled-tasks/${ids.task}/versions`);
  rec('SCHED-06', '带版本说明更新并生成任务版本', upd.status === 200 && Array.isArray(vl.json) && vl.json.length >= 1, `${upd.status} ${upd.status === 200 ? '' : upd.text.slice(0, 100)} versions=${vl.json?.length}`);
  const list = await call('GET', '/api/scheduled-tasks');
  const mine = findOne(list.json, (t) => t.id === ids.task);
  rec('SCHED-07', '任务列表回读 200 且含新建任务', list.status === 200 && !!mine, brief(list).slice(0, 160));

  const base = `/api/scheduled-tasks/${ids.task}`;
  const p0 = await call('GET', `${base}/sync-policy`);
  const p1 = await call('PUT', `${base}/sync-policy`, { body: { ...p0.json?.policy, recordsPath: '' } });
  const pBad = await call('PUT', `${base}/sync-policy`, { body: { ...p0.json?.policy, recordsPath: 'a..b' } });
  rec('SYNC-01', '同步策略读/写 200，非法路径 400', p0.status === 200 && p1.status === 200 && pBad.status === 400, `${p0.status}/${p1.status}/${pBad.status} ${p1.status === 200 ? '' : p1.text.slice(0, 100)}`);
  // 批次是异步执行的；租约检查先于参数校验，批次进行中时 reset/backfill 都会 409，所以每步之间先等 running=false
  const idle = async () => { let p = null; for (let i = 0; i < 60; i++) { p = await call('GET', `${base}/sync-policy`); if (p.status !== 200 || p.json?.running !== true) return p; await sleep(500); } return p; };
  const sr = await call('POST', `${base}/sync-runs`, { body: {} });
  const idle1 = await idle();
  const srl = await call('GET', `${base}/sync-runs`);
  const firstRun = Array.isArray(srl.json) ? srl.json[0] : null;
  const report = firstRun ? await call('GET', `${base}/sync-runs/${firstRun.id}`) : { status: 0, text: '无运行记录' };
  const retry = firstRun ? await call('POST', `${base}/sync-runs/${firstRun.id}/retry`, { body: {} }) : { status: 0, text: '无运行记录' };
  if (retry.status === 202) await idle(); // 重跑被受理时等它跑完，免得影响后面的倒置/补跑校验
  const iso = (d) => d.toISOString();
  const bfBad = await call('POST', `${base}/backfill`, { body: { from: iso(new Date()), to: iso(new Date(Date.now() - 3_600_000)), stepHours: 1 } });
  const reset = await call('POST', `${base}/sync-policy/reset`, { body: {} });
  rec('SYNC-02', '同步批次：提交 202 + 批次结束(running=false) + 运行记录可查 + 批次报告 200 + 重置游标 200', sr.status === 202 && idle1?.status === 200 && idle1.json?.running === false && srl.status === 200 && Array.isArray(srl.json) && srl.json.length >= 1 && report.status === 200 && reset.status === 200, `${sr.status} idle=${JSON.stringify(idle1.json?.running)} runs=${srl.json?.length} status=${JSON.stringify(firstRun?.status)} 报告 ${report.status} reset ${reset.status} ${reset.status === 200 ? '' : reset.text.slice(0, 60)}`);
  const bf = await call('POST', `${base}/backfill`, { body: { from: iso(new Date(Date.now() - 7_200_000)), to: iso(new Date(Date.now() - 3_600_000)), stepHours: 1 } });
  const idle2 = await idle();
  const srl2 = await call('GET', `${base}/sync-runs`);
  rec('SYNC-03', '补跑时间段 202 且结束后运行记录增加；起止倒置 400；成功批次不可重跑 400', bf.status === 202 && idle2?.status === 200 && idle2.json?.running === false && srl2.json?.length >= srl.json.length + 1 && bfBad.status === 400 && retry.status === 400, `补跑 ${bf.status} idle=${JSON.stringify(idle2.json?.running)} runs ${srl.json?.length}→${srl2.json?.length} / 倒置 ${bfBad.status} ${bfBad.text.slice(0, 50)} / 重跑 ${retry.status} ${retry.text.slice(0, 50)}`);
});

// ---------------------------------------------------------------- I 测试中心
await section('TEST', async () => {
  const bad = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-缺目标' } });
  const noProj = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-官方缺项目', targetType: 'official', targetId: ids.off } });
  rec('TEST-01', '缺测试目标 → 400；official 目标缺项目 → 400', bad.status === 400 && noProj.status === 400, `${bad.status}/${noProj.status}`);
  // 模板 {{name}} 按设计不渲染，所以断言响应体的 /code 恒为 0
  const c = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-用例', targetType: 'mock', targetId: ids.mock, method: 'post', params: { name: 'Tom' }, headers: {}, assertions: [{ target: 'status', operator: 'equals', expected: 200 }, { target: 'body', path: '/code', operator: 'equals', expected: 0 }] } });
  ids.case = c.json?.id;
  const c2 = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-官方用例', targetType: 'official', targetId: ids.off, projectId: ids.app, assertions: [{ target: 'status', operator: 'equals', expected: 200 }] } });
  ids.case2 = c2.json?.id;
  rec('TEST-02', '新建用例（Mock 目标 / 正式接口目标）201', c.status === 201 && !!ids.case && c2.status === 201 && !!ids.case2, `${c.status} ${c.status === 201 ? '' : c.text.slice(0, 120)} / ${c2.status} ${c2.status === 201 ? '' : c2.text.slice(0, 120)}`);
  const up = await call('PUT', `/api/test-center/cases/${ids.case}`, { body: { name: 'VERIFY-用例-改', targetType: 'mock', targetId: ids.mock, method: 'post', params: { name: 'Tom' }, assertions: [{ target: 'status', operator: 'equals', expected: 200 }, { target: 'body', path: '/code', operator: 'equals', expected: 0 }] } });
  rec('TEST-03', '编辑用例 200', up.status === 200 && up.json?.name === 'VERIFY-用例-改', brief(up));
  const empty = await call('POST', '/api/test-center/runs', { body: { caseIds: [] } });
  const dupCase = await call('POST', '/api/test-center/runs', { body: { caseIds: [ids.case, ids.case] } });
  rec('TEST-04', '空用例批次 / 重复用例 → 400', empty.status === 400 && dupCase.status === 400, `${empty.status} ${empty.text.slice(0, 60)} / ${dupCase.status} ${dupCase.text.slice(0, 60)}`);
  // 批次异步执行：202 受理后轮询报告。内部目标三类（Mock / DB API / 编排）走内部令牌
  const cDb = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-DB用例', targetType: 'db-api', targetId: ids.db, method: 'get', params: { n: 7 }, assertions: [{ target: 'status', operator: 'equals', expected: 200 }, { target: 'body', path: '/data/0/v', operator: 'equals', expected: 7 }] } });
  const cFw = await call('POST', '/api/test-center/cases', { body: { name: 'VERIFY-编排用例', targetType: 'forward', targetId: ids.fwd, method: 'post', params: { n: '9' }, assertions: [{ target: 'status', operator: 'equals', expected: 200 }, { target: 'body', path: '/n', operator: 'equals', expected: 'nine' }] } });
  rec('TEST-02b', '新建 DB API 目标 / 编排目标用例 201', cDb.status === 201 && !!cDb.json?.id && cFw.status === 201 && !!cFw.json?.id, `${cDb.status} ${cDb.status === 201 ? '' : cDb.text.slice(0, 100)} / ${cFw.status} ${cFw.status === 201 ? '' : cFw.text.slice(0, 100)}`);
  const runBatch = async (caseIds) => {
    const r = await call('POST', '/api/test-center/runs', { body: { caseIds } });
    let rep = r.json?.id ? await call('GET', `/api/test-center/runs/${r.json.id}`) : { status: 0, text: '未返回运行记录', json: {} };
    for (let i = 0; i < 50 && rep.json?.status === 'running'; i++) { await sleep(300); rep = await call('GET', `/api/test-center/runs/${r.json?.id}`); }
    return { run: r, rep };
  };
  const { run, rep } = await runBatch([ids.case, cDb.json?.id, cFw.json?.id].filter(Boolean));
  ids.testRun = run.json?.id;
  const errs = (rep.json?.results || []).filter((x) => x.passed !== true).map((x) => `${x.name}: ${x.error || '断言未过'}`);
  rec('TEST-05', '执行用例批次：202 受理，Mock / DB API / 编排 三类目标用例均通过', run.status === 202 && !!ids.testRun && rep.status === 200 && rep.json?.status === 'passed' && rep.json?.passed === 3 && rep.json?.failed === 0, `${run.status} ${rep.json ? `passed=${rep.json.passed} failed=${rep.json.failed}` : brief(rep).slice(0, 200)} ${errs.join(' | ').slice(0, 260)}`);
  // 正式接口目标用例：执行器要用项目应用的真实密钥（界面列表里只有掩码），否则过不了 /open 鉴权
  const offRun = await runBatch([ids.case2]);
  const offRes = offRun.rep.json?.results?.[0];
  rec('TEST-D1', '正式接口目标用例执行通过（取项目应用真实密钥调 /open）', offRun.run.status === 202 && offRes?.passed === true, `run ${offRun.run.status} ${String(offRes?.error || JSON.stringify(offRes?.assertions || offRun.rep.text)).slice(0, 200)}`);
  const rl = await call('GET', '/api/test-center/runs');
  rec('TEST-06', '运行记录列表 200 且含本次运行', rl.status === 200 && Array.isArray(rl.json) && rl.json.some((x) => x.id === ids.testRun), brief(rl).slice(0, 120));
});

// ---------------------------------------------------------------- J Webhook + 审计
await section('HOOK', async () => {
  const loop = await call('POST', '/api/webhooks', { body: { name: 'VERIFY-Hook', url: 'http://127.0.0.1:9/hook', events: ['task.completed'], secret: 's', enabled: false } });
  rec('HOOK-01', '回调地址为回环地址被 SSRF 拦截 → 400', loop.status === 400, brief(loop));
  const badEv = await call('POST', '/api/webhooks', { body: { name: 'VERIFY-Hook', url: 'https://example.com/hook', events: ['no.such.event'], enabled: false } });
  rec('HOOK-02', '不支持的事件类型 → 400', badEv.status === 400, brief(badEv));
  const c = await call('POST', '/api/webhooks', { body: { name: 'VERIFY-Hook', url: 'https://example.com/hook', events: ['task.completed', 'official.call.failed'], secret: 'verify-secret', enabled: false } });
  ids.hook = c.json?.id;
  rec('HOOK-03', '新建 Webhook（停用状态，不对外投递）2xx，密钥不回明文', c.status < 300 && !!ids.hook && !c.text.includes('verify-secret'), brief(c));
  const up = await call('PUT', `/api/webhooks/${ids.hook}`, { body: { name: 'VERIFY-Hook-改', url: 'https://example.com/hook', events: ['task.completed'], enabled: false } });
  const l = await call('GET', '/api/webhooks');
  const ev = await call('GET', '/api/webhook-events');
  rec('HOOK-04', '编辑/列表 200；事件字典含两类事件', up.status === 200 && up.json?.name === 'VERIFY-Hook-改' && l.status === 200 && /task\.completed/.test(ev.text) && /official\.call\.failed/.test(ev.text), `${up.status} ${up.status === 200 ? '' : up.text.slice(0, 100)} / ${l.status} ${ev.text.slice(0, 120)}`);
  const au = await call('GET', '/api/audit-logs?page=1&size=100');
  rec('AUDIT-01', '审计日志记录了本轮写操作', au.status === 200 && /\/api\/mocks/.test(au.text) && /\/api\/scheduled-tasks/.test(au.text), brief(au).slice(0, 220));
});

// ---------------------------------------------------------------- K 契约 + 查询库 + NL2DATA 历史 + Agent + 平台问答 + AI 模型
await section('MISC', async () => {
  const gen = await call('GET', `/api/api-contracts/generate/${ids.off}`);
  const val = await call('POST', '/api/api-contracts/validate', { body: { officialApiId: ids.off, sourceVersion: gen.json?.sourceVersion, specification: gen.json?.specification, revision: 0 } });
  rec('CONTRACT-01', '按正式接口生成契约草稿 + 校验 200', gen.status === 200 && !!gen.json?.specification?.openapi && val.status === 200, `${gen.status} ${gen.text.slice(0, 100)} / ${val.status} ${val.text.slice(0, 80)}`);
  const draft = { officialApiId: ids.off, sourceVersion: gen.json?.sourceVersion, specification: gen.json?.specification, revision: 0 };
  const c = await call('POST', '/api/api-contracts', { body: draft });
  ids.contract = c.json?.id;
  const stale = await call('PUT', `/api/api-contracts/${ids.contract}`, { body: { ...draft, revision: 99 } });
  const diff = await call('GET', `/api/api-contracts/${ids.contract}/diff?from=0&to=0`);
  rec('CONTRACT-02', '保存草稿 201；过期 revision → 409；差异比较 200', c.status === 201 && !!ids.contract && stale.status === 409 && diff.status === 200, `${c.status} ${c.text.slice(0, 100)} / 过期 ${stale.status} / diff ${diff.status} ${diff.text.slice(0, 80)}`);
  const pub = await call('POST', `/api/api-contracts/${ids.contract}/publish`, { body: { revision: c.json?.revision, comment: 'v1' } });
  const oa = await call('GET', `/api/api-contracts/${ids.contract}/openapi`);
  const ver = await call('GET', `/api/api-contracts/${ids.contract}/versions/${pub.json?.publishedVersion ?? 1}`);
  const unpub = await call('POST', `/api/api-contracts/${ids.contract}/unpublish`, { body: {} });
  rec('CONTRACT-03', '发布/导出 OpenAPI/读发布版本/下线', pub.status === 200 && oa.status === 200 && ver.status === 200 && unpub.status === 200, `${pub.status} ${pub.text.slice(0, 100)} / oa ${oa.status} / ver ${ver.status} ${ver.text.slice(0, 60)} / unpub ${unpub.status}`);
  // 契约草稿只取路径/方法/参数元数据与结构，不复制来源的请求头值、参数值、请求体/响应体示例（可能含上游凭据）
  const secMock = await call('POST', '/api/mocks', { body: { name: 'VERIFY-含密钥', path: `${P}off-secret`, method: 'POST', requestHeaders: [{ key: 'Authorization', value: 'verify-secret-header' }], requestParams: [{ key: 'token', value: 'verify-secret-param' }], requestBody: '{"user":"u","password":"verify-secret-body"}', responseBody: '{"token":"verify-secret-resp"}' } });
  const secOff = await call('POST', '/api/official-apis', { body: { sourceType: 'mock', sourceId: secMock.json?.id, comment: 'verify-secret' } });
  const secGen = await call('GET', `/api/api-contracts/generate/${secOff.json?.id}`);
  const secSpec = JSON.stringify(secGen.json?.specification || {});
  const secParams = secGen.json?.specification?.paths?.[Object.keys(secGen.json?.specification?.paths || {})[0]]?.post?.parameters || [];
  rec('CONTRACT-04', '契约草稿不带来源取值：请求头/参数的值、请求体与响应体示例都不复制，只留名称与结构', secOff.status === 200 && secGen.status === 200 && !/verify-secret-(header|param|body|resp)/.test(secSpec) && secParams.some((p) => p.name === 'Authorization') && secParams.some((p) => p.name === 'token') && /"password"/.test(secSpec) && /"token"/.test(secSpec), `上架 ${secOff.status} / 生成 ${secGen.status} / 参数名 ${secParams.map((p) => p.name).join(',')} / 泄露 ${/verify-secret-\w+/.exec(secSpec)?.[0] || '无'}`);

  const qaBody = { kind: 'query', name: 'VERIFY-查询', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT {{n}} AS v', customParams: [{ key: 'n', type: 'integer', defaultValue: '1' }], examples: [{ name: '样例-1', params: { n: 1 }, assertions: [{ target: 'status', operator: 'equals', expected: 200 }] }] };
  const qa = await call('POST', '/api/query-library', { body: qaBody });
  ids.asset = qa.json?.id;
  const qaBad = await call('POST', '/api/query-library', { body: { kind: 'metric', name: 'VERIFY-缺指标', databaseInstanceId: ids.mysql, sqlTemplate: 'SELECT 1' } });
  const noVerify = await call('POST', `/api/query-library/${ids.asset}/publish`, { body: { path: `${P}qa-pub`, method: 'GET', apiGroup: G, newCopy: true } });
  const vf = await call('POST', `/api/query-library/${ids.asset}/verify`);
  const ex = await call('POST', `/api/query-library/${ids.asset}/execute`, { body: { n: 4 } });
  const pb = await call('POST', `/api/query-library/${ids.asset}/publish`, { body: { path: `${P}qa-pub`, method: 'GET', apiGroup: G, newCopy: true } });
  ids.qaDb = (await call('GET', `/api/query-library/${ids.asset}`)).json?.publishedApiId;
  rec('QUERY-01', '查询模板：新建 201；未验证发布 409；验证通过；执行；发布为 DB API；指标缺定义 → 400', qa.status === 201 && noVerify.status === 409 && vf.status === 200 && vf.json?.verification?.passed === true && ex.status === 200 && /4/.test(ex.text) && pb.status === 200 && !!ids.qaDb && qaBad.status === 400, `${qa.status} 未验发布 ${noVerify.status} 校验 ${vf.status} passed=${vf.json?.verification?.passed} 执行 ${ex.status} ${ex.text.slice(0, 60)} 发布 ${pb.status} ${pb.text.slice(0, 60)} publishedApiId=${ids.qaDb} 非法 ${qaBad.status}`);

  const stamp = new Date().toISOString();
  const hs = await call('POST', '/api/nl2data/history', { body: { id: 'verify-hist-1', timestamp: stamp, question: 'verify 取数记录', title: 'VERIFY-取数', sql: 'SELECT 1', datasource: 'VERIFY MySQL', engine: 'mysql', columns: ['1'], rows: [[1]] } });
  ids.hist = 'verify-hist-1';
  const hl = await call('GET', '/api/nl2data/history');
  const ref = await call('POST', `/api/nl2data/history/${ids.hist}/reference`, { body: {} });
  rec('NL-01', '取数历史新增/列表/标记参考 200', hs.status === 201 && Array.isArray(hl.json) && hl.json.some((h) => h.id === ids.hist) && ref.status === 200, `${hs.status} ${hs.text.slice(0, 100)} / ref ${ref.status} ${ref.text.slice(0, 60)}`);
  const nl = await call('POST', '/api/nl2data', { body: { question: '查一下', databaseInstanceId: ids.mysql } });
  rec('NL-02', '自然语言取数缺模型 → 4xx 而非 500', is4xx(nl), brief(nl));
  const help = await call('POST', '/api/platform-help/chat', { body: { message: '怎么新建 Mock' } });
  rec('HELP-01', '平台问答缺模型 → 4xx 而非 500', is4xx(help), brief(help));

  const modelBody = (name) => ({ name, baseUrl: 'https://invalid-verify.example.com', modelType: 'chat', authType: 'bearer', authToken: 'sk-verify-secret', modelIds: ['m-1', 'm-2'] });
  const m = await call('POST', '/api/ai-models', { body: modelBody('VERIFY-模型') });
  ids.model = m.json?.id;
  const sole = await call('DELETE', `/api/ai-models/${ids.model}`);
  const m2 = await call('POST', '/api/ai-models', { body: modelBody('VERIFY-模型B') });
  const delB = m2.json?.id ? await call('DELETE', `/api/ai-models/${m2.json.id}`) : { status: 0, text: 'B 未创建' };
  rec('AI-01', 'AI 模型：新建 201 且不回 token；唯一的对话模型不可删(400)；有第二个后可删', m.status === 201 && !!ids.model && !m.text.includes('sk-verify-secret') && sole.status === 400 && delB.status === 200, `${m.status} ${m.text.slice(0, 100)} / 删唯一 ${sole.status} ${sole.text.slice(0, 50)} / 删第二个 ${delB.status}`);
  const mv = await call('POST', '/api/ai-models/validate', { body: { ...modelBody('VERIFY-模型'), authToken: 'sk-x', defaultModelId: 'm-1', id: ids.model } });
  rec('AI-02', 'validate 对无法解析的模型地址返回 400（不抛 500）', mv.status === 400 || (mv.status === 200 && mv.json?.ok === false), brief(mv));
  const mPut = await call('PUT', `/api/ai-models/${ids.model}`, { body: { ...modelBody('VERIFY-模型'), authToken: '********', defaultModelId: 'm-2' } });
  const mGet = await call('GET', `/api/ai-models/${ids.model}`);
  rec('AI-03', '掩码沿用更新 200，读取仍不回 token', mPut.status === 200 && !mGet.text.includes('sk-verify-secret') && mGet.json?.defaultModelId === 'm-2', `${mPut.status} ${mPut.status === 200 ? '' : mPut.text.slice(0, 100)} / GET ${mGet.text.slice(0, 120)}`);

  const noTok = await call('GET', '/api/agent/v1/mocks');
  if (mode === 'password') {
    const t = await call('POST', '/api/agent-access/tokens', { body: { name: 'VERIFY-Token', resources: ['mocks', 'datasources'], actions: ['trial', 'write'] } });
    ids.token = t.json?.id;
    const tok = t.json?.token;
    const auth = { Authorization: `Bearer ${tok}` };
    const denied = await call('GET', '/api/agent/v1/db-apis', { headers: auth });
    const allowed = await call('GET', '/api/agent/v1/mocks', { headers: auth });
    const schema = await call('GET', `/api/agent/v1/datasources/${ids.redis}/schema`, { headers: auth });
    const rv = await call('DELETE', `/api/agent-access/tokens/${ids.token}`);
    const after = await call('GET', '/api/agent/v1/mocks', { headers: auth });
    rec('AGENT-01', 'Agent 令牌：无令牌 401；授权资源可读；未授权资源 403；数据源 schema 可读；撤销后 401', noTok.status === 401 && t.status === 201 && !!tok && allowed.status === 200 && Array.isArray(allowed.json) && denied.status === 403 && schema.status === 200 && rv.status === 200 && after.status === 401, `无令牌 ${noTok.status}/建 ${t.status} ${t.status === 201 ? '' : t.text.slice(0, 80)}/授权 ${allowed.status}/未授权 ${denied.status}/schema ${schema.status}/撤销 ${rv.status}/撤销后 ${after.status}`);
  } else {
    // 匿名模式（未配置管理口令）按设计禁止签发管理令牌：AgentSettingsController#issue 的 isAuthEnabled 守卫
    const t = await call('POST', '/api/agent-access/tokens', { body: { name: 'VERIFY-Token', resources: ['mocks'], actions: ['trial'] } });
    rec('AGENT-01', 'Agent 令牌：无令牌 401；匿名模式下签发管理令牌被守卫拒绝 403（按设计）', noTok.status === 401 && t.status === 403 && /管理口令/.test(t.text || ''), `无令牌 ${noTok.status} / 签发 ${t.status} ${brief(t).slice(0, 120)}`);
  }
  const skill = await call('GET', '/api/agent-access/skill.zip');
  rec('AGENT-02', 'Agent skill.zip 下载（ZIP 文件头 PK）', skill.status === 200 && skill.text.startsWith('PK'), `${skill.status} ${skill.headers.get('content-type')}`);
});

// ---------------------------------------------------------------- 清理（复用 wipe.mjs：按列表逐模块 DELETE）
if (DO_CLEANUP) {
  try {
    const out = execSync(`node ${fileURLToPath(new URL('./wipe.mjs', import.meta.url))} 2>&1`, { encoding: 'utf8', env: { ...process.env, BASE, VERIFY_PASSWORD: PW } });
    console.log('清理(wipe.mjs): ' + out.split('\n').filter((l) => /ERR|合计|LIST/.test(l)).join(' | ').slice(0, 600));
  } catch (e) { console.log('清理(wipe.mjs) 失败: ' + String(e.stdout || e.message).split('\n').slice(-6).join(' | ').slice(0, 600)); }
}

// ---------------------------------------------------------------- Z 登录限流（会锁登录 15 分钟，仅 --with-lock 时跑）
if (WITH_LOCK && mode === 'password') await section('LOCK', async () => {
  let last = null;
  for (let i = 0; i < 6; i++) last = await call('POST', '/api/auth/login', { body: { password: 'lock-' + i } });
  rec('LOCK-01', '连续 5 次错误口令后第 6 次 → 429（锁定 15 分钟）', last.status === 429, brief(last));
});

fs.writeFileSync(`${OUT}/smoke-${mode}.json`, JSON.stringify({ mode, results: R }, null, 2));
const pass = R.filter((x) => x.result === 'PASS').length;
console.log(`\n==== 模式=${mode}  合计 ${R.length}：通过 ${pass} / 失败 ${R.length - pass}`);
process.exit(pass === R.length ? 0 : 1);
