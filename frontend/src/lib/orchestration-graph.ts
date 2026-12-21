import { nanoid } from 'nanoid/non-secure';
import { CanvasPosition, OrchestrationConfig, OrchestrationEdge, OrchestrationNode } from './types';

export const INPUT_NODE_ID = '__input__';
export const OUTPUT_NODE_ID = '__output__';

export const NODE_CARD_WIDTH = 250;
export const NODE_CARD_HEIGHT = 148;
export const NODE_GAP = 96;
export const NODE_ROW_Y = 72;
export const ENDPOINT_SIZE = 80;
/** 串行链画布每行展示的处理节点数 */
export const CHAIN_NODES_PER_ROW = 5;

export interface ExecutionPlan {
  /** Node ids in execution order; only nodes reachable from INPUT are included. */
  order: string[];
  /** Independent groups: nodes in one layer do not depend on each other and can run together. */
  layers: string[][];
  /** Data predecessors of each executed node. Empty means it reads the raw INPUT. */
  upstreams: Record<string, string[]>;
  /** First data predecessor, kept for single-upstream callers. */
  upstream: Record<string, string | undefined>;
  /** Nodes whose outputs are merged into the final result. Empty means the raw INPUT. */
  finalNodeIds: string[];
  /** Last final node, used when appending to the main chain. */
  finalNodeId: string | null;
  /** Nodes that exist but are never executed. */
  unreachable: string[];
  /** Whether a cycle prevented some reachable nodes from executing. */
  hasCycle: boolean;
  /** Whether an edge feeds OUTPUT. */
  outputConnected: boolean;
}

const ROW_GAP = 56;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Combine parallel branch outputs. Objects are shallow-merged without overwriting; other shapes are wrapped. */
export function mergeBranchResults(values: unknown[]): unknown {
  if (values.length === 0) return undefined;
  if (values.length === 1) return values[0];
  if (values.every(isRecord)) {
    const merged: Record<string, unknown> = {};
    for (const record of values) {
      for (const [key, value] of Object.entries(record as Record<string, unknown>)) {
        // hasOwn 判重与 Java putIfAbsent 语义一致（in 会命中原型链，toString 等字段会被误丢弃）
        if (!Object.hasOwn(merged, key)) merged[key] = value;
      }
    }
    return merged;
  }
  return Object.fromEntries(values.map((value, index) => [`branch${index + 1}`, value]));
}

function sortByOrder(nodes: OrchestrationNode[]): OrchestrationNode[] {
  return [...nodes].sort((a, b) => a.order - b.order);
}

export function linearEdges(nodes: OrchestrationNode[]): OrchestrationEdge[] {
  const sorted = sortByOrder(nodes);
  const chain = [INPUT_NODE_ID, ...sorted.map((node) => node.id), OUTPUT_NODE_ID];
  return chain.slice(1).map((target, index) => ({
    id: `e_${chain[index]}_${target}`,
    source: chain[index],
    target,
  }));
}

/** Edges written through the API or an import may carry no id; the canvas uses it as the React key, so derive a stable unique one. */
function withEdgeIds(edges: OrchestrationEdge[]): OrchestrationEdge[] {
  const used = new Set<string>();
  return edges.map((edge) => {
    const base = `e_${edge.source}_${edge.target}`;
    let id = edge.id || base;
    for (let n = 2; used.has(id); n += 1) id = `${base}_${n}`;
    used.add(id);
    return id === edge.id ? edge : { ...edge, id };
  });
}

