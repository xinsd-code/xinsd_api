import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOrchestration, applyNode } from '../src/lib/orchestration-engine';
import { applyOrchestrationEdits, orchestrationFields } from '../src/lib/help-orchestration';
import { matchConfiguredJsonBody } from '../src/lib/json-body';
import { extractSqlVariables } from '../src/lib/sql-template';
import { resolveVariables } from '../src/lib/utils';
import type { OrchestrationConfig } from '../src/lib/types';

const sampleRows = {
  code: 0,
  data: [
    { id: 1, name: 'alpha', price: 100, extra: true },
    { id: 2, name: 'beta', price: 80, extra: false },
    { id: 3, name: 'gamma', price: 200, extra: true },
  ],
};

const orchestration: OrchestrationConfig = {
  nodes: [
    {
      id: 'filter_1',
      type: 'filter',
      order: 0,
      config: { mode: 'include', fields: ['code', 'data[].id', 'data[].name', 'data[].price'] },
    },
    {
      id: 'map_1',
      type: 'map',
      order: 1,
      config: { mappings: [{ from: 'data[].price', to: 'amount' }] },
    },
    {
      id: 'compute_1',
      type: 'compute',
      order: 2,
      config: { computations: [{ field: 'data[].discountPrice', expression: '{{amount}} * 0.9' }] },
    },
    {
      id: 'sort_1',
      type: 'sort',
      order: 3,
      config: { arrayPath: 'data', sortField: 'discountPrice', order: 'desc', limit: 2 },
    },
  ],
};

test('page help applies only the proposed fields and preserves the rest of the workflow', () => {
  const graph: OrchestrationConfig = {
    nodes: [
      { id: 'source', type: 'fetch', order: 0, config: { sourceType: 'http', url: '/orders', outputKey: 'orders', body: 'sample' } },
      { id: 'out', type: 'output', order: 1, config: { mode: 'replace', fields: { id: 'old_id' } } },
    ],
    edges: [{ id: 'edge', source: 'source', target: 'out' }],
  };
  const fields = orchestrationFields(graph);
  assert.equal(fields['source/fetch/body'], undefined);
  const edited = applyOrchestrationEdits(graph, { 'out/output/fields': '{"id":"order_id"}' });
  assert.deepEqual(edited.nodes[1].config, { mode: 'replace', fields: { id: 'order_id' } });
  assert.deepEqual(edited.nodes[0], graph.nodes[0]);
  assert.deepEqual(edited.edges, graph.edges);
  assert.throws(() => applyOrchestrationEdits(graph, { 'out/output/mode': 'merge', 'source/fetch/body': 'changed' }));
  assert.deepEqual(graph.nodes[1].config, { mode: 'replace', fields: { id: 'old_id' } });
});

test('json body matcher ignores empty configured values', () => {
  assert.equal(matchConfiguredJsonBody('{"a":""}', { a: 1 }), true);
  assert.equal(matchConfiguredJsonBody('{"a":1}', { a: '1' }), true);
  assert.equal(matchConfiguredJsonBody('{"a":1}', { a: 2 }), false);
});

test('orchestration pipeline matches documented sample semantics', () => {
  const result = applyOrchestration(sampleRows, orchestration) as {
    code: number;
    data: Array<{ id: number; name: string; amount: number; discountPrice: number; extra?: boolean }>;
  };
  assert.equal(result.code, 0);
  assert.equal(result.data.length, 2);
  assert.equal(result.data[0].name, 'gamma');
  assert.equal(result.data[0].amount, 200);
  assert.equal(result.data[0].discountPrice, 180);
  assert.equal(result.data[0].extra, undefined);
  assert.equal(result.data[1].name, 'alpha');
});

test('single compute node supports $param context', () => {
  const node = {
    id: 'c',
    type: 'compute' as const,
    order: 0,
    config: { computations: [{ field: 'tax', expression: '{{price}} * {{$param.rate}}' }] },
  };
  const result = applyNode({ price: 50 }, node, { rate: 0.2 }) as { price: number; tax: number };
  assert.equal(result.tax, 10);
});

test('an empty edge list leaves nodes disconnected', () => {
  const result = applyOrchestration(
    { price: 10 },
    {
      nodes: [{ id: 'a', type: 'compute', order: 0, config: { computations: [{ field: 'a', expression: '{{price}} + 1' }] } }],
      edges: [],
    },
  ) as { price: number; a?: number };
  assert.equal(result.price, 10);
  assert.equal(result.a, undefined);
});

