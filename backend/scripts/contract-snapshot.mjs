#!/usr/bin/env node
// Records normalized HTTP responses for the management APIs and the three runtime gateways.
// Usage: node contract-snapshot.mjs http://127.0.0.1:8081 backend/target/contract/before.json

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8081').replace(/\/$/, '');
const out = process.argv[3];
if (!out) {
  console.error('usage: contract-snapshot.mjs BASE OUT.json');
  process.exit(1);
}

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
const HTTP_DATE = /(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT/g;
const ids = [];
const steps = [];
let cookie = '';

function remember(value) {
  if (value && typeof value === 'object' && typeof value.id === 'string' && !ids.includes(value.id)) {
    ids.push(value.id);
  }
}

function normalize(value) {
  if (typeof value === 'string') {
    let text = value;
    ids.forEach((id, index) => {
      text = text.split(id).join(`@id${index + 1}`);
    });
    return text.replace(ISO, '@iso').replace(HTTP_DATE, '@httpdate');
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const next = {};
    for (const [key, item] of Object.entries(value)) next[key] = normalize(item);
    return next;
  }
  return value;
}

async function call(name, method, path, body, extraHeaders) {
  const response = await fetch(base + path, {
    method,
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...(extraHeaders || {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const baked = response.headers.getSetCookie?.() ?? [];
  for (const item of baked) {
    const pair = item.split(';', 1)[0];
    if (pair.startsWith('xinsd-api-session=')) cookie = pair;
  }
  const text = await response.text();
  let parsed = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  let recorded = parsed;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof parsed.key === 'string' && path === '/api/runtime-keys') {
    recorded = { ...parsed, key: '@key' };
  }
  remember(recorded);
  steps.push({ name, status: response.status, body: normalize(recorded) });
  if (response.status >= 500) {
    throw new Error(`${name} -> ${response.status} ${text.slice(0, 300)}`);
  }
  return parsed;
}

async function runtimeKey(kind, apiId) {
  const issued = await call(`POST /api/runtime-keys ${kind}`, 'POST', '/api/runtime-keys', { kind, apiId });
  if (!issued || !issued.key || issued.key === '@key') {
    throw new Error(`runtime key missing for ${kind} ${apiId}`);
  }
  return { 'api-forge-key': issued.key };
}

function sql(statement) {
  return execFileSync('mysql', ['-h127.0.0.1', '-uroot', '-proot', '--default-character-set=utf8mb4', '-N', '-B', 'ai_agent', '-e', statement], { encoding: 'utf8' });
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

const created = {};
let originalSemantic = null;

try {
  await call('GET /api/health', 'GET', '/api/health');
  await call('GET /api/auth/init', 'GET', '/api/auth/init');

  for (const path of ['/api/mocks', '/api/api-client', '/api/ai-models', '/api/database-instances', '/api/db-apis', '/api/forwards', '/api/nl2data/history']) {
    await call(`GET ${path}`, 'GET', path);
  }
  for (const path of ['/api/mocks/missing', '/api/api-client/missing', '/api/ai-models/missing', '/api/database-instances/missing', '/api/db-apis/missing', '/api/forwards/missing']) {
    await call(`GET ${path} (404)`, 'GET', path);
  }
  await call('DELETE /api/nl2data/history/missing (404)', 'DELETE', '/api/nl2data/history/missing');

  await call('POST /api/mocks (400)', 'POST', '/api/mocks', {});
  await call('POST /api/forwards (400)', 'POST', '/api/forwards', {});
  await call('POST /api/db-apis (400)', 'POST', '/api/db-apis', {});
  await call('POST /api/api-client (400)', 'POST', '/api/api-client', {});
  await call('POST /api/ai-models (400)', 'POST', '/api/ai-models', {});
  await call('POST /api/database-instances (400)', 'POST', '/api/database-instances', {});
  await call('POST /api/database-instances/validate (400)', 'POST', '/api/database-instances/validate', { name: '', type: 'mysql', connectionUri: '' });
  await call('PUT /api/groups/contract-snap/variables (400)', 'PUT', '/api/groups/contract-snap/variables', { variables: [] });
  await call('POST /api/proxy (400 ssrf)', 'POST', '/api/proxy', { url: 'http://127.0.0.1:8080/api/health', method: 'GET' });
  await call('POST /api/nl2data (400)', 'POST', '/api/nl2data', { selectedModel: {} });
  await call('POST /api/nl2data/execute (400)', 'POST', '/api/nl2data/execute', {});
  await call('POST /api/forwards/ai-chat (404)', 'POST', '/api/forwards/ai-chat', { selectedModel: {} });
  await call('POST /api/db-apis/ai-chat (404)', 'POST', '/api/db-apis/ai-chat', { selectedModel: {} });
  await call('GET /mock/missing (401)', 'GET', '/mock/missing');
  await call('GET /api-forward/missing (401)', 'GET', '/api-forward/missing');
  await call('GET /db-api/missing (401)', 'GET', '/db-api/missing');

  originalSemantic = sql("SELECT CONCAT_WS('||', IFNULL(TO_BASE64(semantic_model),'__NULL__'), IFNULL(TO_BASE64(metric_mappings),'__NULL__'), updated_at) FROM database_instances WHERE id='local-mysql'").trim();
  await call('GET /api/database-instances/local-mysql', 'GET', '/api/database-instances/local-mysql');
  await call('GET /api/database-instances/local-mysql/schema', 'GET', '/api/database-instances/local-mysql/schema');
  await call('GET /api/database-instances/local-mysql/preview', 'GET', '/api/database-instances/local-mysql/preview?name=flyway_schema_history');
  await call('POST /api/database-instances/local-mysql/query', 'POST', '/api/database-instances/local-mysql/query', { query: 'SELECT 1 AS n' });
  await call('GET /api/database-instances/local-mysql/semantic-model', 'GET', '/api/database-instances/local-mysql/semantic-model');
  await call('POST /api/database-instances/local-mysql/semantic-model', 'POST', '/api/database-instances/local-mysql/semantic-model', { collection: 'activity', persist: false });
  await call('GET /api/database-instances/local-mysql/metric-mappings', 'GET', '/api/database-instances/local-mysql/metric-mappings');
  await call('PUT /api/database-instances/local-mysql/semantic-model', 'PUT', '/api/database-instances/local-mysql/semantic-model', {
    semanticModel: {
      version: 1,
      entities: [{
        table: 'mock_apis',
        label: 'Mock',
        fields: [{ table: 'mock_apis', column: 'name', metricName: '接口名称', semanticRole: 'dimension', aliases: ['名称'], enableForNer: true }],
      }],
    },
  });
  await call('GET /api/database-instances/local-mysql/metric-mappings (after put)', 'GET', '/api/database-instances/local-mysql/metric-mappings');
  await call('POST /api/database-instances/platform-redis/query', 'POST', '/api/database-instances/platform-redis/query', { query: 'TYPE apiforge:contract-missing' });

  created.mock = await call('POST /api/mocks', 'POST', '/api/mocks', {
    name: 'contract-snap',
    path: '/contract-snap/:id',
    method: 'GET',
    responseStatus: 200,
    responseBody: '[{"a":1},{"a":5}]',
    apiGroup: 'contract-snap',
  });
  await call('GET /api/mocks/{id}', 'GET', `/api/mocks/${created.mock.id}`);
  await call('PUT /api/mocks/{id}', 'PUT', `/api/mocks/${created.mock.id}`, { name: 'contract-snap-2' });
  await call('GET /mock/contract-snap/42', 'GET', '/mock/contract-snap/42', undefined, await runtimeKey('mock', created.mock.id));

  await call('PUT /api/groups/contract-snap/variables', 'PUT', '/api/groups/contract-snap/variables', [{ key: 'host', value: 'x' }]);
  await call('GET /api/groups/contract-snap/variables', 'GET', '/api/groups/contract-snap/variables');

  created.client = await call('POST /api/api-client', 'POST', '/api/api-client', { name: 'contract-snap', url: 'https://example.com/items', method: 'GET' });
  await call('GET /api/api-client/{id}', 'GET', `/api/api-client/${created.client.id}`);
  await call('DELETE /api/api-client/{id}', 'DELETE', `/api/api-client/${created.client.id}`);

  created.forward = await call('POST /api/forwards', 'POST', '/api/forwards', {
    name: 'contract-snap',
    method: 'GET',
    path: '/contract-snap',
    targetType: 'mock',
    targetId: created.mock.id,
    orchestration: { nodes: [{ id: 'n1', type: 'filter', order: 1, config: { mode: 'include', fields: ['[].a'] } }] },
  });
  await call('GET /api/forwards/{id}', 'GET', `/api/forwards/${created.forward.id}`);
  await call('GET /api-forward/contract-snap', 'GET', '/api-forward/contract-snap', undefined, await runtimeKey('forward', created.forward.id));
  await call('POST /api/forwards/execute', 'POST', '/api/forwards/execute', {
    forwardConfig: {
      id: 'preview',
      method: 'GET',
      path: '/contract-snap',
      targetType: 'mock',
      targetId: created.mock.id,
      paramBindings: [],
    },
    runParams: {},
  });
  await call('POST /api/forwards/orchestrate', 'POST', '/api/forwards/orchestrate', {
    sampleData: [{ a: 1 }, { a: 5 }],
    orchestration: { nodes: [{ id: 'n1', type: 'filter', order: 1, config: { mode: 'include', fields: ['[].a'] } }] },
    context: {},
    mode: 'upto',
    nodeId: 'n1',
  });
  await call('DELETE /api/forwards/{id}', 'DELETE', `/api/forwards/${created.forward.id}`);

  created.dbApi = await call('POST /api/db-apis', 'POST', '/api/db-apis', {
    name: 'contract-snap',
    method: 'GET',
    path: '/contract-snap',
    databaseInstanceId: 'local-mysql',
    sqlTemplate: 'SELECT 1 AS n',
  });
  await call('GET /api/db-apis/{id}', 'GET', `/api/db-apis/${created.dbApi.id}`);
  await call('PUT /api/db-apis/{id}', 'PUT', `/api/db-apis/${created.dbApi.id}`, { description: 'snap' });
  await call('GET /db-api/contract-snap', 'GET', '/db-api/contract-snap', undefined, await runtimeKey('db-api', created.dbApi.id));
  await call('POST /api/db-apis/execute', 'POST', '/api/db-apis/execute', {
    config: { id: 'preview', databaseInstanceId: 'local-mysql', sqlTemplate: 'SELECT 1 AS n', paramBindings: [], customParams: [] },
    runParams: {},
  });
  await call('DELETE /api/db-apis/{id}', 'DELETE', `/api/db-apis/${created.dbApi.id}`);
  await call('DELETE /api/mocks/{id}', 'DELETE', `/api/mocks/${created.mock.id}`);

  created.history = await call('POST /api/nl2data/history', 'POST', '/api/nl2data/history', {
    id: 'contract-snap-history',
    timestamp: '2020-01-01T00:00:00.000Z',
    question: 'contract',
    sql: 'SELECT 1 AS n',
    engine: 'mysql',
    columns: ['n'],
    rows: [{ n: 1 }],
  });
  await call('GET /api/nl2data/history (with snap)', 'GET', '/api/nl2data/history');
  await call('DELETE /api/nl2data/history/{id}', 'DELETE', '/api/nl2data/history/contract-snap-history');
  await call('POST /api/nl2data/execute', 'POST', '/api/nl2data/execute', { databaseInstanceId: 'local-mysql', sql: 'SELECT 1 AS n' });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(steps, null, 2) + '\n');
  console.log(`wrote ${steps.length} steps to ${out}`);
} finally {
  const cleanup = [];
  if (created.forward?.id) cleanup.push(['DELETE', `/api/forwards/${created.forward.id}`]);
  if (created.dbApi?.id) cleanup.push(['DELETE', `/api/db-apis/${created.dbApi.id}`]);
  if (created.client?.id) cleanup.push(['DELETE', `/api/api-client/${created.client.id}`]);
  if (created.mock?.id) cleanup.push(['DELETE', `/api/mocks/${created.mock.id}`]);
  cleanup.push(['DELETE', '/api/nl2data/history/contract-snap-history']);
  for (const [method, path] of cleanup) {
    await fetch(base + path, { method, headers: cookie ? { cookie } : {} }).catch(() => {});
  }
  if (originalSemantic) {
    const [semantic, mappings, updatedAt] = originalSemantic.split('||');
    const semanticSql = semantic === '__NULL__' ? 'NULL' : `CONVERT(FROM_BASE64(${sqlLiteral(semantic)}) USING utf8mb4)`;
    const mappingsSql = mappings === '__NULL__' ? 'NULL' : `CONVERT(FROM_BASE64(${sqlLiteral(mappings)}) USING utf8mb4)`;
    sql(`UPDATE database_instances SET semantic_model=${semanticSql}, metric_mappings=${mappingsSql}, updated_at=${sqlLiteral(updatedAt)} WHERE id='local-mysql'`);
  }
  sql("DELETE FROM api_groups WHERE name='contract-snap'");
}
