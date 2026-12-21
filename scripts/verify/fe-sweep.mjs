// 前端页面巡检：造一批测试数据 → 逐个路由加载，收集 控制台 error / 未捕获异常 / 失败请求 / 4xx-5xx 响应。
// 用法: VERIFY_PASSWORD=xxx node scripts/verify/fe-sweep.mjs     （匿名模式不传 VERIFY_PASSWORD）
import fs from 'node:fs';
import { loadPlaywright, BASE as API, WEB, PW, OUT, VERIFY_DB, CONSOLE_NOISE as NOISE, login, request, assertIsolated } from './lib/common.mjs';

const { chromium } = loadPlaywright();
const P = '/verify-';
const SHOTS = `${OUT}/shots`;
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 测试数据（API 造）
assertIsolated();
const sessionCookie = await login();
const apiAuth = (method, path, body) => request(method, path, { cookie: sessionCookie, body });
const ids = {};
const made = {};
made.mock = await apiAuth('POST', '/api/mocks', { name: 'VERIFY-巡检Mock', path: `${P}sweep-mock`, method: 'GET', responseBody: '{"code":0,"msg":"sweep"}', description: 'verify' });
ids.mock = made.mock.json?.id;
made.inst = await apiAuth('POST', '/api/database-instances', { name: 'VERIFY MySQL', type: 'mysql', host: '127.0.0.1', port: 3306, database: VERIFY_DB, username: 'root', password: 'root', connectionUri: `jdbc:mysql://127.0.0.1:3306/${VERIFY_DB}` });
ids.inst = made.inst.json?.id;
made.db = await apiAuth('POST', '/api/db-apis', { name: 'VERIFY-巡检DB', path: `${P}sweep-db`, method: 'GET', databaseInstanceId: ids.inst, sqlTemplate: 'SELECT {{n}} AS v', customParams: [{ key: 'n', type: 'integer', defaultValue: '1' }] });
ids.db = made.db.json?.id;
made.client = await apiAuth('POST', '/api/api-client', { name: 'VERIFY-巡检接入', url: `${API}/mock${P}sweep-mock`, method: 'GET', description: 'verify' });
ids.client = made.client.json?.id;
// 巡检编排里带着当前版本不认识的 service 节点类型（经 API 写入的历史数据就会这样）：编辑器要按「未知节点」展示，不能整页崩溃。
// 节点 id 不能叫 __input__ / __output__：那是画布输入 / 输出端点的 id，与之重名的节点画不出来。
// 连线故意不带 id（经 API 写入的数据就是这样）：画布要自己补上 id 当 React key，否则每开一次画布报一条 unique "key" prop
made.fwd = await apiAuth('POST', '/api/forwards', { name: 'VERIFY-巡检编排', path: `${P}sweep-fwd`, method: 'POST', targetType: 'mock', targetId: ids.mock, orchestration: { nodes: [{ id: 'm1', type: 'map', config: { mappings: [{ from: 'code', to: 'c' }] } }, { id: 'x1', type: 'service', config: {} }], edges: [{ source: '__input__', target: 'm1' }, { source: 'm1', target: 'x1' }, { source: 'x1', target: '__output__' }] } });
ids.fwd = made.fwd.json?.id;
made.off = await apiAuth('POST', '/api/official-apis', { sourceType: 'mock', sourceId: ids.mock, comment: 'verify 巡检' });
ids.off = made.off.json?.id;
made.app = await apiAuth('POST', '/api/project-apps', { name: 'VERIFY-巡检项目' });
ids.app = made.app.json?.id;
if (ids.app && ids.off) await apiAuth('POST', `/api/project-apps/${ids.app}/apis`, { officialApiId: ids.off, qps: 20 });
made.task = await apiAuth('POST', '/api/scheduled-tasks', { name: 'VERIFY-巡检调度', cron: '0 0 5 * * ?', apiType: 'mock', apiId: ids.mock, enabled: true, description: 'verify', jobHandler: 'scheduledApiTask', redisSink: { enabled: true, instanceId: 'platform-redis', key: 'verify-sweep-{{response.code}}', expireSeconds: 60, mappings: [{ column: 'v', source: 'response.msg' }] } });
ids.task = made.task.json?.id;
made.hook = await apiAuth('POST', '/api/webhooks', { name: 'VERIFY-巡检Hook', url: 'https://example.com/hook', events: ['task.completed'], secret: 'verify-secret', enabled: false });
made.model = await apiAuth('POST', '/api/ai-models', { name: 'VERIFY-巡检模型', baseUrl: 'https://invalid-verify.example.com', modelType: 'chat', authType: 'bearer', authToken: 'sk-verify-secret', modelIds: ['m-1'] });
made.case = await apiAuth('POST', '/api/test-center/cases', { name: 'VERIFY-巡检用例', targetType: 'mock', targetId: ids.mock, method: 'get', assertions: [{ target: 'status', operator: 'equals', expected: 200 }] });
made.asset = await apiAuth('POST', '/api/query-library', { kind: 'query', name: 'VERIFY-巡检查询', databaseInstanceId: ids.inst, sqlTemplate: 'SELECT {{n}} AS v', customParams: [{ key: 'n', type: 'integer', defaultValue: '1' }], examples: [{ name: '样例-1', params: { n: 1 }, assertions: [{ target: 'status', operator: 'equals', expected: 200 }] }] });
console.log('造数据：' + Object.entries(made).map(([k, v]) => `${k}=${v.status}`).join(' '));
// 有一项没造出来（多半是上一轮的数据没清干净）时，后面每个页面都会跟着失败：直接停并报出原因
const failed = Object.entries(made).filter(([, r]) => r.status >= 300);
if (failed.length) {
  for (const [k, r] of failed) console.log(`  ${k}: HTTP ${r.status} ${r.text.slice(0, 160)}`);
  throw new Error(`造数据失败 ${failed.length} 项：先跑 node scripts/verify/wipe.mjs 清理，再重跑巡检`);
}

