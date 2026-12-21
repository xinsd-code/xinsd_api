// 关键流程界面操作：用真实浏览器走 保存/运行/删除 等主链路，每条流程独立新开页面（避开未保存守卫对 goto 的静默中止）。
// 用法: VERIFY_PASSWORD=xxx node scripts/verify/fe-flows.mjs   （匿名模式不传 VERIFY_PASSWORD；数据来自 fe-sweep 造的 ids）
import fs from 'node:fs';
import { loadPlaywright, WEB, OUT, CONSOLE_NOISE as NOISE, login, request, assertIsolated } from './lib/common.mjs';

const { chromium } = loadPlaywright();
const SHOTS = `${OUT}/shots`;
const ids = JSON.parse(fs.readFileSync(`${OUT}/fe-sweep.json`, 'utf8')).ids;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

assertIsolated();
const sessionCookie = await login();
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addCookies([{ name: 'xinsd-api-session', value: sessionCookie.split('=')[1], url: WEB }]);
const apiAuth = (method, path, body) => request(method, path, { cookie: sessionCookie, body });
const R = [];
async function flow(name, fn, opt = {}) {
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(150000);
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !NOISE.test(m.text()) && !/401 \(Unauthorized\)/.test(m.text())) errs.push('控制台: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('页面异常: ' + String(e.message || e).slice(0, 200)));
  page.on('requestfailed', (r) => { const u = r.url(); if (!/aborted|ERR_ABORTED/i.test(String(r.failure()?.errorText)) || opt.strict) errs.push(`请求失败: ${r.method()} ${u.slice(0, 120)} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { if (r.status() >= 400 && !/db-apis\/execute/.test(r.url()) || (r.status() >= 500)) errs.push(`响应 ${r.status()}: ${r.request().method()} ${r.url().replace(WEB, '').slice(0, 120)}`); });
  const note = {};
  let ok = false, err = '';
  try { await fn(page, note); ok = true; } catch (e) { err = String(e.message || e).slice(0, 400); }
  await page.screenshot({ path: `${SHOTS}/flow-${name}.png` }).catch(() => {});
  await page.close().catch(() => {});
  const pass = ok && errs.length === 0;
  R.push({ name, result: pass ? 'PASS' : 'FAIL', note, err, errs });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${JSON.stringify(note)}`);
  if (err) console.log('        ↳ ' + err);
  for (const x of errs) console.log('        ↳ ' + x);
}

// 通用：点击按钮并等待某个接口响应
const clickAndWait = (page, locator, pred) => Promise.all([page.waitForResponse(pred, { timeout: 30000 }), locator.click()]);
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));

// F1 Mock：表单新建 → 保存 → 运行调试 → 删除（带确认框）
let uiMockId = null;

{ // 前置：清掉历史轮次残留的界面 Mock
  const l = await apiAuth('GET', '/api/mocks');
  const list = Array.isArray(l.json) ? l.json : (l.json?.data || l.json?.items || l.json?.list || []);
  for (const m of list) if (m.name === 'VERIFY-界面新建Mock' || m.path === '/verify-ui-mock') { const d = await apiAuth('DELETE', `/api/mocks/${m.id}`); console.log('清残留 Mock ' + m.id + ' → ' + d.status); }
  const fl = await apiAuth('GET', '/api/forwards');
  const flist = Array.isArray(fl.json) ? fl.json : (fl.json?.data || fl.json?.items || fl.json?.list || []);
  for (const f of flist) if (f.name === 'VERIFY-界面编排') { const d = await apiAuth('DELETE', `/api/forwards/${f.id}`); console.log('清残留编排 ' + f.id + ' → ' + d.status); }
}