test('parallel branches merge into one result', () => {
  const config: OrchestrationConfig = {
    nodes: [
      { id: 'a', type: 'compute', order: 0, config: { computations: [{ field: 'a', expression: '{{price}} + 1' }] } },
      { id: 'b', type: 'compute', order: 1, config: { computations: [{ field: 'b', expression: '{{price}} + 2' }] } },
    ],
    edges: [
      { id: 'e1', source: '__input__', target: 'a' },
      { id: 'e2', source: '__input__', target: 'b' },
      { id: 'e3', source: 'a', target: '__output__' },
      { id: 'e4', source: 'b', target: '__output__' },
    ],
  };
  const result = applyOrchestration({ price: 10 }, config) as Record<string, number>;
  assert.equal(result.price, 10);
  assert.equal(result.a, 11);
  assert.equal(result.b, 12);
});

test('edges drive execution order and skip unconnected nodes', () => {
  const result = applyOrchestration(
    { price: 10 },
    {
      nodes: [
        { id: 'a', type: 'compute', order: 0, config: { computations: [{ field: 'a', expression: '{{price}} + 1' }] } },
        { id: 'b', type: 'compute', order: 1, config: { computations: [{ field: 'b', expression: '{{price}} + 2' }] } },
        { id: 'orphan', type: 'compute', order: 2, config: { computations: [{ field: 'orphan', expression: '1' }] } },
      ],
      edges: [
        { id: 'e1', source: '__input__', target: 'b' },
        { id: 'e2', source: 'b', target: 'a' },
        { id: 'e3', source: 'a', target: '__output__' },
      ],
    },
  ) as Record<string, number>;
  assert.equal(result.a, 11);
  assert.equal(result.b, 12);
  assert.equal(result.orphan, undefined);
});

test('compute reads $source in expression', () => {
  const computed = applyNode(
    { price: 10 },
    {
      id: 'compute_1',
      type: 'compute',
      order: 0,
      config: { computations: [{ field: 'grand', expression: '{{$source.stats.total}} * 2' }] },
    },
    { $sources: { stats: { total: 3 } } },
  ) as { grand: number };
  assert.equal(computed.grand, 6);
});

test('sql template extracts variables', () => {
  assert.deepEqual(extractSqlVariables('SELECT * FROM t WHERE id = {{ userId }} AND name = {{name}}'), ['userId', 'name']);
});

test('compute with blank sourceField falls back to expression (editor default)', () => {
  const node = {
    id: 'c',
    type: 'compute' as const,
    order: 0,
    config: { computations: [{ field: 'total', expression: '{{price}} * 2', sourceField: '' }] },
  };
  const result = applyNode({ price: 21 }, node) as { total: number };
  assert.equal(result.total, 42);
});

test('bare expression without templates is returned as-is (backend parity)', () => {
  const node = {
    id: 'c',
    type: 'compute' as const,
    order: 0,
    config: { computations: [{ field: 'total', expression: 'price * 0.1' }] },
  };
  const result = applyNode({ price: 10 }, node) as { total: unknown };
  assert.equal(result.total, 'price * 0.1');
});

// 与 backend GoldenEngineTest.jsonPathRefsResolveAgainstCurrentData 同输入同断言：
// $.price / $ 是当前数据的 JSONPath 写法（取数绑定、模板里使用）
test('jsonPath refs resolve against current data (backend parity)', () => {
  const computeWith = (expression: string, data: Record<string, unknown>) =>
    applyNode(data, { id: 'c', type: 'compute', order: 0, config: { computations: [{ field: 'out', expression }] } }, {}) as { out: unknown };
  assert.equal(computeWith('{{$.price}} * 2', { price: 21 }).out, 42);
});

test('filter include returns empty when selected fields are absent (backend parity)', () => {
  // 字段路径在上游改名/不存在时，include 选不到任何字段必须返回空对象，
  // 不能把原数据原样透传（与后端 includeBySelection 同语义）
  const node = {
    id: 'f',
    type: 'filter' as const,
    order: 0,
    config: { mode: 'include' as const, fields: ['data[].id', 'data[].name'] },
  };
  const result = applyNode({ columns: ['one'], data2: [{ one: 1 }] }, node);
  assert.deepEqual(result, {});
});

test('filter include drops null fields and keeps non-wildcard arrays as-is (backend parity)', () => {
  const node = {
    id: 'f',
    type: 'filter' as const,
    order: 0,
    config: { mode: 'include' as const, fields: ['name', 'items.name', 'nickname'] },
  };
  const result = applyNode(
    { name: 'alpha', nickname: null, items: [{ name: 'a', extra: 1 }, { name: 'b', extra: 2 }] },
    node,
  ) as { name: string; nickname?: unknown; items: Array<{ name: string; extra: number }> };
  assert.equal(result.name, 'alpha');
  assert.equal(result.nickname, undefined);
  assert.deepEqual(result.items, [{ name: 'a', extra: 1 }, { name: 'b', extra: 2 }]);
});

