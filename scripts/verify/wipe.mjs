// 清理隔离库 apiforge_verify 里的冒烟测试数据（按依赖顺序调用各模块 DELETE，再清几处只能直接动库/Redis 的残留）。
// 用法: VERIFY_PASSWORD=xxx node scripts/verify/wipe.mjs   （匿名模式不传 VERIFY_PASSWORD）
import { redis, mysql, request, login, assertIsolated } from './lib/common.mjs';

assertIsolated();
const cookie = await login();
const call = (method, path, body) => request(method, path, { cookie, body });

// 顺序：被引用方先于引用方删除（发布资产依赖 DB API，故 DB API 放在查询库之前）
const plan = [
  ['查询模板发布的 DB API', '/api/query-library', (x) => x.publishedApiId, (id) => `/api/db-apis/${id}`],
  ['契约', '/api/api-contracts', (x) => x.id, (id) => `/api/api-contracts/${id}`],
  ['Webhook', '/api/webhooks', (x) => x.id, (id) => `/api/webhooks/${id}`],
  ['测试用例', '/api/test-center/cases', (x) => x.id, (id) => `/api/test-center/cases/${id}`],
  ['定时任务', '/api/scheduled-tasks', (x) => x.id, (id) => `/api/scheduled-tasks/${id}`],
  ['查询模板', '/api/query-library', (x) => x.id, (id) => `/api/query-library/${id}`],
  ['正式接口', '/api/official-apis', (x) => x.id, (id) => `/api/official-apis/${id}`],
  ['项目应用', '/api/project-apps', (x) => x.id, (id) => `/api/project-apps/${id}`],
  ['编排', '/api/forwards', (x) => x.id, (id) => `/api/forwards/${id}`],
  ['DB API', '/api/db-apis', (x) => x.id, (id) => `/api/db-apis/${id}`],
  ['API 接入', '/api/api-client', (x) => x.id, (id) => `/api/api-client/${id}`],
  ['Mock', '/api/mocks', (x) => x.id, (id) => `/api/mocks/${id}`],
  ['取数历史', '/api/nl2data/history', (x) => x.id, (id) => `/api/nl2data/history/${id}`],
  ['Agent 令牌', '/api/agent-access/tokens', (x) => x.id, (id) => `/api/agent-access/tokens/${id}`],
  ['数据库实例(保留播种的 platform-redis)', '/api/database-instances', (x) => (x.id === 'platform-redis' ? null : x.id), (id) => `/api/database-instances/${id}`],
];
let total = 0, bad = 0;
for (const [label, listPath, idOf, delPath] of plan) {
  const l = await call('GET', listPath);
  if (l.status !== 200 || !Array.isArray(l.json)) { console.log(`LIST ${label} HTTP ${l.status}`); bad++; continue; }
  const ids = l.json.map(idOf).filter(Boolean);
  for (const id of ids) {
    const d = await call('DELETE', delPath(id));
    total++;
    if (d.status !== 200) { bad++; console.log(`  ERR ${label} ${id} HTTP ${d.status} ${d.text.slice(0, 100)}`); }
  }
  console.log(`${label}: 删除 ${ids.length}`);
}
await call('PUT', '/api/groups/VERIFY/variables', []);
// 唯一的对话模型产品不允许经 API 删除（删除保护）；隔离验证库里的测试模型按行直接清掉
mysql(`DELETE FROM ai_model_profiles WHERE base_url='https://invalid-verify.example.com'; DELETE FROM api_groups WHERE name='VERIFY'`);
redis('DEL', 'verify:k1', 'verify-sched-7');
mysql('DROP TABLE IF EXISTS verify_sink');
const left = {};
for (const p of ['/api/mocks', '/api/forwards', '/api/db-apis', '/api/official-apis', '/api/project-apps', '/api/scheduled-tasks', '/api/database-instances', '/api/webhooks', '/api/api-contracts', '/api/query-library', '/api/test-center/cases', '/api/ai-models', '/api/api-client']) {
  const r = await call('GET', p); left[p] = Array.isArray(r.json) ? r.json.length : 'HTTP ' + r.status;
}
console.log(`合计删除 ${total}，失败 ${bad}；剩余：${JSON.stringify(left)}`);
process.exit(bad ? 1 : 0);