await flow('mock-create-run-delete', async (page, note) => {
  await page.goto(WEB + '/');
  await page.getByRole('button', { name: /新建接口/ }).click();
  await page.getByPlaceholder('例如: 获取用户资料').fill('VERIFY-界面新建Mock');
  await page.getByPlaceholder('/api/v1/users/:id').fill('/verify-ui-mock');
  const [saveRes] = await clickAndWait(page, page.locator('.editor-nav-actions button.btn-primary', { hasText: '保存' }), (r) => r.request().method() === 'POST' && /\/api\/mocks(\?|$)/.test(r.url()));
  const saved = await saveRes.json();
  if (!saveRes.ok() || !saved.id) throw new Error('保存失败: ' + saveRes.status() + ' ' + JSON.stringify(saved).slice(0, 200));
  uiMockId = saved.id;
  note.saved = `POST /api/mocks ${saveRes.status()} id=${saved.id}`;
  await page.getByRole('button', { name: '运行调试', exact: true }).click();
  const [runRes] = await clickAndWait(page, page.getByRole('button', { name: /发送请求/ }), (r) => r.request().method() === 'POST' && r.url().includes('/api/proxy'));
  const run = await runRes.json();
  if (run.status !== 200) throw new Error('运行调试响应异常: ' + JSON.stringify(run).slice(0, 200));
  note.run = `运行调试 status=${run.status} body=${JSON.stringify(run.body ?? run).slice(0, 50)}`;
  await page.getByText('运行调试', { exact: true }).first().waitFor();
  await page.waitForFunction(() => /200/.test(document.body.innerText), null, { timeout: 15000 });
  // 回到配置页删除
  await page.getByRole('button', { name: '配置设计', exact: true }).click();
  await page.locator('button[title="删除接口"]').click();
  const [delRes] = await clickAndWait(page, page.getByRole('button', { name: '删除', exact: true }).last(), (r) => r.request().method() === 'DELETE' && r.url().includes(`/api/mocks/${saved.id}`));
  if (delRes.status() !== 200 && delRes.status() !== 204) throw new Error('删除失败: ' + delRes.status());
  note.deleted = `DELETE /api/mocks/${saved.id} ${delRes.status()}`;
});

// F2 DB API 编辑页：运行预览（SQL SELECT {{n}} AS v，默认 n=1）
await flow('db-api-editor-preview', async (page, note) => {
  await page.goto(WEB + `/db-api-editor/${ids.db}`);
  const btn = page.getByRole('button', { name: /运行预览/ });
  await btn.waitFor();
  const [res] = await clickAndWait(page, btn, (r) => r.request().method() === 'POST' && r.url().includes('/api/db-apis/execute'));
  const j = await res.json();
  note.preview = `status=${res.status()} ${JSON.stringify(j).slice(0, 160)}`;
  if (res.status() !== 200 || !/"v"\s*:\s*1|\[1\]|,\s*1\s*\]/.test(JSON.stringify(j))) throw new Error('预览结果不含 v=1');
  await page.waitForFunction(() => /命令运行预览/.test(document.body.innerText) && /v/.test(document.body.innerText), null, { timeout: 15000 });
});

// F3 API 编排：打开巡检编排 → 执行测试（targetType=mock，map 节点 code→c）
let uiFwdId = null;
await flow('forward-execute', async (page, note) => {
  // 经 API 造一条合法编排（单个 map 节点：code → c），避免依赖巡检脚本里含非法 input 节点的数据
  const created = await apiAuth('POST', '/api/forwards', { name: 'VERIFY-界面编排', path: '/verify-ui-fwd', method: 'POST', targetType: 'mock', targetId: ids.mock, orchestration: { nodes: [{ id: 'm1', type: 'map', config: { mappings: [{ from: 'code', to: 'c' }] } }] } }); // 不带 edges = 线性链（显式 edges:[] 表示节点未连线、不执行）
  const cf = created.json;
  if (created.status !== 201 || !cf.id) throw new Error('造编排失败: ' + created.status + ' ' + created.text.slice(0, 200));
  uiFwdId = cf.id;
  await page.goto(WEB + `/api-forward?edit=${cf.id}`);
  // 运行调试用的是页面当前已保存的编排（不依赖发布）；这里顺带验证界面「发布」弹窗能生成编排版本
  await page.locator('button[title="把当前已保存的编排设置发布为新版本并生效"]').click();
  const [pubRes] = await clickAndWait(page, page.getByRole('dialog').getByRole('button', { name: '发布', exact: true }), (r) => r.request().method() === 'POST' && r.url().includes(`/api/forwards/${cf.id}/versions`));
  const pub = await pubRes.json();
  if (pubRes.status() !== 201 && pubRes.status() !== 200) throw new Error('发布编排版本失败: ' + pubRes.status() + ' ' + JSON.stringify(pub).slice(0, 200));
  note.publish = `POST versions ${pubRes.status()} version=${pub.version ?? JSON.stringify(pub).slice(0, 60)}`;
  await page.getByRole('button', { name: '运行调试', exact: true }).click();
  const btn = page.getByRole('button', { name: /执行测试/ });
  await btn.waitFor();
  const [res] = await clickAndWait(page, btn, (r) => r.request().method() === 'POST' && r.url().includes('/api/forwards/execute'));
  const j = await res.json();
  note.execute = `status=${res.status()} ${JSON.stringify(j).slice(0, 200)}`;
  await page.waitForFunction(() => /响应状态/.test(document.body.innerText), null, { timeout: 15000 });
  const text = await bodyText(page);
  note.ui = text.slice(text.indexOf('响应状态'), text.indexOf('响应状态') + 60);
  if (!/"c"\s*:\s*0|\\?"c\\?"\s*:\s*0/.test(JSON.stringify(j))) throw new Error('编排输出不含 c=0');
});

