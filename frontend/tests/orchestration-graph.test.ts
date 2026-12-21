import assert from 'node:assert/strict';
import test from 'node:test';
import { appendNodeToChain, ensureGraph, INPUT_NODE_ID, OUTPUT_NODE_ID } from '../src/lib/orchestration-graph';
import type { OrchestrationConfig, OrchestrationEdge } from '../src/lib/types';

const nodes: OrchestrationConfig['nodes'] = [
  { id: 'map_1', type: 'map', order: 0, config: { mappings: [{ from: 'code', to: 'c' }] } },
  { id: 'filter_1', type: 'filter', order: 1, config: { mode: 'include', fields: ['c'] } },
];

// 经 API / 导入写入的编排，连线不带 id；画布拿 id 当 React key
test('ensureGraph 给没有 id 的连线补上稳定且不重复的 id', () => {
  const edges = [
    { source: INPUT_NODE_ID, target: 'map_1' },
    { source: 'map_1', target: 'filter_1' },
    { source: 'filter_1', target: OUTPUT_NODE_ID },
  ] as OrchestrationEdge[];
  const ids = ensureGraph({ nodes, edges }).edges!.map((edge) => edge.id);
  assert.deepEqual(ids, ['e___input___map_1', 'e_map_1_filter_1', 'e_filter_1___output__']);
  // 每次渲染都会重算，补出来的 id 必须稳定，否则连线会被反复重建
  assert.deepEqual(ensureGraph({ nodes, edges }).edges!.map((edge) => edge.id), ids);
  // 已有的 id 原样保留；同一对节点的重复连线各拿各的 id
  const mixed = [
    { id: 'keep', source: 'map_1', target: 'filter_1' },
    { source: 'map_1', target: 'filter_1' },
    { source: 'map_1', target: 'filter_1' },
  ] as OrchestrationEdge[];
  assert.deepEqual(ensureGraph({ nodes, edges: mixed }).edges!.map((edge) => edge.id), ['keep', 'e_map_1_filter_1', 'e_map_1_filter_1_2']);
  // 结构性改动保存的是 ensureGraph 的结果：补出来的 id 要随配置一起落库
  const appended = appendNodeToChain({ nodes, edges }, { id: 'sort_1', type: 'sort', order: 2, config: { arrayPath: '', sortField: 'c', order: 'asc' } });
  assert.ok(appended.edges!.every((edge) => edge.id), '新增节点后每条连线都要有 id');
});