export function resolveExecutionPlan(config: OrchestrationConfig): ExecutionPlan {
  const nodes = sortByOrder(config.nodes || []);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = (config.edges ?? linearEdges(nodes))
    .filter((edge) => (edge.source === INPUT_NODE_ID || nodeIds.has(edge.source))
      && (edge.target === OUTPUT_NODE_ID || nodeIds.has(edge.target))
      && edge.source !== edge.target);

  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    outgoing.set(edge.source, [...(outgoing.get(edge.source) || []), edge.target]);
    incoming.set(edge.target, [...(incoming.get(edge.target) || []), edge.source]);
  }

  const reachable = new Set<string>();
  const queue = [INPUT_NODE_ID];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of outgoing.get(current) || []) {
      if (next === OUTPUT_NODE_ID || reachable.has(next)) continue;
      reachable.add(next);
      queue.push(next);
    }
  }

  const indegree = new Map<string, number>();
  for (const id of reachable) {
    indegree.set(id, (incoming.get(id) || []).filter((source) => reachable.has(source)).length);
  }
  const ready = nodes.filter((node) => reachable.has(node.id) && indegree.get(node.id) === 0).map((node) => node.id);
  const order: string[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    order.push(current);
    for (const next of outgoing.get(current) || []) {
      if (!reachable.has(next)) continue;
      const remaining = (indegree.get(next) || 0) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) ready.push(next);
    }
  }

  const upstreams: Record<string, string[]> = {};
  const upstream: Record<string, string | undefined> = {};
  const rank = new Map<string, number>();
  for (const id of order) {
    const sources = (incoming.get(id) || []).filter((source) => order.includes(source));
    upstreams[id] = sources;
    upstream[id] = sources[0];
    rank.set(id, sources.length === 0 ? 0 : 1 + Math.max(...sources.map((source) => rank.get(source) ?? 0)));
  }
  const layers: string[][] = [];
  for (const id of order) {
    const layer = rank.get(id) ?? 0;
    (layers[layer] ||= []).push(id);
  }

  const outputSources = (incoming.get(OUTPUT_NODE_ID) || []).filter((source) => source === INPUT_NODE_ID || order.includes(source));
  const outputNodes = outputSources.filter((source) => source !== INPUT_NODE_ID);
  const finalNodeIds = outputSources.length > 0
    ? outputNodes
    : (order.length > 0 ? [order[order.length - 1]] : []);

  return {
    order,
    layers: layers.filter((layer) => layer && layer.length > 0),
    upstreams,
    upstream,
    finalNodeIds,
    finalNodeId: finalNodeIds.length > 0 ? finalNodeIds[finalNodeIds.length - 1] : null,
    unreachable: nodes.filter((node) => !order.includes(node.id)).map((node) => node.id),
    hasCycle: order.length < reachable.size,
    outputConnected: outputSources.length > 0,
  };
}

export function collectAncestors(config: OrchestrationConfig, nodeId: string): Set<string> {
  const edges = config.edges ?? linearEdges(config.nodes || []);
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    incoming.set(edge.target, [...(incoming.get(edge.target) || []), edge.source]);
  }
  const ancestors = new Set<string>();
  const queue = [nodeId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const source of incoming.get(current) || []) {
      if (source === INPUT_NODE_ID || ancestors.has(source)) continue;
      ancestors.add(source);
      queue.push(source);
    }
  }
  return ancestors;
}

export function defaultNodePosition(index: number): CanvasPosition {
  return { x: 24 + ENDPOINT_SIZE + NODE_GAP + index * (NODE_CARD_WIDTH + NODE_GAP), y: NODE_ROW_Y };
}

export function defaultInputPosition(): CanvasPosition {
  return { x: 24, y: NODE_ROW_Y + (NODE_CARD_HEIGHT - ENDPOINT_SIZE) / 2 };
}

export function defaultOutputPosition(nodeCount: number): CanvasPosition {
  const lastNodeRight = nodeCount > 0
    ? defaultNodePosition(nodeCount - 1).x + NODE_CARD_WIDTH
    : 24 + ENDPOINT_SIZE;
  return { x: lastNodeRight + NODE_GAP, y: NODE_ROW_Y + (NODE_CARD_HEIGHT - ENDPOINT_SIZE) / 2 };
}

/** Fill in edges (and their ids) and positions for configs that were saved as a linear chain or written without them. */
export function ensureGraph(config: OrchestrationConfig): OrchestrationConfig {
  const nodes = sortByOrder(config.nodes || []);
  const edges = withEdgeIds(config.edges ?? linearEdges(nodes));
  const positionedNodes = nodes.map((node, index) => node.position ? node : { ...node, position: defaultNodePosition(index) });
  return {
    ...config,
    nodes: positionedNodes,
    edges,
    layout: {
      input: config.layout?.input || defaultInputPosition(),
      output: config.layout?.output || defaultOutputPosition(nodes.length),
    },
  };
}

/**
 * 串行链网格布局：处理节点按 order 从左到右排列，每行 CHAIN_NODES_PER_ROW 个，
 * 超出换到下一行；INPUT 在第一行左侧，OUTPUT 跟在最后一个节点所在行的行尾。
 */
