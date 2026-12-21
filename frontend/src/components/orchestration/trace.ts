import { OrchestrationNode, FilterNodeConfig, MapNodeConfig, ComputeNodeConfig, SortNodeConfig, FetchNodeConfig } from '@/lib/types';
import { fetchOutputKeyOf } from '@/lib/orchestration-engine';

export type TraceStatus = 'changed' | 'unchanged' | 'empty' | 'pending';

export interface TraceValueChange {
  path: string;
  before: string;
  after: string;
}

export interface TraceStep {
  id: string;
  kind: 'source' | 'node' | 'final';
  index?: number;
  node?: OrchestrationNode;
  status: TraceStatus;
  summary: string;
  shapeBefore: string;
  shapeAfter: string;
  fieldCountBefore: number;
  fieldCountAfter: number;
  rowCountBefore: number | null;
  rowCountAfter: number | null;
  added: string[];
  removed: string[];
  changed: TraceValueChange[];
  before: unknown;
  after: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function collectFieldPaths(value: unknown, prefix = ''): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    const objects = value.filter(isRecord);
    if (objects.length === 0) return prefix ? [prefix] : [];
    const fields = new Set<string>();
    for (const item of objects.slice(0, 10)) {
      for (const field of collectFieldPaths(item, '')) {
        fields.add(prefix ? `${prefix}[].${field}` : field);
      }
    }
    return [...fields];
  }
  if (!isRecord(value)) return prefix ? [prefix] : [];
  const fields: string[] = [];
  for (const key of Object.keys(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const child = value[key];
    if (Array.isArray(child) || isRecord(child)) {
      const nested = collectFieldPaths(child, path);
      if (nested.length === 0) fields.push(path);
      else fields.push(...nested);
    } else {
      fields.push(path);
    }
  }
  return fields;
}

function shapeOf(value: unknown): { label: string; rows: number | null } {
  if (value == null) return { label: '空', rows: null };
  if (Array.isArray(value)) return { label: `数组 ${value.length} 条`, rows: value.length };
  if (isRecord(value)) {
    const arrays = Object.values(value).filter(Array.isArray) as unknown[][];
    const rows = arrays.length === 1 ? arrays[0].length : null;
    return { label: rows == null ? '对象' : `对象 · ${rows} 条`, rows };
  }
  return { label: typeof value, rows: null };
}

function scalarMap(value: unknown, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  const visit = (current: unknown, path: string) => {
    if (Array.isArray(current)) {
      current.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    if (isRecord(current)) {
      for (const key of Object.keys(current)) {
        visit(current[key], path ? `${path}.${key}` : key);
      }
      return;
    }
    if (!path) return;
    result.set(path, current == null ? 'null' : typeof current === 'string' ? current : JSON.stringify(current));
  };
  visit(value, prefix);
  return result;
}

function describeNode(node: OrchestrationNode): string {
  if (node.type === 'filter') {
    const config = node.config as FilterNodeConfig;
    const action = config.mode === 'include' ? '保留' : '排除';
    return config.fields.length > 0 ? `${action} ${config.fields.length} 个字段` : '未配置筛选字段';
  }
  if (node.type === 'map') {
    const config = node.config as MapNodeConfig;
    if (config.mappings.length === 0) return '未配置字段映射';
    return config.mappings.slice(0, 3).map((item) => `${item.from || '?'} → ${item.to || '?'}`).join('，');
  }
  if (node.type === 'compute') {
    const config = node.config as ComputeNodeConfig;
    if (config.computations.length === 0) return '未配置新增字段';
    return `新增 ${config.computations.map((item) => item.field || '?').join('、')}`;
  }
  if (node.type === 'fetch') {
    const config = node.config as FetchNodeConfig;
    return `写入 $source.${fetchOutputKeyOf(node.id, config.outputKey)}`;
  }
  const config = node.config as SortNodeConfig;
  const order = config.order === 'asc' ? '升序' : '降序';
  const limit = config.limit ? `，限制 ${config.limit} 条` : '';
  return `按 ${config.sortField || '未设置'} ${order}${limit}`;
}

function diffValues(before: unknown, after: unknown): Pick<TraceStep, 'added' | 'removed' | 'changed' | 'status'> {
  const beforeFields = new Set(collectFieldPaths(before));
  const afterFields = new Set(collectFieldPaths(after));
  const added = [...afterFields].filter((path) => !beforeFields.has(path));
  const removed = [...beforeFields].filter((path) => !afterFields.has(path));
  const beforeScalars = scalarMap(before);
  const afterScalars = scalarMap(after);
  const changed: TraceValueChange[] = [];
  for (const [path, next] of afterScalars) {
    const previous = beforeScalars.get(path);
    if (previous !== undefined && previous !== next) {
      changed.push({ path, before: previous, after: next });
    }
  }
  const empty = after == null || (Array.isArray(after) && after.length === 0);
  const status: TraceStatus = empty
    ? 'empty'
    : added.length || removed.length || changed.length || JSON.stringify(before) !== JSON.stringify(after)
      ? 'changed'
      : 'unchanged';
  return { added, removed, changed: changed.slice(0, 40), status };
}

function makeStep(
  id: string,
  kind: TraceStep['kind'],
  before: unknown,
  after: unknown,
  summary: string,
  extra: Partial<TraceStep> = {},
): TraceStep {
  const beforeShape = shapeOf(before);
  const afterShape = shapeOf(after);
  const diff = diffValues(before, after);
  return {
    id,
    kind,
    status: diff.status,
    summary,
    shapeBefore: beforeShape.label,
    shapeAfter: afterShape.label,
    fieldCountBefore: collectFieldPaths(before).length,
    fieldCountAfter: collectFieldPaths(after).length,
    rowCountBefore: beforeShape.rows,
    rowCountAfter: afterShape.rows,
    added: diff.added,
    removed: diff.removed,
    changed: diff.changed,
    before,
    after,
    ...extra,
  };
}

export function buildTraceSteps(
  inputData: unknown,
  nodes: OrchestrationNode[],
  nodeResults: Record<string, unknown>,
): TraceStep[] {
  const steps: TraceStep[] = [
    makeStep('source', 'source', undefined, inputData, '原始接口输出'),
  ];
  let previous: unknown = inputData;
  let executed = true;
  nodes.forEach((node, index) => {
    if (!(node.id in nodeResults)) {
      executed = false;
    }
    if (!executed) {
      steps.push({
        id: node.id,
        kind: 'node',
        index: index + 1,
        node,
        status: 'pending',
        summary: '未执行',
        shapeBefore: shapeOf(previous).label,
        shapeAfter: '未执行',
        fieldCountBefore: collectFieldPaths(previous).length,
        fieldCountAfter: 0,
        rowCountBefore: shapeOf(previous).rows,
        rowCountAfter: null,
        added: [],
        removed: [],
        changed: [],
        before: previous,
        after: undefined,
      });
      return;
    }
    const after = nodeResults[node.id];
    steps.push(makeStep(node.id, 'node', previous, after, describeNode(node), { index: index + 1, node }));
    previous = after;
  });
  const finalShape = shapeOf(previous);
  steps.push(makeStep('final', 'final', inputData, previous, `最终输出 · ${finalShape.label} · ${collectFieldPaths(previous).length} 个字段`));
  return steps;
}