test('sort uses codepoint comparison and does not strip sortField prefix', () => {
  const node = {
    id: 's',
    type: 'sort' as const,
    order: 0,
    config: { arrayPath: 'rows', sortField: 'label', order: 'asc' as const },
  };
  const result = applyNode({ rows: [{ label: 'a' }, { label: 'B' }, { label: 'C' }] }, node) as { rows: Array<{ label: string }> };
  assert.deepEqual(result.rows.map((row) => row.label), ['B', 'C', 'a']);
});

test('sort with non-array target returns data as-is', () => {
  const node = {
    id: 's',
    type: 'sort' as const,
    order: 0,
    config: { arrayPath: '', sortField: 'price', order: 'asc' as const },
  };
  const input = { price: 10, name: 'x' };
  assert.deepEqual(applyNode(input, node), input);
});

test('map skips null-valued fields (backend parity)', () => {
  const node = {
    id: 'm',
    type: 'map' as const,
    order: 0,
    config: { mappings: [{ from: 'oldName', to: 'newName' }] },
  };
  const result = applyNode({ oldName: null }, node) as { oldName: unknown; newName?: unknown };
  assert.equal(result.oldName, null);
  assert.equal(result.newName, undefined);
});

test('resolveVariables matches backend VariableResolver semantics', () => {
  // 与后端一致：key 为空/字面量 "null" 跳过、value 为 JSON null（undefined/null）跳过；
  // value 为空串或字符串 "null" 时照常替换
  const variables = [
    { key: 'a', value: 'null' },
    { key: 'null', value: 'x' },
    { key: 'b', value: '$&injected' },
    { key: 'c', value: '' },
  ];
  assert.equal(resolveVariables('{{a}}-{{null}}-{{b}}-{{c}}', variables), 'null-{{null}}-$&injected-');
  assert.equal(resolveVariables('{{missing}}', variables), '{{missing}}');
});

test('evalArithmetic matches backend Arith quirks', async () => {
  const { applyNode } = await import('../src/lib/orchestration-engine');
  const computeWith = (expression: string, data: Record<string, unknown>, context?: Record<string, unknown>) =>
    applyNode(data, { id: 'c', type: 'compute', order: 0, config: { computations: [{ field: 'out', expression }] } }, context) as { out: unknown };

  // 除零 → Infinity / 0÷0 → NaN（IEEE 双精度，两侧一致）
  assert.equal(computeWith('{{a}} / 0', { a: 1 }).out, Infinity);
  assert.equal(computeWith('{{a}} / {{b}}', { a: 0, b: 0 }).out, NaN);
  // 单个一元负号
  assert.equal(computeWith('-{{a}}', { a: 3 }).out, -3);
  // 缺右括号：后端 Arith 吞掉并求值（含 {{}} 才进入求值门）
  assert.equal(computeWith('({{a}}+2', { a: 1 }).out, 3);
  // 连续一元符号：factor 消费一个符号后 parseDouble 空串抛错 → 回退替换后文本
  assert.equal(computeWith('-{{a}}-3', { a: 5 }).out, -8);
  // 缺失字段替换为 undefined 后数字门不过 → 回退替换后文本
  assert.equal(computeWith('{{a}}{{missing}}-3', { a: 5 }).out, '5undefined-3');
  // 多占位符空格拼接（后端去空格后 "12" → 12.0；注意 Jackson 整数为 1/2）
  assert.equal(computeWith('{{a}} {{b}}', { a: 1, b: 2 }).out, 12);
  // 大数字：后端 Double.toString 走科学计数法，过不了数字门 → 回退替换后文本
  assert.equal(computeWith('{{total}} * 0.1', { total: 12345678.9 }).out, '1.23456789E7 * 0.1');
  // 小于 1e7 的小数正常求值（IEEE 双精度精度损失两侧一致）
  assert.equal(computeWith('{{total}} * 0.1', { total: 12345.6 }).out, 1234.5600000000002);
});

test('filter include with empty-string path returns full data (backend parity)', () => {
  const node = {
    id: 'f',
    type: 'filter' as const,
    order: 0,
    config: { mode: 'include' as const, fields: [''] },
  };
  const input = { a: 1, b: 2 };
  assert.deepEqual(applyNode(input, node), input);
});

// 与 backend GoldenEngineTest.mapResolvesSourceAndParamRefsInFrom 同输入同断言（钉住两侧对齐）
test('map resolves $source and $param refs in from (backend parity)', () => {
  const result = applyOrchestration(
    { code: 0, message: 'ok' },
    {
      nodes: [{
        id: 'map_1',
        type: 'map',
        order: 0,
        config: {
          mappings: [
            { from: '$source.users.total', to: 'total' },
            { from: '$source.users.list', to: 'users' },
            { from: '$param.tenantId', to: 'tenant' },
          ],
        },
      }],
      edges: [
        { id: 'e1', source: '__input__', target: 'map_1' },
        { id: 'e2', source: 'map_1', target: '__output__' },
      ],
    },
    {
      $sources: { users: { total: 3, list: [{ id: 1 }, { id: 2 }] } },
      tenantId: 'acme',
    },
  ) as { code: number; message: string; total: number; users: unknown[]; tenant: string };
  assert.equal(result.code, 0);
  assert.equal(result.message, 'ok');
  assert.equal(result.total, 3);
  assert.equal(result.users.length, 2);
  assert.equal(result.tenant, 'acme');
});