export function chainGridLayout(config: OrchestrationConfig): OrchestrationConfig {
  const nodes = sortByOrder(config.nodes || []);
  const startX = 24 + ENDPOINT_SIZE + NODE_GAP;
  const columnPitch = NODE_CARD_WIDTH + NODE_GAP;
  const rowPitch = NODE_CARD_HEIGHT + ROW_GAP;
  const positions = new Map<string, CanvasPosition>();
  nodes.forEach((node, index) => {
    positions.set(node.id, {
      x: startX + (index % CHAIN_NODES_PER_ROW) * columnPitch,
      y: NODE_ROW_Y + Math.floor(index / CHAIN_NODES_PER_ROW) * rowPitch,
    });
  });
  const lastIndex = nodes.length - 1;
  const lastRow = Math.max(0, Math.floor(lastIndex / CHAIN_NODES_PER_ROW));
  const lastRight = lastIndex >= 0
    ? positions.get(nodes[lastIndex].id)!.x + NODE_CARD_WIDTH
    : 24 + ENDPOINT_SIZE;
  return {
    ...config,
    nodes: nodes.map((node) => ({ ...node, position: positions.get(node.id)! })),
    layout: {
      input: { x: 24, y: NODE_ROW_Y + (NODE_CARD_HEIGHT - ENDPOINT_SIZE) / 2 },
      output: { x: lastRight + NODE_GAP, y: NODE_ROW_Y + lastRow * rowPitch + (NODE_CARD_HEIGHT - ENDPOINT_SIZE) / 2 },
    },
  };
}

/** 只有连线与列表顺序完全等价时才能使用串行重排。旧配置未存 edges 时按 order 执行。 */
export function isSerialChain(config: OrchestrationConfig): boolean {
  if (!config.edges) return true;
  const expected = linearEdges(config.nodes);
  const links = new Map(config.edges.map(edge => [edge.source, edge.target]));
  return config.edges.length === expected.length && expected.every(edge => links.get(edge.source) === edge.target);
}

/** 删除节点时仅桥接它的直接上下游，保留其他边及其 ID。 */
export function removeWorkflowNode(config: OrchestrationConfig, id: string): OrchestrationConfig {
  const edges = config.edges ?? linearEdges(config.nodes);
  const remaining = edges.filter(edge => edge.source !== id && edge.target !== id);
  for (const incoming of edges.filter(edge => edge.target === id)) {
    for (const outgoing of edges.filter(edge => edge.source === id)) {
      if (!remaining.some(edge => edge.source === incoming.source && edge.target === outgoing.target)) {
        remaining.push({ id: nanoid(), source: incoming.source, target: outgoing.target });
      }
    }
  }
  const updated = { ...config, nodes: config.nodes.filter(node => node.id !== id), edges: remaining };
  return isSerialChain(config) ? chainGridLayout(syncOrderWithPlan(updated)) : updated;
}

/** @deprecated 串行链画布下即网格布局，保留名字供既有调用方使用。 */
export function tidyLayout(config: OrchestrationConfig): OrchestrationConfig {
  return chainGridLayout(config);
}

/** Append a node to the tail of the main chain (before OUTPUT) and return the rewired config. */
export function appendNodeToChain(config: OrchestrationConfig, node: OrchestrationNode): OrchestrationConfig {
  const graph = ensureGraph(config);
  const previous = graph.edges ?? [];
  const parents = previous.filter(edge => edge.target === OUTPUT_NODE_ID).map(edge => edge.source);
  if (!parents.length) parents.push(resolveExecutionPlan(graph).finalNodeId || INPUT_NODE_ID);
  const edges = previous.filter(edge => edge.target !== OUTPUT_NODE_ID);
  for (const source of new Set(parents)) {
    edges.push({ id: nanoid(), source, target: node.id });
  }
  edges.push({ id: `e_${node.id}_${OUTPUT_NODE_ID}`, source: node.id, target: OUTPUT_NODE_ID });
  const position = node.position || defaultNodePosition(graph.nodes.length);
  const outputPosition = graph.layout?.output || defaultOutputPosition(graph.nodes.length + 1);
  const nextOutput = outputPosition.x < position.x + NODE_CARD_WIDTH + 40
    ? { x: position.x + NODE_CARD_WIDTH + 80, y: outputPosition.y }
    : outputPosition;
  return {
    ...graph,
    nodes: [...graph.nodes, { ...node, position }],
    edges,
    layout: { ...graph.layout, output: nextOutput },
  };
}

/** Re-number `order` to follow execution order so linear consumers stay consistent. */
export function syncOrderWithPlan(config: OrchestrationConfig): OrchestrationConfig {
  const plan = resolveExecutionPlan(config);
  const rank = new Map<string, number>();
  plan.order.forEach((id, index) => rank.set(id, index));
  plan.unreachable.forEach((id, index) => rank.set(id, plan.order.length + index));
  return {
    ...config,
    nodes: (config.nodes || []).map((node) => ({ ...node, order: rank.get(node.id) ?? node.order })),
  };
}