// ---------------------------------------------------------------- 巡检
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (sessionCookie) await context.addCookies([{ name: 'xinsd-api-session', value: sessionCookie.split('=')[1], url: WEB }]);
const page = await context.newPage();
page.setDefaultTimeout(60000);
page.setDefaultNavigationTimeout(150000);

let cur = null;
page.on('console', (m) => { if (m.type() === 'error' && cur && !NOISE.test(m.text())) cur.consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => { if (cur) cur.pageErrors.push(String(e && e.message ? e.message : e).slice(0, 300)); });
// 浏览器自己取消的请求（页面跳走时还在加载的字体等，errorText 为 net::ERR_ABORTED）不算失败
page.on('requestfailed', (r) => { if (cur && !/aborted/i.test(String(r.failure()?.errorText))) cur.failedRequests.push(`${r.method()} ${r.url().slice(0, 140)} ${r.failure()?.errorText}`); });
page.on('response', (r) => { if (cur && r.status() >= 400) { const u = r.url(); cur.badResponses.push(`${r.status()} ${r.request().method()} ${u.replace(WEB, '').slice(0, 120)}`); } });

const R = [];
async function visit(name, url, opt = {}) {
  cur = { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [] };
  const t0 = Date.now();
  let navError = '';
  try { await page.goto(WEB + url, { waitUntil: 'domcontentloaded' }); } catch (e) { navError = String(e.message).slice(0, 200); }
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  if (opt.settle) await opt.settle(page); else await sleep(1500);
  const info = await page.evaluate(() => ({ text: document.body.innerText.length, head: document.body.innerText.replace(/\s+/g, ' ').slice(0, 110), buttons: Array.from(document.querySelectorAll('button,a[role=button],a[href]')).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60) }));
  await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {});
  const p = cur; cur = null;
  // opt.expect：内容断言，范围是 opt.scope 选中的区域（默认整页正文），如编排画布要把不认识的节点类型显示成「未知节点」
  const scopeText = opt.scope ? await page.locator(opt.scope).first().innerText().catch(() => '') : await page.evaluate(() => document.body.innerText);
  const expectMiss = opt.expect && !opt.expect.test(scopeText) ? `${opt.scope || '页面正文'} 未出现 /${opt.expect}/` : '';
  const bad = (p.consoleErrors.length + p.pageErrors.length + p.failedRequests.length + p.badResponses.length) === 0 && !navError && !expectMiss;
  R.push({ name, url, result: bad ? 'PASS' : 'FAIL', ms: Date.now() - t0, info, ...p, navError, expectMiss });
  console.log(`${bad ? 'PASS' : 'FAIL'}  ${name}  ${url}  (${Date.now() - t0}ms) 文本${info.text}字 「${info.head.slice(0, 60)}」`);
  for (const x of [...p.pageErrors.map((e) => '页面异常: ' + e), ...p.consoleErrors.map((e) => '控制台: ' + e), ...p.failedRequests, ...p.badResponses.map((e) => '响应: ' + e)]) console.log('        ↳ ' + x.slice(0, 220));
  if (navError) console.log('        ↳ 导航失败: ' + navError);
  if (expectMiss) console.log('        ↳ ' + expectMiss);
  return { page, p, info };
}