// 与 backend GoldenEngineTest.mapSkipsMissingSourceRef 同输入同断言
test('map skips missing $source ref and keeps payload fields (backend parity)', () => {
  const result = applyOrchestration(
    { code: 0, keep: 'yes' },
    {
      nodes: [{
        id: 'map_1',
        type: 'map',
        order: 0,
        config: {
          mappings: [
            { from: '$source.extra.score', to: 'score' },
            { from: '$source.extra.missing', to: 'missing' },
          ],
        },
      }],
      edges: [
        { id: 'e1', source: '__input__', target: 'map_1' },
        { id: 'e2', source: 'map_1', target: '__output__' },
      ],
    },
    { $sources: { extra: { score: 9 } } },
  ) as { code: number; keep: string; score: number; missing?: unknown };
  assert.equal(result.code, 0);
  assert.equal(result.keep, 'yes');
  assert.equal(result.score, 9);
  assert.equal('missing' in result, false);
});

// 与 backend GoldenEngineTest.mapArrayItemMappingCopiesFromSourceArray 同输入同断言
test('map array-item mapping copies from $source array (backend parity)', () => {
  const result = applyOrchestration(
    { code: 0 },
    {
      nodes: [{
        id: 'map_1',
        type: 'map',
        order: 0,
        config: {
          mappings: [
            { from: '$source.users.data[].name', to: 'members[].name' },
          ],
        },
      }],
      edges: [
        { id: 'e1', source: '__input__', target: 'map_1' },
        { id: 'e2', source: 'map_1', target: '__output__' },
      ],
    },
    { $sources: { users: { data: [{ name: 'Alice' }, { name: 'Bob' }] } } },
  ) as { code: number; members: Array<{ name: string }> };
  assert.deepEqual(result.members, [{ name: 'Alice' }, { name: 'Bob' }]);
});

// 与 backend GoldenEngineTest.fetchNodesAboveLimitAreRejected 同输入同断言
test('fetch nodes above limit are rejected (backend parity)', () => {
  const config: OrchestrationConfig = {
    nodes: [
      { id: 'fa', type: 'fetch', order: 0, config: { sourceType: 'http', outputKey: 'a' } },
      { id: 'fb', type: 'fetch', order: 1, config: { sourceType: 'http', outputKey: 'b' } },
      { id: 'fc', type: 'fetch', order: 2, config: { sourceType: 'http', outputKey: 'c' } },
    ],
  };
  assert.throws(() => applyOrchestration({ ok: true }, config), /数据源转发节点最多支持 2 个/);
});

test('compute sourceField falls back to context when data field is null (backend parity)', () => {
  const node = {
    id: 'c',
    type: 'compute' as const,
    order: 0,
    config: { computations: [{ field: 'out', sourceField: 'x', expression: '' }] },
  };
  const result = applyNode({ x: null }, node, { x: 5 }) as { out: unknown };
  assert.equal(result.out, 5);
});


test('在分支汇合后追加和删除节点保留两路输入及已有连线', async () => {
  const { appendNodeToChain, removeWorkflowNode, resolveExecutionPlan, isSerialChain } =
    await import('../src/lib/orchestration-graph');
  const node = (id: string, order: number) => ({
    id, order, label: id, type: 'compute' as const, config: { computations: [] }, position: { x: order * 20, y: 100 },
  });
  const inputs = ['a', 'b'].map(id => ({ id: 'in-' + id, source: '__input__', target: id }));
  const graph = {
    nodes: [node('a', 0), node('b', 1)],
    edges: [...inputs, ...['a', 'b'].map(id => ({ id: 'out-' + id, source: id, target: '__output__' }))],
  };
  assert.equal(isSerialChain(graph), false);
  const appended = appendNodeToChain(graph, node('c', 2));
  assert.deepEqual(resolveExecutionPlan(appended).upstreams.c, ['a', 'b']);
  const restored = removeWorkflowNode(appended, 'c');
  assert.deepEqual(restored.nodes, graph.nodes);
  assert.deepEqual(restored.edges?.slice(0, 2), inputs);
  assert.deepEqual(resolveExecutionPlan(restored).finalNodeIds, ['a', 'b']);
  assert.equal(isSerialChain({ nodes: graph.nodes }), true);
});