// F4 自动化测试：勾选用例 → 运行所选 → 报告
await flow('test-center-run', async (page, note) => {
  await page.goto(WEB + '/test-center');
  await page.getByLabel('选择 VERIFY-巡检用例').check();
  const [res] = await clickAndWait(page, page.getByRole('button', { name: /运行所选/ }), (r) => r.request().method() === 'POST' && r.url().includes('/api/test-center/runs'));
  note.started = `POST /api/test-center/runs ${res.status()}`;
  await page.waitForFunction(() => /通过 · |失败 · |已中断 · /.test(document.querySelector('section[aria-label="测试报告"]')?.textContent || ''), null, { timeout: 40000 });
  note.report = (await page.locator('section[aria-label="测试报告"]').innerText()).replace(/\s+/g, ' ').slice(0, 160);
  if (!/通过 · 1\/1/.test(note.report)) throw new Error('报告非 1/1 通过');
});

// F5 定时任务：打开巡检任务 → 查看 Redis 缓存配置抽屉
await flow('scheduled-task-view', async (page, note) => {
  await page.goto(WEB + '/scheduled-tasks');
  await page.getByText('VERIFY-巡检调度', { exact: true }).click();
  await page.getByRole('button', { name: /写入配置/ }).click();
  const hasKey = () => /verify-sweep-/.test(document.body.innerText) || Array.from(document.querySelectorAll('input,textarea')).some((i) => /verify-sweep-/.test(i.value));
  await page.waitForFunction(hasKey, null, { timeout: 15000 });
  const t = await bodyText(page);
  note.view = t.slice(t.indexOf('写入配置'), t.indexOf('写入配置') + 150);
});

// F6 数据库实例语义/指标页（带 instanceId 深链）
await flow('instance-metrics', async (page, note) => {
  await page.goto(WEB + `/database-instances/metrics?instanceId=${ids.inst}`);
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  const t = await bodyText(page);
  note.text = t.slice(0, 120);
  if (/缺少数据库实例参数/.test(t)) throw new Error('带 instanceId 仍提示缺少参数');
});

// F7 API 接入：运行调试 → 接口调试（走 /api/proxy）
await flow('api-client-run', async (page, note) => {
  await page.goto(WEB + `/api-client?client=${ids.client}`);
  await page.getByRole('button', { name: '运行调试', exact: true }).click();
  const [res] = await clickAndWait(page, page.getByRole('button', { name: /接口调试/ }), (r) => r.request().method() === 'POST' && r.url().includes('/api/proxy'));
  const j = await res.json();
  note.run = `status=${j.status} body=${JSON.stringify(j.body ?? j).slice(0, 50)}`;
  if (j.status !== 200) throw new Error('接口调试非 200');
});

// F8 正式接口详情：运行调试 → 发送请求（debug-run）
await flow('official-trial-run', async (page, note) => {
  await page.goto(WEB + `/official-api/${ids.off}`);
  await page.getByRole('tab', { name: '运行调试', exact: true }).click();
  const [res] = await clickAndWait(page, page.getByRole('button', { name: /发送请求/ }), (r) => r.url().includes('/debug-run'));
  note.run = `debug-run status=${res.status()} body=${(await res.text()).slice(0, 60)}`;
  if (res.status() !== 200 || !note.run.includes('sweep')) throw new Error('试运行非 200');
});

await browser.close();
// 清理本脚本经 API 造的编排
if (uiFwdId) { const d = await apiAuth('DELETE', `/api/forwards/${uiFwdId}`); console.log('清理编排 ' + uiFwdId + ' → ' + d.status); }
fs.writeFileSync(`${OUT}/fe-flows.json`, JSON.stringify({ ids, uiMockId, results: R }, null, 2));
const pass = R.filter((x) => x.result === 'PASS').length;
console.log(`\n==== 界面流程 合计 ${R.length}：通过 ${pass} / 失败 ${R.length - pass}`);
process.exit(pass === R.length ? 0 : 1);