// 1) 登录页：不带会话访问受保护页 → 出现口令框 → 登录 → 进入应用
{
  const ctx0 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p0 = await ctx0.newPage();
  const errs0 = [];
  p0.on('pageerror', (e) => errs0.push(String(e.message).slice(0, 200)));
  p0.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text())) errs0.push(m.text().slice(0, 200)); });
  const unauth401 = []; // 未登录时返回 401 的接口
  p0.on('response', (r) => { if (r.status() === 401) unauth401.push(r.url().replace(WEB, '').split('?')[0].slice(0, 80)); });
  await p0.goto(WEB + '/db-api', { waitUntil: 'domcontentloaded', timeout: 150000 });
  await p0.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  await p0.screenshot({ path: `${SHOTS}/00-login.png` }).catch(() => {});
  const hasPwd = await p0.locator('input[type="password"]').count();
  let loggedIn = false, loginNote = '';
  if (hasPwd > 0) {
    await p0.locator('input[type="password"]').first().fill(PW);
    const btn = p0.locator('button').filter({ hasText: /登录/ }).first();
    if (await btn.count()) await btn.click(); else await p0.locator('input[type="password"]').first().press('Enter');
    await p0.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
    await sleep(1500);
    const after = await p0.evaluate(() => ({ url: location.pathname + location.search, pwd: document.querySelectorAll('input[type="password"]').length, text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 100) }));
    loggedIn = after.pwd === 0 && after.text.length > 20;
    loginNote = `登录后 url=${after.url} 「${after.text.slice(0, 50)}」`;
    await p0.screenshot({ path: `${SHOTS}/00-after-login.png` }).catch(() => {});
  } else loginNote = '未出现登录页（匿名模式自动进入）';
  // 口令模式下未登录时前端探测会话，/api/auth/* 返回 401 属预期（控制台会记一条资源 401）；只放过全部 401 都来自 /api/auth 的情况
  const authOnly401 = PW && unauth401.length > 0 && unauth401.every((u) => /^\/api\/auth(\/|$)/.test(u));
  const errs1 = errs0.filter((e) => !(authOnly401 && /401 \(Unauthorized\)/.test(e)));
  const ok = PW ? (hasPwd > 0 && loggedIn && errs1.length === 0) : (hasPwd === 0 && errs1.length === 0);
  R.push({ name: 'LOGIN', url: '/db-api (无会话)', result: ok ? 'PASS' : 'FAIL', info: { head: loginNote }, consoleErrors: errs1.filter((e) => !NOISE.test(e)), pageErrors: [], failedRequests: [], badResponses: [] });
  console.log(`${ok ? 'PASS' : 'FAIL'}  LOGIN  口令框=${hasPwd} ${loginNote}${authOnly401 ? ` (未登录时 /api/auth 401×${unauth401.length} 属预期)` : ''}${errs1.length ? '\n        ↳ ' + errs1.join(' | ').slice(0, 300) : ''}`);
  await ctx0.close();
}

// 2) 逐个路由
await visit('root', '/');
await visit('db-api', '/db-api');
await visit('db-api-editor', `/db-api-editor/${ids.db}`);
await visit('api-client', `/api-client?client=${ids.client}`);
await visit('api-forward', '/api-forward');
// 画布收在「高级数据编排」入口卡片里，要点开才渲染工作流（.react-flow 是 React Flow 的画布容器）；「未知节点」要出现在画布里
await visit('api-forward-editor', `/api-forward?edit=${ids.fwd}`, { scope: '.react-flow', expect: /未知节点/, settle: async (p) => { await p.locator('button[title="配置工作流"]').first().click().catch(() => {}); await sleep(1500); } });
await visit('official-api', '/official-api');
await visit('official-api-detail', `/official-api/${ids.off}`);
await visit('official-trace', '/official-trace');
await visit('project-apps', '/project-apps');
await visit('scheduled-tasks', '/scheduled-tasks');
await visit('test-center', '/test-center');
await visit('database-instances', '/database-instances');
await visit('database-instances-metrics', '/database-instances/metrics');
await visit('query-library', '/query-library');
await visit('nl2data', '/nl2data');
await visit('model-management', '/model-management');
await visit('webhooks', '/webhooks');
await visit('audit-log', '/audit-log');
await visit('platform-help', '/platform-help');
await visit('agent-access', '/agent-access');
await browser.close();

fs.writeFileSync(`${OUT}/fe-sweep.json`, JSON.stringify({ ids, results: R }, null, 2));
const pass = R.filter((x) => x.result === 'PASS').length;
console.log(`\n==== 页面巡检 合计 ${R.length}：通过 ${pass} / 失败 ${R.length - pass}`);
process.exit(pass === R.length ? 0 : 1);
