'use client';

import { usePageHelp } from './PageHelpContext';
import FormSelect from '@/components/FormSelect';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { flattenAIModelSelections, getAIModelSelectionKey, getDefaultAIModelSelection } from '@/lib/ai-models';
import {
  AIModelProfile,
  AIModelSelection,
  ApiForwardTargetType,
  OrchestrationConfig,
  OrchestrationNode,
  OrchestrationNodeType,
  FilterNodeConfig,
  MapNodeConfig,
  ComputeNodeConfig,
  SortNodeConfig,
  FetchNodeConfig,
  CustomParamDef,
  ParamBinding,
  CanvasPosition,
} from '@/lib/types';
import {
  appendNodeToChain,
  isSerialChain,
  removeWorkflowNode,
  chainGridLayout,
  collectAncestors,
  ensureGraph,
  linearEdges,
  mergeBranchResults,
  resolveExecutionPlan,
  syncOrderWithPlan,
  tidyLayout,
} from '@/lib/orchestration-graph';
import { applyNode, fetchOutputKeyOf, MAX_FETCH_NODES } from '@/lib/orchestration-engine';
import { useConfirm } from './ConfirmDialog';
import { Icons } from './Icons';
import styles from './orchestration.module.css';
import NodeDrawer from './orchestration/NodeDrawer';
import NodeConfigDrawer from './orchestration/NodeConfigDrawer';
import TrialDrawer, { TrialTab } from './orchestration/TrialDrawer';
import TraceTimeline from './orchestration/TraceTimeline';
import ChatBubble from './orchestration/ChatBubble';
import FetchConfigEditor from './orchestration/FetchConfigEditor';
import JsonDiffView from './orchestration/JsonDiffView';
import FlowCanvas, { nodeMetaOf } from './orchestration/FlowCanvas';
import ParamsPanel from './orchestration/ParamsPanel';

const EMPTY_NODES: OrchestrationNode[] = [];

const NODE_TYPE_META: Record<OrchestrationNodeType, { icon: React.ReactNode; label: string; color: string }> = {
  filter: { icon: <Icons.Search size={14} />, label: '数据筛选', color: 'filter' },
  map: { icon: <Icons.Refresh size={14} />, label: '字段映射', color: 'map' },
  compute: { icon: <Icons.Zap size={14} />, label: '字段新增', color: 'compute' },
  sort: { icon: <Icons.Activity size={14} />, label: '排序限制', color: 'sort' },
  join: { icon: <Icons.Layers size={14} />, label: '按键关联', color: 'map' },
  output: { icon: <Icons.Box size={14} />, label: '结果组装', color: 'compute' },
  fetch: { icon: <Icons.Globe size={14} />, label: '数据源转发', color: 'fetch' },
};

// 节点类型来自已保存的配置，可能是当前版本不认识的值：取元信息统一走兜底，避免整页崩溃
const nodeMeta = (type: string) => nodeMetaOf(NODE_TYPE_META, type);

const TARGET_TYPE_LABEL: Record<ApiForwardTargetType, string> = {
  'api-client': 'API 接入 (第三方接口)',
  mock: 'Mock 接口 (内部模拟)',
  'db-api': 'DB API (数据库接口)',
};

interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  error?: boolean;
  diffLines?: string[];
}

interface ValidationIssue {
  severity: 'warning' | 'error';
  message: string;
  nodeId?: string;
}

type AiChatMode = 'general' | 'fix-validation';

const AI_CHAT_SUGGESTIONS = [
  '保留核心字段并整理输出结构',
  '把列表按时间倒序，只保留最近 20 条',
  '新增计算字段，组合多个字段生成展示文案',
];

function createDefaultConfig(type: OrchestrationNodeType): OrchestrationNode['config'] {
  switch (type) {
    case 'join': return { left: 'data', right: '$source.lookup', leftKey: 'id', rightKey: 'id', as: 'match' };
    case 'output': return { mode: 'replace', fields: { id: 'id' } };
    case 'filter': return { mode: 'include', fields: [] };
    case 'map': return { mappings: [] };
    case 'compute': return { computations: [] };
    case 'sort': return { arrayPath: '', sortField: '', order: 'asc', limit: undefined };
    case 'fetch': return { sourceType: 'api-client', outputKey: '', targetId: '', paramBindings: [], method: 'GET', url: '', headers: [], body: '', mergeToData: true };
  }
}

function generateNodeId(): string {
  return 'n_' + Math.random().toString(36).substring(2, 9);
}

function generateChatMessageId(): string {
  return 'm_' + Math.random().toString(36).substring(2, 9);
}

function getModelOptionLabel(model: AIModelSelection): string {
  return `${model.profileName} / ${model.modelId}`;
}

function parseSseBlocks(buffer: string): { events: Array<{ event: string; data: string }>; rest: string } {
  const events: Array<{ event: string; data: string }> = [];
  let remaining = buffer;

  let boundaryIndex = remaining.indexOf('\n\n');
  while (boundaryIndex !== -1) {
    const block = remaining.slice(0, boundaryIndex);
    remaining = remaining.slice(boundaryIndex + 2);

    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim() || 'message';
      const data = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');

      if (data) {
        events.push({ event, data });
      }
    }

    boundaryIndex = remaining.indexOf('\n\n');
  }

  return { events, rest: remaining };
}

function preserveFetchNodes(previous: OrchestrationNode[], next: OrchestrationNode[]): OrchestrationNode[] {
  const previousFetches = previous.filter((node) => node.type === 'fetch');
  const remaining = new Map(previousFetches.map((node) => [node.id, node]));
  const kept = next.flatMap((node) => {
    if (node.type !== 'fetch') return [node];
    const original = remaining.get(node.id);
    if (!original) return [];
    remaining.delete(node.id);
    return [{ ...node, label: original.label, config: original.config }];
  });
  return [...kept, ...remaining.values()].map((node, index) => ({ ...node, order: index }));
}

function summarizeWorkflowDiff(previous: OrchestrationConfig, next: OrchestrationConfig): string[] {
  const previousNodes = previous.nodes || [];
  const nextNodes = next.nodes || [];
  const previousMap = new Map(previousNodes.map((node) => [node.id, node]));
  const nextMap = new Map(nextNodes.map((node) => [node.id, node]));
  const lines: string[] = [];

  const addedNodes = nextNodes.filter((node) => !previousMap.has(node.id));
  const removedNodes = previousNodes.filter((node) => !nextMap.has(node.id));
  const changedNodes = nextNodes.filter((node) => {
    const previousNode = previousMap.get(node.id);
    if (!previousNode) return false;
    return previousNode.label !== node.label
      || previousNode.order !== node.order
      || JSON.stringify(previousNode.config) !== JSON.stringify(node.config);
  });

  if (addedNodes.length > 0) {
    lines.push(`新增 ${addedNodes.length} 个节点：${addedNodes.slice(0, 3).map((node) => node.label || nodeMeta(node.type).label).join('、')}${addedNodes.length > 3 ? '…' : ''}`);
  }
  if (removedNodes.length > 0) {
    lines.push(`删除 ${removedNodes.length} 个节点：${removedNodes.slice(0, 3).map((node) => node.label || nodeMeta(node.type).label).join('、')}${removedNodes.length > 3 ? '…' : ''}`);
  }
  if (changedNodes.length > 0) {
    lines.push(`修改 ${changedNodes.length} 个节点：${changedNodes.slice(0, 3).map((node) => node.label || nodeMeta(node.type).label).join('、')}${changedNodes.length > 3 ? '…' : ''}`);
  }
  if (lines.length === 0) {
    lines.push('未检测到结构差异，可能仅做了细微标准化或说明性修复。');
  }

  return lines;
}

function normalizeSortFieldValue(sortField: string, arrayPath: string): string {
  const normalizedSortField = normalizePath(sortField || '');
  const normalizedArrayPath = normalizePath(arrayPath || '');

  if (!normalizedSortField) return '';
  if (normalizedArrayPath && normalizedSortField.startsWith(`${normalizedArrayPath}.`)) {
    return normalizedSortField.slice(normalizedArrayPath.length + 1);
  }
  if (normalizedSortField.startsWith('[].')) {
    return normalizedSortField.slice(3);
  }
  return normalizedSortField;
}

function rebasePathPrefix(path: string, fromPrefix: string, toPrefix: string): string {
  if (!path || !fromPrefix || !toPrefix || fromPrefix === toPrefix) return path;
  if (path === fromPrefix) return toPrefix;
  if (path.startsWith(`${fromPrefix}[].`)) {
    return `${toPrefix}[].${path.slice(fromPrefix.length + 3)}`;
  }
  if (path.startsWith(`${fromPrefix}.`)) {
    return `${toPrefix}.${path.slice(fromPrefix.length + 1)}`;
  }
  return path;
}

function extractArrayPrefixes(paths: string[]): string[] {
  return Array.from(
    new Set(
      paths
        .filter((path) => path.includes('[].'))
        .map((path) => path.slice(0, path.indexOf('[].')))
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

function normalizeSortNodeConfig(config: SortNodeConfig): { config: SortNodeConfig; changed: boolean } {
  const rawArrayPath = normalizePath(config.arrayPath || '');
  const rawSortField = normalizePath(config.sortField || '');

  if (!rawSortField) {
    const nextArrayPath = rawArrayPath;
    const changed = nextArrayPath !== (config.arrayPath || '');
    return {
      config: {
        ...config,
        arrayPath: nextArrayPath,
      },
      changed,
    };
  }

  let nextArrayPath = rawArrayPath;
  let nextSortField = rawSortField;

  if (!nextArrayPath && rawSortField.includes('[].')) {
    const markerIndex = rawSortField.indexOf('[].');
    nextArrayPath = rawSortField.slice(0, markerIndex);
    nextSortField = rawSortField.slice(markerIndex + 3);
  } else {
    nextSortField = normalizeSortFieldValue(rawSortField, nextArrayPath);
  }

  const changed = nextArrayPath !== (config.arrayPath || '') || nextSortField !== (config.sortField || '');

  return {
    config: {
      ...config,
      arrayPath: nextArrayPath,
      sortField: nextSortField,
    },
    changed,
  };
}

function normalizeWorkflowConfig(config: OrchestrationConfig): { config: OrchestrationConfig; changes: string[] } {
  const changes: string[] = [];

  const nodes = config.nodes.map((node) => {
    if (node.type === 'fetch') {
      // 输出变量 UI 已下线：未显式配置时按节点 id 自动生成，保证库内配置自洽；合并到主数据默认开启
      const cfg = node.config as FetchNodeConfig;
      const outputKey = fetchOutputKeyOf(node.id, cfg.outputKey);
      if (cfg.outputKey === outputKey && cfg.mergeToData === true) return node;
      return { ...node, config: { ...cfg, outputKey, mergeToData: true } };
    }

    if (node.type !== 'sort') return node;

    const normalized = normalizeSortNodeConfig(node.config as SortNodeConfig);
    if (!normalized.changed) return node;

    changes.push(`已修正排序节点“${node.label || '排序限制'}”的字段写法`);
    return {
      ...node,
      config: normalized.config,
    };
  });

  return {
    config: { ...config, nodes },
    changes,
  };
}

function projectFieldPathsByMappings(paths: string[], mappings: MapNodeConfig['mappings']): string[] {
  const projected = [...paths];

  for (const mapping of mappings) {
    if (!mapping.from || !mapping.to) continue;

    for (let i = 0; i < projected.length; i++) {
      projected[i] = rebasePathPrefix(projected[i], mapping.from, mapping.to);
    }
  }

  return Array.from(new Set(projected)).sort((a, b) => a.localeCompare(b));
}

export function validateWorkflowConfig(
  config: OrchestrationConfig,
  arrayFieldOptions: ArrayFieldOption[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const arrayPathSet = new Set(arrayFieldOptions.map((option) => normalizePath(option.arrayPath || '')));

  for (const node of config.nodes) {
    const label = node.label || nodeMeta(node.type).label;

    if (node.type === 'filter') {
      const cfg = node.config as FilterNodeConfig;
      if (!cfg.fields || cfg.fields.length === 0) {
        issues.push({ severity: 'warning', message: `节点“${label}”尚未选择字段`, nodeId: node.id });
      }
      continue;
    }

    if (node.type === 'map') {
      const cfg = node.config as MapNodeConfig;
      if (!cfg.mappings || cfg.mappings.length === 0) {
        issues.push({ severity: 'warning', message: `节点“${label}”尚未配置映射规则`, nodeId: node.id });
        continue;
      }

      const invalidMapping = cfg.mappings.find((mapping) => !mapping.from || !mapping.to);
      if (invalidMapping) {
        issues.push({ severity: 'error', message: `节点“${label}”存在未填完整的映射规则`, nodeId: node.id });
      }
      continue;
    }

    if (node.type === 'compute') {
      const cfg = node.config as ComputeNodeConfig;
      if (!cfg.computations || cfg.computations.length === 0) {
        issues.push({ severity: 'warning', message: `节点“${label}”尚未配置计算规则`, nodeId: node.id });
        continue;
      }

      for (const computation of cfg.computations) {
        if (!computation.field) {
          issues.push({ severity: 'error', message: `节点“${label}”存在缺少目标字段的计算规则`, nodeId: node.id });
          break;
        }
        if (!computation.expression && !computation.sourceField) {
          issues.push({ severity: 'error', message: `节点“${label}”存在缺少数据来源和表达式的计算规则`, nodeId: node.id });
          break;
        }
        if (computation.field.includes('[') && !computation.field.includes('[].')) {
          issues.push({ severity: 'warning', message: `节点“${label}”的目标字段“${computation.field}”建议使用 list[].field 形式`, nodeId: node.id });
          break;
        }
      }
      continue;
    }

    if (node.type === 'sort') {
      const cfg = normalizeSortNodeConfig(node.config as SortNodeConfig).config;
      if (!cfg.sortField) {
        issues.push({ severity: 'error', message: `节点“${label}”尚未选择排序字段`, nodeId: node.id });
        continue;
      }

      const normalizedArrayPath = normalizePath(cfg.arrayPath || '');
      if (normalizedArrayPath && arrayFieldOptions.length > 0 && !arrayPathSet.has(normalizedArrayPath)) {
        issues.push({ severity: 'warning', message: `节点“${label}”的数组路径“${cfg.arrayPath}”未在当前输出中识别到`, nodeId: node.id });
        continue;
      }

      const selectedArray = arrayFieldOptions.find((option) => normalizePath(option.arrayPath || '') === normalizedArrayPath);
      if (selectedArray && cfg.sortField && !selectedArray.itemFields.includes(cfg.sortField)) {
        issues.push({ severity: 'warning', message: `节点“${label}”的排序字段“${cfg.sortField}”不在数组项字段列表中`, nodeId: node.id });
      }
      continue;
    }

    if (node.type === 'fetch') {
      const cfg = node.config as FetchNodeConfig;
      if (cfg.sourceType === 'http') {
        if (!cfg.url?.trim()) {
          issues.push({ severity: 'error', message: `节点“${label}”尚未填写请求地址`, nodeId: node.id });
        }
      } else if (!cfg.targetId) {
        issues.push({ severity: 'error', message: `节点“${label}”尚未选择目标接口`, nodeId: node.id });
      }
      if (cfg.cache?.enabled) {
        if (!cfg.cache.instanceId?.trim()) {
          issues.push({ severity: 'error', message: `节点“${label}”的结果缓存已开启，请选择 Redis 数据源`, nodeId: node.id });
        }
        if (!cfg.cache.keyRule?.trim()) {
          issues.push({ severity: 'error', message: `节点“${label}”的结果缓存已开启，请填写缓存 Key 规则`, nodeId: node.id });
        }
        if (cfg.cache.expireSeconds !== undefined && (!Number.isFinite(cfg.cache.expireSeconds) || cfg.cache.expireSeconds <= 0)) {
          issues.push({ severity: 'error', message: `节点“${label}”的缓存过期时间必须是大于 0 的整数`, nodeId: node.id });
        }
      }
      continue;
    }
  }

  const fetchCount = config.nodes.filter((node) => node.type === 'fetch').length;
  if (fetchCount > MAX_FETCH_NODES) {
    issues.push({ severity: 'error', message: `数据源转发节点最多支持 ${MAX_FETCH_NODES} 个，当前已配置 ${fetchCount} 个` });
  }

  if (config.nodes.length > 0) {
    const plan = resolveExecutionPlan(config);
    if (plan.hasCycle) {
      issues.push({ severity: 'error', message: '画布连线存在循环，请删除回环的连线' });
    }
    for (const nodeId of plan.unreachable) {
      const node = config.nodes.find((item) => item.id === nodeId);
      const label = node?.label || (node ? nodeMeta(node.type).label : nodeId);
      issues.push({ severity: 'warning', message: `节点“${label}”未接入 INPUT 主链路，运行时会被跳过`, nodeId });
    }
    if (!plan.outputConnected) {
      issues.push({ severity: 'warning', message: 'OUTPUT 尚未连线，将以主链路最后一个节点的结果作为输出' });
    }
  }

  return issues;
}

function buildPreviewParams(customParams: CustomParamDef[], baseParams: Record<string, string>): Record<string, string> {
  const merged: Record<string, string> = { ...baseParams };
  for (const param of customParams) {
    if (merged[param.key] === undefined) {
      merged[param.key] = param.defaultValue || '';
    }
  }
  return merged;
}

interface ArrayFieldOption {
  arrayPath: string;
  itemFields: string[];
}

interface FieldTreeNode {
  key: string;
  path: string;
  children: FieldTreeNode[];
}

function compactFilterFieldsForTree(paths: string[]): string[] {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  return unique.filter((path) => !unique.some((other) => other.startsWith(`${path}[].`)));
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function normalizeFilterFieldsForConfig(fields: string[], availableFields: string[]): string[] {
  // 字段树同时展示已保存的勾选字段（数据源转发合并出的字段在未试运行前推导不出来，不能当成失效字段清掉）
  if (availableFields.length === 0) return Array.from(new Set(fields.filter(Boolean)));

  const compactFields = compactFilterFieldsForTree([...availableFields, ...fields]);
  const compactSet = new Set(compactFields);
  const normalized = new Set<string>();

  for (const field of fields) {
    if (!field) continue;
    if (compactSet.has(field)) {
      normalized.add(field);
      continue;
    }

    const childPrefix = field.endsWith('[]') ? `${field}.` : `${field}[].`;
    const children = compactFields.filter((path) => path.startsWith(childPrefix));
    for (const child of children) {
      normalized.add(child);
    }
  }

  return Array.from(normalized).sort((a, b) => a.localeCompare(b));
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizePath(path: string): string {
  return path.replace(/\[\]/g, '').trim().replace(/\.$/, '');
}

function buildFieldTree(paths: string[]): FieldTreeNode[] {
  type MutableNode = FieldTreeNode & { childMap: Map<string, MutableNode> };
  const rootMap = new Map<string, MutableNode>();

  for (const path of Array.from(new Set(paths.filter(Boolean)))) {
    const segments = path.split('.').filter(Boolean);
    let currentMap = rootMap;
    const currentPath: string[] = [];

    for (const segment of segments) {
      currentPath.push(segment);
      const fullPath = currentPath.join('.');
      let node = currentMap.get(segment);
      if (!node) {
        node = { key: segment, path: fullPath, children: [], childMap: new Map<string, MutableNode>() };
        currentMap.set(segment, node);
      }
      currentMap = node.childMap;
    }
  }

  const convert = (map: Map<string, MutableNode>): FieldTreeNode[] => {
    return Array.from(map.values())
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((node) => ({
        key: node.key,
        path: node.path,
        children: convert(node.childMap),
      }));
  };

  return convert(rootMap);
}

/** 递归提取JSON对象的所有key路径，支持array中对象属性展开 */
function extractFieldPaths(obj: unknown, prefix = ''): string[] {
  if (obj === null || obj === undefined) return [];
  if (Array.isArray(obj)) {
    const objectItems = obj.filter(item => isObjectLike(item) && !Array.isArray(item));
    if (objectItems.length > 0) {
      const arrPrefix = prefix || '';
      const fieldSet = new Set<string>();
      for (const item of objectItems.slice(0, 10)) {
        for (const field of extractFieldPaths(item, '')) {
          fieldSet.add(arrPrefix ? `${arrPrefix}[].${field}` : field);
        }
      }
      return [...fieldSet];
    }
    return [];
  }
  if (!isObjectLike(obj)) return [];
  const fields: string[] = [];
  for (const key of Object.keys(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    fields.push(path);
    const val = obj[key];
    if (Array.isArray(val)) {
      // Array of objects: add array marker and sub-fields
      if (val.length > 0 && typeof val[0] === 'object' && val[0] !== null) {
        const subFields = extractFieldPaths(val[0], '');
        for (const sf of subFields) {
          fields.push(`${path}[].${sf}`);
        }
      }
    } else if (typeof val === 'object' && val !== null) {
      fields.push(...extractFieldPaths(val, path));
    }
  }
  return fields;
}

/** 提取数组对象路径 + 可排序字段 */
function extractArrayFieldOptions(obj: unknown): ArrayFieldOption[] {
  const optionsMap = new Map<string, Set<string>>();

  const collectArrayFields = (arr: unknown[], arrayPath: string) => {
    const objectItems = arr.filter(item => isObjectLike(item) && !Array.isArray(item));
    if (objectItems.length === 0) return;

    const current = optionsMap.get(arrayPath) ?? new Set<string>();
    for (const item of objectItems.slice(0, 10)) {
      for (const field of extractFieldPaths(item, '')) {
        current.add(field);
      }
    }
    optionsMap.set(arrayPath, current);
  };

  const visit = (value: unknown, currentPath: string) => {
    if (Array.isArray(value)) {
      collectArrayFields(value, currentPath);
      return;
    }
    if (!isObjectLike(value)) return;

    for (const [key, child] of Object.entries(value)) {
      const nextPath = currentPath ? `${currentPath}.${key}` : key;
      visit(child, nextPath);
    }
  };

  visit(obj, '');

  return Array.from(optionsMap.entries())
    .map(([arrayPath, itemFields]) => ({
      arrayPath,
      itemFields: Array.from(itemFields).sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.arrayPath.localeCompare(b.arrayPath));
}

// ============================================
// Node Config Editors with Checkbox Selection
// ============================================

function TriStateCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
}) {
  const checkboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={checkboxRef}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      className={styles.fieldCheckbox}
    />
  );
}

function FieldTreePicker({
  tree,
  selectedSet,
  selectablePathSet,
  updateByPaths,
  getNodeLabel,
  onToggle,
  level = 0,
}: {
  tree: FieldTreeNode[];
  selectedSet: Set<string>;
  selectablePathSet: Set<string>;
  updateByPaths: (paths: string[], checked: boolean) => void;
  getNodeLabel: (node: FieldTreeNode) => string;
  onToggle?: (path: string) => void;
  level?: number;
}) {
  const getNodeSelectablePaths = useCallback((node: FieldTreeNode): string[] => {
    const paths: string[] = [];
    if (selectablePathSet.has(node.path)) {
      paths.push(node.path);
    }
    const collectChildren = (n: FieldTreeNode) => {
      for (const child of n.children) {
        if (selectablePathSet.has(child.path)) {
          paths.push(child.path);
        }
        collectChildren(child);
      }
    };
    collectChildren(node);
    return paths;
  }, [selectablePathSet]);

  return (
    <>
      {tree.map((node) => (
        <div key={node.path}>
          {(() => {
            const selectablePaths = getNodeSelectablePaths(node);
            const selectedCount = selectablePaths.filter((path) => selectedSet.has(path)).length;
            const totalCount = selectablePaths.length;
            const checked = totalCount > 0 && selectedCount === totalCount;
            const indeterminate = selectedCount > 0 && selectedCount < totalCount;

            return (
              <label className={styles.fieldCheckboxItem} style={{ paddingLeft: 12 + level * 16 }}>
                <TriStateCheckbox
                  checked={checked}
                  indeterminate={indeterminate}
                  onChange={() => {
                    if (onToggle && selectablePaths.length === 0) {
                      onToggle(node.path);
                      return;
                    }
                    updateByPaths(selectablePaths, checked);
                  }}
                />
                <span className={styles.fieldName}>{getNodeLabel(node)}</span>
              </label>
            );
          })()}
          {node.children.length > 0 && (
            <FieldTreePicker
              tree={node.children}
              selectedSet={selectedSet}
              selectablePathSet={selectablePathSet}
              updateByPaths={updateByPaths}
              getNodeLabel={getNodeLabel}
              onToggle={onToggle}
              level={level + 1}
            />
          )}
        </div>
      ))}
    </>
  );
}

function FilterConfigEditor({
  config, onChange, availableFields,
}: {
  config: FilterNodeConfig;
  onChange: (c: FilterNodeConfig) => void;
  availableFields: string[];
}) {
  // 已保存的勾选字段并入可选字段：重进页面未试运行时，数据源转发合并进主数据的字段
  // （如 data1[]）推导不出来，但仍要在字段树里展示并保持勾选
  const compactFields = useMemo(
    () => compactFilterFieldsForTree([...availableFields, ...config.fields]),
    [availableFields, config.fields],
  );
  const fieldTree = useMemo(() => buildFieldTree(compactFields), [compactFields]);
  const normalizedFields = useMemo(
    () => normalizeFilterFieldsForConfig(config.fields, availableFields),
    [config.fields, availableFields]
  );
  const selectedSet = useMemo(() => new Set(normalizedFields), [normalizedFields]);
  const selectablePathSet = useMemo(() => new Set(compactFields), [compactFields]);

  useEffect(() => {
    if (!arraysEqual(config.fields, normalizedFields)) {
      onChange({ ...config, fields: normalizedFields });
    }
  }, [config, normalizedFields, onChange]);

  const toggleField = (field: string) => {
    const fields = normalizedFields.includes(field)
      ? normalizedFields.filter(f => f !== field)
      : [...normalizedFields, field];
    onChange({ ...config, fields });
  };

  const updateByPaths = (paths: string[], currentlyChecked: boolean) => {
    const nextSet = new Set(normalizedFields);
    for (const path of paths) {
      if (currentlyChecked) {
        nextSet.delete(path);
      } else {
        nextSet.add(path);
      }
    }
    onChange({ ...config, fields: Array.from(nextSet).sort((a, b) => a.localeCompare(b)) });
  };

  const getNodeLabel = (node: FieldTreeNode) => node.key;

  return (
    <div>
      <div className={styles.configSection}>
        <div className={styles.configSectionTitle}>模式</div>
        <FormSelect
          value={config.mode}
          onChange={(e) => onChange({ ...config, mode: e.target.value as 'include' | 'exclude' })}
          className="form-select" style={{ fontSize: 13 }}
        >
          <option value="include">保留字段 (Include)</option>
          <option value="exclude">排除字段 (Exclude)</option>
        </FormSelect>
      </div>
      <div className={styles.configSection}>
        <div className={styles.configSectionTitle}>选择字段</div>
        {availableFields.length > 0 ? (
          <div className={styles.fieldCheckboxList}>
            <div className={styles.fieldTreeBrace}>{'{'}</div>
            <FieldTreePicker
              tree={fieldTree}
              selectedSet={selectedSet}
              selectablePathSet={selectablePathSet}
              updateByPaths={updateByPaths}
              getNodeLabel={getNodeLabel}
              onToggle={toggleField}
            />
            <div className={styles.fieldTreeBrace}>{'}'}</div>
          </div>
        ) : (
          <div className={styles.noFieldsHint}>暂无可用字段，请先获取输入数据</div>
        )}
      </div>
    </div>
  );
}

function MapConfigEditor({
  config, onChange, availableFields, customParams, sourceFields,
}: {
  config: MapNodeConfig;
  onChange: (c: MapNodeConfig) => void;
  availableFields: string[];
  customParams: CustomParamDef[];
  sourceFields: string[];
}) {
  const addMapping = () => onChange({ ...config, mappings: [...config.mappings, { from: '', to: '' }] });
  const updateMapping = (i: number, field: 'from' | 'to', val: string) => {
    const m = [...config.mappings];
    const previous = m[i];
    m[i] = { ...m[i], [field]: val };

    if (field === 'to' && previous?.to && previous.to !== val) {
      for (let idx = i + 1; idx < m.length; idx++) {
        m[idx] = {
          ...m[idx],
          from: rebasePathPrefix(m[idx].from, previous.to, val),
          to: rebasePathPrefix(m[idx].to, previous.to, val),
        };
      }
    }

    onChange({ ...config, mappings: m });
  };
  const removeMapping = (i: number) => onChange({ ...config, mappings: config.mappings.filter((_, idx) => idx !== i) });
  const effectiveFieldOptionsByRow = useMemo(
    () => config.mappings.map((_, index) => projectFieldPathsByMappings(availableFields, config.mappings.slice(0, index))),
    [availableFields, config.mappings]
  );

  return (
    <div className={styles.configSection}>
      <div className={styles.configSectionTitle}>映射规则</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {config.mappings.map((m, i) => (
          <div key={i} className={styles.configRow}>
            <FormSelect value={m.from} onChange={(e) => updateMapping(i, 'from', e.target.value)}
              className="form-select" style={{ flex: 1, fontSize: 13 }}>
              <option value="">选择原字段</option>
              {(effectiveFieldOptionsByRow[i] || availableFields).map(f => <option key={f} value={f}>{f}</option>)}
              {customParams.length > 0 && (
                <optgroup label="入参">
                  {customParams.map(p => <option key={`param:${p.key}`} value={`$param.${p.key}`}>📌 入参: {p.key}</option>)}
                </optgroup>
              )}
              {sourceFields.length > 0 && (
                <optgroup label="数据源字段">
                  {sourceFields.map((field) => <option key={field} value={field}>{field}</option>)}
                </optgroup>
              )}
            </FormSelect>
            <div style={{ display: 'flex', alignItems: 'center', color: 'var(--color-text-muted)' }}>
              <Icons.ChevronRight size={14} />
            </div>
            <input type="text" value={m.to} onChange={(e) => updateMapping(i, 'to', e.target.value)}
              className="form-input" placeholder="新字段名" style={{ flex: 1, fontSize: 13 }} />
            <button className={styles.configRemoveBtn} onClick={() => removeMapping(i)} title="删除映射规则">
              <Icons.Trash size={16} />
            </button>
          </div>
        ))}
      </div>
      <button className={styles.configAddBtn} onClick={addMapping}>
        <Icons.Plus size={16} />
        添加映射规则
      </button>
      <div className={styles.formHelperText}>
        映射按顺序执行。若前一条规则把父级字段改名，后续规则的“原字段”下拉会自动跟随新的路径空间；修改父级目标名时，后续子级规则也会联动更新。
        “原字段”可选 <code>$source.变量.路径</code> 引用上游数据源转发结果、<code>$param.入参</code> 引用入参，把外部数据并入当前数据；来源无值时该条映射跳过。
      </div>
    </div>
  );
}

function ComputeConfigEditor({
  config, onChange, availableFields, customParams, sourceFields,
}: {
  config: ComputeNodeConfig;
  onChange: (c: ComputeNodeConfig) => void;
  availableFields: string[];
  customParams: CustomParamDef[];
  sourceFields: string[];
}) {
  const addComp = () => onChange({ ...config, computations: [...config.computations, { field: '', expression: '', sourceField: '' }] });
  const updateComp = (i: number, key: string, val: string) => {
    const c = [...config.computations]; c[i] = { ...c[i], [key]: val };
    onChange({ ...config, computations: c });
  };
  const removeComp = (i: number) => onChange({ ...config, computations: config.computations.filter((_, idx) => idx !== i) });
  const arrayFieldExamples = useMemo(
    () => availableFields.filter((field) => field.includes('[].')).slice(0, 4),
    [availableFields]
  );
  const arrayPrefixes = useMemo(() => extractArrayPrefixes(availableFields), [availableFields]);
  const applyArrayPrefix = (index: number, prefix: string) => {
    if (!prefix) return;
    const currentField = config.computations[index]?.field || '';
    const currentSuffix = currentField.includes('[].')
      ? currentField.slice(currentField.indexOf('[].') + 3)
      : currentField;
    updateComp(index, 'field', `${prefix}[].${currentSuffix || 'newField'}`);
  };

  return (
    <div className={styles.configSection}>
      <div className={styles.configSectionTitle}>计算规则</div>
      {config.computations.map((c, i) => (
        <div key={i} className={styles.computeBlock}>
          <div style={{ position: 'absolute', right: 12, top: 12 }}>
            <button className={styles.configRemoveBtn} onClick={() => removeComp(i)} title="删除计算规则">
              <Icons.Trash size={16} />
            </button>
          </div>
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>新字段名</label>
            <div className={styles.fieldInputRow}>
              <input type="text" value={c.field} onChange={(e) => updateComp(i, 'field', e.target.value)}
                className="form-input" placeholder="例如: totalPrice 或 userlist[].sex" style={{ fontSize: 13 }} />
              {arrayPrefixes.length > 0 && (
                <FormSelect
                  className="form-select"
                  value=""
                  onChange={(e) => {
                    applyArrayPrefix(i, e.target.value);
                    e.target.value = '';
                  }}
                  style={{ width: 176, fontSize: 12 }}
                >
                  <option value="">快捷填充数组路径</option>
                  {arrayPrefixes.map((prefix) => (
                    <option key={prefix} value={prefix}>{prefix}[].*</option>
                  ))}
                </FormSelect>
              )}
            </div>
            <div className={styles.formHelperText}>
              普通对象字段直接写 `totalPrice`；写入数组每一项时请使用 `列表路径[].字段名`，例如 `userlist[].sex`
            </div>
          </div>
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>数据来源 (可选)</label>
            <FormSelect value={c.sourceField || ''} onChange={(e) => updateComp(i, 'sourceField', e.target.value)}
              className="form-select" style={{ fontSize: 13 }}>
              <option value="">复制来源字段...</option>
              {availableFields.map(f => <option key={f} value={f}>{f}</option>)}
              {customParams.map(p => <option key={`param-direct:${p.key}`} value={p.key}>📌 入参直取: {p.key}</option>)}
              {customParams.map(p => <option key={`param:${p.key}`} value={`$param.${p.key}`}>📌 入参: {p.key}</option>)}
              {sourceFields.length > 0 && (
                <optgroup label="数据源字段">
                  {sourceFields.map((field) => <option key={field} value={field}>{field}</option>)}
                </optgroup>
              )}
            </FormSelect>
          </div>
          <div className={styles.formGroup} style={{ marginBottom: 0 }}>
            <label className={styles.formLabel}>计算表达式</label>
            <input type="text" value={c.expression} onChange={(e) => updateComp(i, 'expression', e.target.value)}
              className="form-input" placeholder="如 {{price}} * {{count}}" style={{ fontSize: 13 }} />
          </div>
        </div>
      ))}
      <button className={styles.configAddBtn} onClick={addComp}>
        <Icons.Plus size={16} />
        添加计算字段
      </button>
      <div className={styles.computeHint}>
        <Icons.Info size={16} />
        <div>
          <strong>表达式支持模板语法：</strong><br />
          使用 <code>{`{{字段}}`}</code> 引用接口字段，<code>{`{{$param.入参key}}`}</code> 引用入参，<code>{`{{$source.变量.路径}}`}</code> 引用转发节点结果。支持基本算术运算。
          <br />
          写入数组项请把目标字段写成 <code>{`list[].field`}</code>；表达式会对数组里的每一项分别执行。
          {arrayFieldExamples.length > 0 && (
            <>
              <br />
              当前可参考的数组字段示例：<code>{arrayFieldExamples.join(', ')}</code>
            </>
          )}
        </div>
      </div>
    </div>
  );
}



function SortConfigEditor({
  config, onChange, availableFields, arrayFieldOptions,
}: {
  config: SortNodeConfig;
  onChange: (c: SortNodeConfig) => void;
  availableFields: string[];
  arrayFieldOptions: ArrayFieldOption[];
}) {
  const normalizedArrayPath = normalizePath(config.arrayPath || '');
  const selectedArray = arrayFieldOptions.find(option => normalizePath(option.arrayPath) === normalizedArrayPath);
  const sortFields = selectedArray?.itemFields || availableFields;
  const normalizedSortField = normalizeSortFieldValue(config.sortField || '', config.arrayPath || '');

  useEffect(() => {
    if (config.sortField && config.sortField !== normalizedSortField) {
      onChange({ ...config, sortField: normalizedSortField });
    }
  }, [config, normalizedSortField, onChange]);

  const handleArrayPathChange = (value: string) => {
    const normalizedNextPath = normalizePath(value);
    const nextArray = arrayFieldOptions.find(option => normalizePath(option.arrayPath) === normalizedNextPath);
    const currentSortField = normalizeSortFieldValue(config.sortField || '', value);
    const nextSortField = nextArray && currentSortField && !nextArray.itemFields.includes(currentSortField)
      ? ''
      : currentSortField;
    onChange({ ...config, arrayPath: value, sortField: nextSortField });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className={styles.formGroup}>
        <label className={styles.formLabel}>目标数组路径</label>
        {arrayFieldOptions.length > 0 ? (
          <FormSelect
            value={config.arrayPath}
            onChange={(e) => handleArrayPathChange(e.target.value)}
            className="form-select"
            style={{ fontSize: 13 }}
          >
            <option value="">(根数组)</option>
            {arrayFieldOptions.map(option => (
              <option key={option.arrayPath || '__root'} value={option.arrayPath}>
                {option.arrayPath || '(根数组)'}
              </option>
            ))}
          </FormSelect>
        ) : (
          <input
            type="text"
            value={config.arrayPath}
            onChange={(e) => handleArrayPathChange(e.target.value)}
            className="form-input"
            placeholder="留空表示根数组，或如 data.items"
            style={{ fontSize: 13 }}
          />
        )}
        {selectedArray && (
          <div style={{ marginTop: 6, fontSize: 11, color: 'var(--color-primary)', fontWeight: 500 }}>
            <Icons.Check size={10} style={{ marginRight: 4 }} />
            当前识别到路径下的字段
          </div>
        )}
        <div className={styles.formHelperText}>
          这里填写数组本身的路径，例如 `userlist` 或 `data.items`；不要把字段名一起写进来。
        </div>
      </div>

      <div className={styles.formGroup}>
        <label className={styles.formLabel}>排序字段</label>
        <FormSelect value={normalizedSortField} onChange={(e) => onChange({ ...config, sortField: e.target.value })}
          className="form-select" style={{ fontSize: 13 }}>
          <option value="">请选择排序字段...</option>
          {sortFields.map(f => <option key={f} value={f}>{f}</option>)}
        </FormSelect>
        <div className={styles.formHelperText}>
          这里只填数组项内部字段，例如选择了 `userlist` 后，这里应填 `age`，而不是 `userlist[].age`
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className={styles.formGroup} style={{ marginBottom: 0 }}>
          <label className={styles.formLabel}>排序方向</label>
          <FormSelect value={config.order} onChange={(e) => onChange({ ...config, order: e.target.value as 'asc' | 'desc' })}
            className="form-select" style={{ fontSize: 13 }}>
            <option value="asc">升序 (ASC)</option>
            <option value="desc">降序 (DESC)</option>
          </FormSelect>
        </div>
        <div className={styles.formGroup} style={{ marginBottom: 0 }}>
          <label className={styles.formLabel}>结果限制</label>
          <input type="number" value={config.limit || ''} onChange={(e) => onChange({ ...config, limit: e.target.value ? parseInt(e.target.value) : undefined })}
            className="form-input" placeholder="不限制数量" style={{ fontSize: 13 }} min={1} />
        </div>
      </div>
    </div>
  );
}


// ============================================
// Node Summary
// ============================================

function NodeSummary({ node, targetNames }: { node: OrchestrationNode; targetNames: Record<string, string> }) {
  switch (node.type) {
    case 'filter': {
      const cfg = node.config as FilterNodeConfig;
      return (
        <div className={styles.nodeSummary}>
          <div className={styles.nodeSummaryItem}>
            <span className={styles.nodeSummaryKey}>{cfg.mode === 'include' ? '保留' : '排除'}:</span>
            <span className={styles.nodeSummaryValue}>{cfg.fields.length > 0 ? cfg.fields.slice(0, 3).join(', ') + (cfg.fields.length > 3 ? '...' : '') : '未配置'}</span>
          </div>
        </div>
      );
    }
    case 'map': {
      const cfg = node.config as MapNodeConfig;
      return (
        <div className={styles.nodeSummary}>
          {cfg.mappings.length > 0 ? cfg.mappings.slice(0, 2).map((m, i) => (
            <div key={i} className={styles.nodeSummaryItem}>
              <span className={styles.nodeSummaryValue}>{m.from || '?'}</span>
              <Icons.ChevronRight size={10} style={{ opacity: 0.5 }} />
              <span className={styles.nodeSummaryValue}>{m.to || '?'}</span>
            </div>
          )) : <div className={styles.nodeSummaryItem}><span className={styles.nodeSummaryKey}>未配置</span></div>}
          {cfg.mappings.length > 2 && <div className={styles.nodeSummaryItem}><span className={styles.nodeSummaryKey}>+{cfg.mappings.length - 2} more</span></div>}
        </div>
      );
    }
    case 'compute': {
      const cfg = node.config as ComputeNodeConfig;
      return (
        <div className={styles.nodeSummary}>
          {cfg.computations.length > 0 ? cfg.computations.slice(0, 2).map((c, i) => (
            <div key={i} className={styles.nodeSummaryItem}>
              <span className={styles.nodeSummaryValue}>{c.field || '?'}</span>
              <span className={styles.nodeSummaryKey}>=</span>
              <span className={styles.nodeSummaryValue} style={{ maxWidth: 80 }}>{c.sourceField || c.expression || '?'}</span>
            </div>
          )) : <div className={styles.nodeSummaryItem}><span className={styles.nodeSummaryKey}>未配置</span></div>}
        </div>
      );
    }
    case 'sort': {
      const cfg = node.config as SortNodeConfig;
      return (
        <div className={styles.nodeSummary}>
          <div className={styles.nodeSummaryItem}>
            <span className={styles.nodeSummaryKey}>排序:</span>
            <span className={styles.nodeSummaryValue}>{cfg.sortField || '未设置'} {cfg.order === 'asc' ? '↑' : '↓'}</span>
          </div>
          {cfg.limit && <div className={styles.nodeSummaryItem}><span className={styles.nodeSummaryKey}>限制:</span><span className={styles.nodeSummaryValue}>{cfg.limit} 条</span></div>}
        </div>
      );
    }
    case 'fetch': {
      const cfg = node.config as FetchNodeConfig;
      const target = cfg.sourceType === 'http'
        ? (cfg.url || '未填写地址')
        : (cfg.targetId ? (targetNames[`${cfg.sourceType}:${cfg.targetId}`] || '已选接口') : '未选接口');
      return (
        <div className={styles.nodeSummary}>
          <div className={styles.nodeSummaryItem}>
            <span className={styles.nodeSummaryKey}>变量:</span>
            <span className={styles.nodeSummaryValue}>{`$source.${fetchOutputKeyOf(node.id, cfg.outputKey)}`}</span>
          </div>
          <div className={styles.nodeSummaryItem}>
            <span className={styles.nodeSummaryKey}>来源:</span>
            <span className={styles.nodeSummaryValue}>
              {target}
              {cfg.targetId && cfg.targetVersion != null ? ` · v${cfg.targetVersion}` : ''}
            </span>
          </div>
        </div>
      );
    }
  }
}

// ============================================
// Full-screen Orchestration Workspace
// ============================================

interface ForwardConfigRef {
  method: string;
  path: string;
  targetType: ApiForwardTargetType;
  targetId: string;
  /** 与运行调试同一套版本固定：null 跟随最新已发布版本 */
  targetVersion?: number | null;
  /** 绑定的目标接口名称，由宿主页根据 targetType/targetId 解析后传入 */
  targetName?: string;
  paramBindings: ParamBinding[];
  customParams: CustomParamDef[];
}

interface OrchestrationVersionRow {
  id: number;
  version: number;
  comment: string;
  createdAt: string;
  latest: boolean;
  active: boolean;
}

function OrchestrationWorkspace({
  config,
  onChange,
  onSave,
  onClose,
  forwardConfig,
  forwardId,
  customParams,
  runParams,
  versionBadge,
  onPublish,
}: {
  config: OrchestrationConfig;
  onChange: (config: OrchestrationConfig) => void;
  onSave?: (config?: OrchestrationConfig) => Promise<void> | void;
  onClose: () => void;
  forwardConfig: ForwardConfigRef;
  /** 转发接口 ID：工作流内查看/预览/调试历史编排版本用 */
  forwardId?: string;
  customParams: CustomParamDef[];
  runParams: Record<string, string>;
  versionBadge?: React.ReactNode;
  onPublish?: () => void;
}) {
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [inputPanelOpen, setInputPanelOpen] = useState(false);
  const [inputData, setInputData] = useState<unknown>(null);
  const [pipelineNodeResults, setPipelineNodeResults] = useState<Record<string, unknown>>({});
  const [pipelineSources, setPipelineSources] = useState<Record<string, unknown>>({});
  /** 数据源转发节点的目标接口名称：key 为 `${sourceType}:${targetId}` */
  const [fetchTargetNames, setFetchTargetNames] = useState<Record<string, string>>({});
  const [inputLoading, setInputLoading] = useState(false);
  const [previewParams, setPreviewParams] = useState<Record<string, string>>(
    () => buildPreviewParams(customParams, runParams)
  );
  const [debugResult, setDebugResult] = useState<unknown>(null);
  const [debugLoading, setDebugLoading] = useState(false);
  /** 强制真实执行：跳过编排调试的 preview 缓存读取（透传后端 orchestrate force 参数） */
  const [forceRealRun, setForceRealRun] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<TrialTab>('trial');
  /** 调试到此：轨迹时间线需要定位并展开的节点 */
  const [traceFocus, setTraceFocus] = useState<{ nodeId: string; token: number } | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  /** 原始输出 / 编排后输出的 JSON 是否展开，与差异标注开关互不干扰 */
  const [outputOpen, setOutputOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(false);
  // ---------- 历史编排版本：列表 / 画布可视化预览（只读）/ 冻结设置调试 ----------
  const [versionPanelOpen, setVersionPanelOpen] = useState(false);
  const [historyVersions, setHistoryVersions] = useState<OrchestrationVersionRow[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const pageHelp = usePageHelp();
  const [previewState, setPreviewState] = useState<{ version: number; config: OrchestrationConfig } | null>(null);
  const [previewDebugLoading, setPreviewDebugLoading] = useState(false);
  const [previewDebug, setPreviewDebug] = useState<{ before: unknown; after: unknown } | { error: string } | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [modelProfiles, setModelProfiles] = useState<AIModelProfile[]>([]);
  const [modelLoading, setModelLoading] = useState(false);
  const [activeModelKey, setActiveModelKey] = useState<string | null>(null);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelReminderOpen, setModelReminderOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<AiChatMessage[]>([
    {
      id: generateChatMessageId(),
      role: 'assistant',
      content: '我可以根据接口 output、当前编排 scheme、节点格式和入参定义，直接帮你生成或修改工作流配置。',
    },
  ]);
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);
  const chatCountRef = useRef<number | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [actionPrompt, setActionPrompt] = useState<string | null>(null);

  useEffect(() => {
    if (chatCountRef.current === null) {
      chatCountRef.current = chatMessages.length;
      return;
    }
    if (chatMessages.length > chatCountRef.current && !chatOpen) setChatUnread(true);
    if (chatOpen) setChatUnread(false);
    chatCountRef.current = chatMessages.length;
  }, [chatMessages, chatOpen]);

  useEffect(() => {
    if (!chatOpen) return;
    chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatOpen]);

  useEffect(() => {
    if (!chatOpen) {
      setModelPickerOpen(false);
    }
  }, [chatOpen]);

  const loadModelProfiles = useCallback(async () => {
    try {
      setModelLoading(true);
      const res = await fetch('/api/ai-models');
      if (!res.ok) {
        throw new Error('获取模型配置失败');
      }
      const data = await res.json() as AIModelProfile[];
      setModelProfiles(data);
      return data;
    } catch (error) {
      setChatMessages((prev) => (
        prev.some((item) => item.error && item.content.includes('获取模型配置失败'))
          ? prev
          : [
              ...prev,
              {
                id: generateChatMessageId(),
                role: 'assistant',
                content: error instanceof Error ? error.message : '获取模型配置失败',
                error: true,
              },
            ]
      ));
      return [];
    } finally {
      setModelLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModelProfiles();
  }, [loadModelProfiles]);

  const nodes = config?.nodes ?? EMPTY_NODES;
  useEffect(() => {
    if (nodes.length > 0) setActionPrompt(null);
  }, [nodes.length]);
  const sortedNodes = useMemo(() => [...nodes].sort((a, b) => a.order - b.order), [nodes]);
  const editingNode = editingNodeId ? nodes.find(n => n.id === editingNodeId) : null;
  const configJsonPreview = useMemo(() => JSON.stringify({ ...config, nodes: sortedNodes }, null, 2), [config, sortedNodes]);
  const rootArrayFieldOptions = useMemo(
    () => (inputData ? extractArrayFieldOptions(inputData) : []),
    [inputData]
  );
  const validationIssues = useMemo(
    () => validateWorkflowConfig({ ...config, nodes: sortedNodes }, rootArrayFieldOptions),
    [config, sortedNodes, rootArrayFieldOptions]
  );
  const setDiagnosis = pageHelp?.setDiagnosis;
  useEffect(() => {
    if (!setDiagnosis) return;
    const failure = debugResult && typeof debugResult === 'object' && 'error' in debugResult ? String(debugResult.error) : '';
    const fieldNames = rootArrayFieldOptions.map(option => option.arrayPath + ': ' + option.itemFields.join(', '));
    setDiagnosis([failure, ...validationIssues.map(issue => issue.nodeId ? `[${issue.nodeId}] ${issue.message}` : issue.message),
      fieldNames.length ? '样例字段名：' + fieldNames.join('；') : ''].filter(Boolean).join('\n').slice(0, 3000));
    return () => setDiagnosis('');
  }, [setDiagnosis, debugResult, validationIssues, rootArrayFieldOptions]);
  const validationErrorCount = validationIssues.filter((issue) => issue.severity === 'error').length;
  const modelOptions = useMemo(() => flattenAIModelSelections(modelProfiles, 'chat'), [modelProfiles]);
  const defaultModelOption = useMemo(() => getDefaultAIModelSelection(modelProfiles, 'chat'), [modelProfiles]);
  const activeModel = useMemo(() => {
    const matched = modelOptions.find((item) => getAIModelSelectionKey(item) === activeModelKey);
    return matched || defaultModelOption || null;
  }, [activeModelKey, defaultModelOption, modelOptions]);
  useEffect(() => {
    if (modelOptions.length === 0) {
      setActiveModelKey(null);
      return;
    }

    if (activeModelKey && modelOptions.some((item) => getAIModelSelectionKey(item) === activeModelKey)) {
      return;
    }

    if (defaultModelOption) {
      setActiveModelKey(getAIModelSelectionKey(defaultModelOption));
      return;
    }

    setActiveModelKey(getAIModelSelectionKey(modelOptions[0]));
  }, [activeModelKey, defaultModelOption, modelOptions]);
  const focusNode = useCallback((nodeId: string) => {
    setEditingNodeId(nodeId);
    setInputPanelOpen(false);
    setChatOpen(false);
    setModelPickerOpen(false);
    requestAnimationFrame(() => {
      const nodeElement = document.querySelector(`[data-node-id="${nodeId}"]`);
      if (nodeElement instanceof HTMLElement) {
        nodeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }, []);

  // 获取输入数据
  const fetchInputData = useCallback(async (): Promise<unknown | null> => {
    if (!forwardConfig.targetId) return null;
    setInputLoading(true);
    try {
      const res = await fetch('/api/forwards/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          forwardConfig: {
            id: 'preview',
            name: 'preview',
            apiGroup: '',
            description: '',
            method: forwardConfig.method,
            path: forwardConfig.path,
            customParams: forwardConfig.customParams,
            targetType: forwardConfig.targetType,
            targetId: forwardConfig.targetId,
            targetVersion: forwardConfig.targetVersion ?? null,
            paramBindings: forwardConfig.paramBindings,
            createdAt: '', updatedAt: '',
          },
          runParams: previewParams,
        }),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        const message = result && typeof result === 'object' && 'error' in result
          ? String(result.error)
          : `无法获取原始接口输出（HTTP ${res.status}）`;
        throw new Error(message);
      }
      const nextInputData = result?.data || result;
      setInputData(nextInputData);
      return nextInputData;
    } catch (err) {
      console.error('Failed to fetch input data', err);
      throw err;
    } finally {
      setInputLoading(false);
    }
  }, [forwardConfig, previewParams]);

  // 画布打开时预拉一次输入；入参逐键变化不得自动执行（fetchInputData 依赖 previewParams，
  // 依赖它会每次击键都真实调用上游接口），参数变更由试运行按钮的显式执行携带
  const fetchInputDataRef = useRef(fetchInputData);
  fetchInputDataRef.current = fetchInputData;
  useEffect(() => {
    // 预拉失败留到试运行按钮上展示，避免未处理的 rejection
    void fetchInputDataRef.current().catch(() => {});
  }, []);

  // 数据源转发节点卡片与试运行结果要展示绑定的接口名称，按数据源类型拉一次清单
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/mocks'),
      fetch('/api/api-client'),
      fetch('/api/db-apis'),
    ]).then(async ([mockRes, clientRes, dbRes]) => {
      if (cancelled) return;
      const read = async (res: Response): Promise<{ id: string; name: string }[]> => (
        res.ok ? await res.json() as { id: string; name: string }[] : []
      );
      const names: Record<string, string> = {};
      for (const [type, res] of [['mock', mockRes], ['api-client', clientRes], ['db-api', dbRes]] as [string, Response][]) {
        for (const item of await read(res)) {
          if (item.id && item.name) names[`${type}:${item.id}`] = item.name;
        }
      }
      if (!cancelled) setFetchTargetNames(names);
    }).catch(() => {
      if (!cancelled) setFetchTargetNames({});
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setPreviewParams(buildPreviewParams(customParams, runParams));
  }, [customParams, runParams]);

  useEffect(() => {
    if (!inputData || sortedNodes.length === 0) {
      setPipelineNodeResults((current) => Object.keys(current).length === 0 ? current : {});
    }
  }, [inputData, sortedNodes]);

  const executionPlan = useMemo(() => resolveExecutionPlan(config), [config]);

  // 用前端引擎按当前图静态模拟每个节点的输出。fetch 节点优先用最近一次试运行/调试返回的真实
  // 节点输出（含 mergeToData 合并结果），下游 filter/map 等节点的字段下拉因此能看到取数并入
  // 主数据的字段；无样本时 fetch 保持 no-op 透传（$source 样本同样来自试运行）。
  const simulatedOutputs = useMemo(() => {
    const outputs: Record<string, unknown> = {};
    if (inputData) {
      for (const id of executionPlan.order) {
        const node = nodes.find((item) => item.id === id);
        if (!node) continue;
        const upstreams = executionPlan.upstreams[id] || [];
        const input = upstreams.length === 0
          ? inputData
          : mergeBranchResults(upstreams.map((upstream) => outputs[upstream]).filter((value) => value !== undefined));
        outputs[id] = node.type === 'fetch' && pipelineNodeResults[id] !== undefined
          ? pipelineNodeResults[id]
          : applyNode(input, node, previewParams);
      }
    }
    return outputs;
  }, [executionPlan, inputData, nodes, pipelineNodeResults, previewParams]);

  const getNodeInputData = useCallback((nodeId: string): unknown => {
    const sources = executionPlan.upstreams[nodeId] || [];
    if (sources.length === 0) return inputData;
    const known = sources.map((id) => simulatedOutputs[id]).filter((value) => value !== undefined);
    if (known.length === 0) return inputData;
    return mergeBranchResults(known);
  }, [executionPlan, inputData, simulatedOutputs]);

  const getAvailableFields = useCallback((nodeId: string): string[] => {
    const nodeInputData = getNodeInputData(nodeId);
    return nodeInputData ? extractFieldPaths(nodeInputData) : [];
  }, [getNodeInputData]);

  const getArrayFieldOptions = useCallback((nodeId: string): ArrayFieldOption[] => {
    const nodeInputData = getNodeInputData(nodeId);
    return nodeInputData ? extractArrayFieldOptions(nodeInputData) : [];
  }, [getNodeInputData]);

  const getAvailableSourceOptions = useCallback((nodeId: string) => {
    const ancestors = collectAncestors(config, nodeId);
    const prior = sortedNodes.filter((node) => node.type === 'fetch' && ancestors.has(node.id));
    return prior.flatMap((node) => {
      const fetchConfig = node.config as FetchNodeConfig;
      const outputKey = fetchOutputKeyOf(node.id, fetchConfig.outputKey);
      const sample = pipelineSources[outputKey];
      const fieldPaths = sample ? extractFieldPaths(sample) : [];
      const fields = [`$source.${outputKey}`, ...fieldPaths.map((path) => `$source.${outputKey}.${path}`)];
      const arrayOptions = sample
        ? extractArrayFieldOptions(sample).map((option) => ({
            arrayPath: option.arrayPath ? `$source.${outputKey}.${option.arrayPath}` : `$source.${outputKey}`,
            itemFields: option.itemFields,
          }))
        : [];
      return [{ outputKey, fields, arrayOptions }];
    });
  }, [config, pipelineSources, sortedNodes]);

  const availableSources = useMemo(() => (
    sortedNodes.flatMap((node) => {
      if (node.type !== 'fetch') return [];
      const fetchConfig = node.config as FetchNodeConfig;
      const outputKey = fetchOutputKeyOf(node.id, fetchConfig.outputKey);
      const sample = pipelineSources[outputKey];
      return [{
        outputKey,
        fields: sample ? extractFieldPaths(sample).slice(0, 40) : [],
      }];
    })
  ), [pipelineSources, sortedNodes]);

  const updateNodes = useCallback((newNodes: OrchestrationNode[]) => {
    onChange({ ...config, nodes: newNodes });
  }, [config, onChange]);


  // 串行单链：新增节点固定追加到 OUTPUT 之前，位置由网格布局分配
  const addNode = (type: OrchestrationNodeType) => {
    const graph = ensureGraph(config);
    const newNode: OrchestrationNode = {
      id: generateNodeId(), type,
      label: NODE_TYPE_META[type].label,
      config: createDefaultConfig(type),
      order: graph.nodes.length,
    };
    const updated = appendNodeToChain(graph, newNode);
    onChange(isSerialChain(graph) ? chainGridLayout(updated) : updated);
    setEditingNodeId(newNode.id);
    setFitRequest((current) => current + 1);
  };

  // 所有节点删除（画布删除按钮、Delete 键、链路 × 与拖出列表）统一先弹确认
  const { confirm, confirmDialog } = useConfirm();
  // 删除后把剩余节点按原顺序重新连成串行链，避免出现断口
  const removeNode = useCallback(async (id: string) => {
    const target = nodes.find((node) => node.id === id);
    const ok = await confirm({
      title: '删除节点',
      message: `确定删除节点「${target?.label || nodeMeta(target?.type ?? 'filter').label}」吗？删除后前后节点将自动重新连接。`,
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    onChange(removeWorkflowNode(config, id));
    setEditingNodeId((current) => current === id ? null : current);
    setFitRequest((current) => current + 1);
  }, [confirm, config, nodes, onChange]);

  // 缩略节点链路排序：把 from 位置的节点移动到 to 位置，并重建串行链
  const reorderChainNode = useCallback((from: number, to: number) => {
    if (from === to || !isSerialChain(config)) return;
    const ordered = [...nodes].sort((a, b) => a.order - b.order);
    if (from < 0 || to < 0 || from >= ordered.length || to >= ordered.length) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    onChange(chainGridLayout({
      ...config,
      nodes: ordered.map((node, index) => ({ ...node, order: index })),
      edges: linearEdges(ordered),
    }));
    setFitRequest((current) => current + 1);
  }, [config, nodes, onChange]);

  const updateNodeConfig = (id: string, newConfig: OrchestrationNode['config']) => {
    updateNodes(nodes.map(n => n.id === id ? { ...n, config: newConfig } : n));
  };

  const updateNodeLabel = (id: string, label: string) => {
    updateNodes(nodes.map(n => n.id === id ? { ...n, label } : n));
  };

  // ---------- 历史编排版本：加载列表 / 画布预览 / 冻结设置调试 ----------
  const loadHistoryVersions = useCallback(() => {
    if (!forwardId) return;
    setHistoryLoading(true);
    setHistoryError(null);
    // 只列编排内容有变化的发布版本：仅服务绑定/返回缓存变化的发布折叠到相邻版本（编排发布与接口配置发布是两条线）
    fetch(`/api/forwards/${forwardId}/versions?orchestrationOnly=true`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`加载编排版本失败（${res.status}）`))))
      .then((data) => setHistoryVersions(Array.isArray(data) ? data : []))
      .catch((e: Error) => setHistoryError(e.message))
      .finally(() => setHistoryLoading(false));
  }, [forwardId]);

  const openVersionPanel = () => {
    setVersionPanelOpen(true);
    setPreviewState(null);
    setPreviewDebug(null);
    loadHistoryVersions();
  };

  /** 把历史版本的编排设置载入画布只读预览（不触碰编辑中的配置） */
  const previewHistoryVersion = async (row: OrchestrationVersionRow) => {
    setHistoryError(null);
    try {
      const data = await (await fetch(`/api/forwards/${forwardId}/versions/${row.id}`)).json();
      const orch = (data.config && data.config.orchestration) || {};
      // edges 缺省时传 undefined：resolveExecutionPlan 对 undefined 回退线性链，空数组会被当成无边图
      const edges = Array.isArray(orch.edges) && orch.edges.length > 0 ? orch.edges : undefined;
      setPreviewState({
        version: row.version,
        config: { nodes: Array.isArray(orch.nodes) ? orch.nodes : [], edges, layout: orch.layout },
      });
      setPreviewDebug(null);
      setVersionPanelOpen(false);
    } catch (e) {
      setHistoryError(e instanceof Error ? e.message : '加载版本配置失败');
    }
  };

  /** 历史版本调试：实时样例数据 + 该版本冻结的编排设置（前端引擎按历史节点链执行） */
  const debugHistoryVersion = async () => {
    if (!previewState) return;
    const plan = resolveExecutionPlan(previewState.config);
    const lastNodeId = plan.finalNodeId;
    setPreviewDebugLoading(true);
    setPreviewDebug(null);
    try {
      if (!lastNodeId) {
        setPreviewDebug({ error: '该版本的编排没有接入 INPUT → OUTPUT 主链路的节点' });
        return;
      }
      const sample = await fetchInputData();
      if (sample === null) {
        setPreviewDebug({ error: '无法获取当前目标接口的样例数据，请检查目标绑定' });
        return;
      }
      const res = await fetch('/api/forwards/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sampleData: sample,
          orchestration: { nodes: withFetchOutputKeys(previewState.config.nodes), edges: previewState.config.edges || [] },
          context: previewParams,
          mode: 'upto',
          nodeId: lastNodeId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '历史编排执行失败');
      setPreviewDebug({ before: sample, after: data.result ?? data });
    } catch (err) {
      setPreviewDebug({ error: err instanceof Error ? err.message : '历史编排执行失败' });
    } finally {
      setPreviewDebugLoading(false);
    }
  };

  const runOrchestration = async (nodeId: string, sample: unknown) => {
    const res = await fetch('/api/forwards/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sampleData: sample,
        orchestration: { ...config, nodes: withFetchOutputKeys(sortedNodes) },
        context: previewParams,
        mode: 'upto',
        nodeId,
        force: forceRealRun || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDebugResult({ error: data?.error || '编排执行失败' });
      return data;
    }
    setDebugResult(data);
    if (data.nodeResults) setPipelineNodeResults(data.nodeResults);
    if (data.sources && typeof data.sources === 'object') {
      setPipelineSources(data.sources as Record<string, unknown>);
    }
    return data;
  };

  /** fetch 节点抽屉内的调试：运行到该节点，取回其写入 $source 的取数结果与合并后的节点输出 */
  const debugFetchNode = useCallback(async (nodeId: string): Promise<{ ok: boolean; fetched?: unknown; merged?: unknown; error?: string }> => {
    if (!executionPlan.order.includes(nodeId)) {
      return { ok: false, error: '该节点尚未接入 INPUT 主链路，请先连线后再调试' };
    }
    try {
      const sample = await fetchInputData();
      if (!sample) {
        return { ok: false, error: '无法获取原始接口输出' };
      }
      const result = await runOrchestration(nodeId, sample);
      if (!result || typeof result !== 'object' || 'error' in result) {
        return { ok: false, error: result?.error || '调试失败' };
      }
      const node = nodes.find((item) => item.id === nodeId);
      const outputKey = node?.type === 'fetch'
        ? fetchOutputKeyOf(node.id, (node.config as FetchNodeConfig).outputKey)
        : '';
      const typed = result as { sources?: Record<string, unknown>; nodeResults?: Record<string, unknown> };
      const fetched = outputKey ? typed.sources?.[outputKey] : undefined;
      if (fetched === undefined) {
        return { ok: false, error: '未取到该节点的取数结果' };
      }
      return { ok: true, fetched, merged: typed.nodeResults?.[nodeId] };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '调试失败' };
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [executionPlan, fetchInputData, sortedNodes, config.edges, previewParams, nodes]);

  /** 发送执行前给 fetch 节点补默认值：自动变量名 + 合并到主数据默认开启（与保存 normalize、后端 applyFetch 同规则） */
  const withFetchOutputKeys = (list: OrchestrationNode[]) => list.map((node) => {
    if (node.type !== 'fetch') return node;
    const cfg = node.config as FetchNodeConfig;
    const outputKey = fetchOutputKeyOf(node.id, cfg.outputKey);
    if (cfg.outputKey === outputKey && cfg.mergeToData === true) return node;
    return { ...node, config: { ...cfg, outputKey, mergeToData: true } };
  });

  const debugNode = useCallback(async (nodeId: string) => {
    // 打开试运行抽屉时收起配置抽屉（两者互斥），并让轨迹定位到该节点
    setEditingNodeId(null);
    setInputPanelOpen(false);
    setTraceFocus((current) => ({ nodeId, token: (current?.token ?? 0) + 1 }));
    if (!executionPlan.order.includes(nodeId)) {
      setDrawerOpen(true);
      setDrawerTab('trace');
      setDebugResult({ error: '该节点尚未接入 INPUT 主链路，请先连线后再调试' });
      return;
    }
    setDrawerOpen(true);
    setDrawerTab('trace');
    setDebugLoading(true);
    setDebugResult(null);
    try {
      const sample = await fetchInputData();
      if (!sample) {
        setDebugResult({ error: '无法获取原始接口输出' });
        return;
      }
      await runOrchestration(nodeId, sample);
    } catch (err) {
      setDebugResult({ error: err instanceof Error ? err.message : '节点调试失败' });
    } finally {
      setDebugLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [executionPlan, fetchInputData, sortedNodes, config.edges, previewParams]);

  const requireOrchestrationNode = () => {
    if (nodes.length > 0) return true;
    setActionPrompt('请添加编排节点');
    return false;
  };

  const runFullPipeline = async () => {
    if (!requireOrchestrationNode()) return;
    // 打开试运行抽屉时收起配置抽屉（两者互斥）
    setEditingNodeId(null);
    setInputPanelOpen(false);
    const lastNodeId = executionPlan.finalNodeId;
    if (!lastNodeId) {
      setDrawerOpen(true);
      setDrawerTab('trial');
      setDebugResult({ error: '还没有节点接入 INPUT → OUTPUT 主链路' });
      return;
    }
    setDrawerOpen(true);
    setDrawerTab('trial');
    setDebugLoading(true);
    setDebugResult(null);
    try {
      const sample = await fetchInputData();
      if (!sample) {
        setDebugResult({ error: '无法获取原始接口输出' });
        return;
      }
      await runOrchestration(lastNodeId, sample);
    } catch (err) {
      setDebugResult({ error: err instanceof Error ? err.message : '编排执行失败' });
    } finally {
      setDebugLoading(false);
    }
  };

  const saveWorkflowConfig = async () => {
    if (!onSave) return;
    if (!requireOrchestrationNode()) return;
    const normalized = normalizeWorkflowConfig(syncOrderWithPlan(ensureGraph(config)));
    const normalizedIssues = validateWorkflowConfig(normalized.config, rootArrayFieldOptions);
    if (normalized.changes.length > 0) {
      onChange(normalized.config);
      setSaveNotice(normalized.changes.join('；'));
    } else {
      setSaveNotice(null);
    }

    const blockingIssues = normalizedIssues.filter((issue) => issue.severity === 'error');
    if (blockingIssues.length > 0) {
      setSaveNotice(`发现 ${blockingIssues.length} 个需要先修复的问题`);
      return;
    }

    setSaveLoading(true);
    try { await onSave(normalized.config); } finally { setSaveLoading(false); }
  };

  const openChatPanel = async () => {
    const profiles = modelProfiles.length > 0 ? modelProfiles : await loadModelProfiles();
    const nextDefault = getDefaultAIModelSelection(profiles, 'chat');
    if (!nextDefault) {
      setModelReminderOpen(true);
      return;
    }

    if (!activeModelKey) {
      setActiveModelKey(getAIModelSelectionKey(nextDefault));
    }

    setModelReminderOpen(false);
    setChatOpen(true);
  };

  const sendChatMessage = async (preset?: string, mode: AiChatMode = 'general') => {
    const content = (preset ?? chatInput).trim();
    if (!content || chatLoading) return;
    if (!activeModel) {
      setModelReminderOpen(true);
      return;
    }

    const blockingValidationIssues = validationIssues.filter((issue) => issue.severity === 'error');
    if (mode === 'fix-validation' && blockingValidationIssues.length === 0) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: generateChatMessageId(),
          role: 'assistant',
          content: '当前没有体检报错需要修复。若你想顺手优化 warning，可以直接使用常规 AI Chat。',
        },
      ]);
      setChatOpen(true);
      return;
    }

    const nextUserMessage: AiChatMessage = {
      id: generateChatMessageId(),
      role: 'user',
      content: mode === 'fix-validation' ? `[只修复体检报错模式]\n${content}` : content,
    };

    const nextConversation = [
      ...chatMessages.map((message) => ({ role: message.role, content: message.content })),
      { role: nextUserMessage.role, content: nextUserMessage.content },
    ];
    const assistantMessageId = generateChatMessageId();
    const previousConfigSnapshot: OrchestrationConfig = { ...config, nodes: sortedNodes };

    setChatMessages((prev) => [
      ...prev,
      nextUserMessage,
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '正在理解你的需求并生成工作流配置...',
      },
    ]);
    setChatInput('');
    setChatLoading(true);
    setChatOpen(true);

    try {
      const sampleOutput = inputData ?? await fetchInputData();
      const res = await fetch('/api/forwards/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stream: true,
          mode,
          messages: nextConversation,
          currentConfig: { nodes: sortedNodes },
          sampleOutput,
          customParams,
          runParams: previewParams,
          forwardConfig,
          availableSources,
          selectedModel: activeModel,
          validationIssues: mode === 'fix-validation' ? blockingValidationIssues : validationIssues,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        try {
          const errorData = errorText ? JSON.parse(errorText) as { error?: string } : {};
          throw new Error(errorData.error || 'AI 编排请求失败');
        } catch {
          throw new Error(errorText || 'AI 编排请求失败');
        }
      }

      if (!res.body) {
        throw new Error('AI 流式响应不可用');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalMessage = '';
      let finalConfig: OrchestrationConfig | null = null;
      let previewText = '';

      const updateAssistantMessage = (message: string, error = false, diffLines?: string[]) => {
        setChatMessages((prev) => prev.map((item) => (
          item.id === assistantMessageId
            ? { ...item, content: message, error, diffLines }
            : item
        )));
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSseBlocks(buffer);
        buffer = parsed.rest;

        for (const block of parsed.events) {
          const payload = JSON.parse(block.data) as Record<string, unknown>;

          if (block.event === 'delta') {
            const chunk = typeof payload.content === 'string' ? payload.content : '';
            if (!chunk) continue;
            previewText += chunk;
            updateAssistantMessage(previewText);
            continue;
          }

          if (block.event === 'done') {
            finalMessage = typeof payload.message === 'string'
              ? payload.message
              : '已根据你的要求更新工作流，并同步渲染到工作流画布。';
            const rawConfig = payload.config && typeof payload.config === 'object'
              ? payload.config as OrchestrationConfig
              : { nodes: [] };
            const preservedNodes = preserveFetchNodes(previousConfigSnapshot.nodes, rawConfig.nodes || []);
            const sameNodeSet = preservedNodes.length === previousConfigSnapshot.nodes.length
              && preservedNodes.every((node) => previousConfigSnapshot.nodes.some((previous) => previous.id === node.id));
            if (!sameNodeSet && !isSerialChain(previousConfigSnapshot)) {
              throw new Error('当前编排含分支连线，请在画布上增删节点后再调整字段。');
            }
            const previousPositions = new Map(previousConfigSnapshot.nodes.map((node) => [node.id, node.position]));
            const preservedConfig: OrchestrationConfig = sameNodeSet
              ? {
                  ...config,
                  nodes: preservedNodes.map((node) => ({ ...node, position: previousPositions.get(node.id) || node.position })),
                }
              : tidyLayout(ensureGraph({ nodes: preservedNodes, edges: linearEdges(preservedNodes) }));
            const normalized = normalizeWorkflowConfig(preservedConfig);
            const aiArrayFieldOptions = sampleOutput ? extractArrayFieldOptions(sampleOutput) : rootArrayFieldOptions;
            const aiIssues = validateWorkflowConfig(normalized.config, aiArrayFieldOptions);
            const notes: string[] = [];
            if (normalized.changes.length > 0) {
              notes.push(normalized.changes.join('；'));
            }
            if (aiIssues.length > 0) {
              const topIssues = aiIssues.slice(0, 3).map((issue) => issue.message).join('；');
              notes.push(`体检发现 ${aiIssues.length} 项问题：${topIssues}${aiIssues.length > 3 ? '…' : ''}`);
            }
            finalConfig = normalized.config;
            updateAssistantMessage(
              notes.length > 0 ? `${finalMessage}\n\n${notes.join('\n')}` : finalMessage,
              false,
              summarizeWorkflowDiff(previousConfigSnapshot, normalized.config)
            );
            continue;
          }

          if (block.event === 'error') {
            throw new Error(typeof payload.error === 'string' ? payload.error : 'AI 流式响应处理失败');
          }
        }
      }

      if (finalConfig) {
        onChange(finalConfig);
        const nextIssues = validateWorkflowConfig(finalConfig, sampleOutput ? extractArrayFieldOptions(sampleOutput) : rootArrayFieldOptions);
        const focusTargetId = nextIssues[0]?.nodeId || finalConfig.nodes[0]?.id || null;
        if (focusTargetId) {
          focusNode(focusTargetId);
        } else {
          setEditingNodeId(null);
        }
      } else {
        throw new Error('AI 未返回最终工作流配置');
      }
    } catch (err) {
      setChatMessages((prev) => prev.map((item) => (
        item.id === assistantMessageId
          ? { ...item, content: err instanceof Error ? err.message : 'AI 编排请求失败', error: true }
          : item
      )));
    } finally {
      setChatLoading(false);
    }
  };

  const orchestratedOutput = isObjectLike(debugResult) && 'result' in debugResult ? debugResult.result : null;
  const [fitRequest, setFitRequest] = useState(0);

  const handlePositionsChange = useCallback((changes: { nodes: Record<string, CanvasPosition>; input?: CanvasPosition; output?: CanvasPosition }) => {
    const graph = ensureGraph(config);
    onChange({
      ...graph,
      nodes: graph.nodes.map((node) => changes.nodes[node.id] ? { ...node, position: changes.nodes[node.id] } : node),
      layout: {
        input: changes.input || graph.layout?.input,
        output: changes.output || graph.layout?.output,
      },
    });
  }, [config, onChange]);

  const handleDropNode = (type: OrchestrationNodeType) => addNode(type);

  const tidyCanvas = useCallback(() => {
    onChange(chainGridLayout(syncOrderWithPlan(ensureGraph(config))));
    setFitRequest((current) => current + 1);
  }, [config, onChange]);

  const renderNodeSummary = useCallback(
    (node: OrchestrationNode) => <NodeSummary node={node} targetNames={fetchTargetNames} />,
    [fetchTargetNames],
  );
  // 配置抽屉与试运行抽屉互斥：选中节点配置时收起试运行
  const selectNode = useCallback((id: string | null) => {
    setEditingNodeId(id);
    if (id) {
      setDrawerOpen(false);
      setInputPanelOpen(false);
    }
  }, []);
  // 点击 INPUT 节点：打开输入源面板，与其他右侧抽屉互斥
  const selectInputNode = useCallback(() => {
    if (inputPanelOpen) {
      setInputPanelOpen(false);
      return;
    }
    setInputPanelOpen(true);
    setEditingNodeId(null);
    setDrawerOpen(false);
  }, [inputPanelOpen]);

  // 点击抽屉以外的区域收起右侧抽屉（节点配置 / 输入源 / 试运行），抽屉内部点击不受影响。
  // 下拉/建议菜单 portal 在 body 上，点选项的事件会沿 React 树冒泡到这里，须视为抽屉内交互
  const closeDrawersOnOutside = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('[data-drawer], .form-select-menu')) return;
    if (editingNodeId) setEditingNodeId(null);
    if (inputPanelOpen) setInputPanelOpen(false);
    if (drawerOpen) setDrawerOpen(false);
  };

  // React Flow 画布会拦截指针事件，覆盖层的 React 监听收不到画布上的点击，这里用原生监听补上
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvas = canvasAreaRef.current;
    if (!canvas) return;
    const onPointerDown = (event: PointerEvent) => {
      if ((event.target as HTMLElement).closest('[data-drawer]')) return;
      setEditingNodeId(null);
      setInputPanelOpen(false);
      setDrawerOpen(false);
    };
    canvas.addEventListener('pointerdown', onPointerDown, true);
    return () => canvas.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  return (
    <>
      <div className={styles.workspaceOverlay} onMouseDown={closeDrawersOnOutside}>
        <div className={styles.workspace}>
        {/* Top Bar */}
        <div className={styles.workspaceTopBar}>
          <div className={styles.topBarLeft}>
            <button className={styles.backBtn} disabled={!!previewState} onClick={() => pageHelp?.open()}>平台问答</button>
            <button className={styles.backBtn} onClick={onClose}>
              <Icons.X size={14} /> 返回配置
            </button>
            <div className={styles.topBarTitle}>
              <Icons.Settings className={styles.topBarIcon} size={20} />
              高级编排工作流
            </div>
          </div>
        <div className={styles.topBarRight}>
          {versionBadge && <div style={{ display: 'flex', alignItems: 'center' }}>{versionBadge}</div>}
          {customParams.length > 0 && (
              <div className={styles.paramsBadge}>
                <Icons.Info size={14} /> 可用入参: {customParams.map(p => p.key).join(', ')}
              </div>
            )}
            {validationIssues.length > 0 && (
              <div className={styles.warningBadge}>
                <Icons.AlertTriangle size={14} />
                体检发现 {validationIssues.length} 项问题{validationErrorCount > 0 ? `，其中 ${validationErrorCount} 项需先修复` : ''}
              </div>
            )}
            {actionPrompt && (
              <div className={styles.warningBadge} role="status">
                <Icons.AlertTriangle size={14} /> {actionPrompt}
              </div>
            )}
            {saveNotice && (
              <div className={styles.noticeBadge}>
                <Icons.Check size={14} /> {saveNotice}
              </div>
            )}
            <button className={styles.refreshBtn} onClick={fetchInputData} disabled={inputLoading}>
              <Icons.Refresh className={inputLoading ? styles.spinIcon : ''} size={14} />
              {inputLoading ? '获取中...' : '刷新数据'}
            </button>
            {forwardId && (
              <button className={styles.refreshBtn} onClick={openVersionPanel} title="查看历史编排版本，可预览与调试">
                <Icons.Layers size={14} />
                版本历史
              </button>
            )}
            <button
              className={`${styles.runBtn} ${debugLoading ? styles.running : ''}`}
              onClick={() => {
                if (!requireOrchestrationNode()) return;
                // 只打开试运行抽屉；入参在抽屉里填好后由抽屉内的「试运行」按钮触发执行
                setEditingNodeId(null);
                setInputPanelOpen(false);
                setDrawerOpen(true);
                setDrawerTab('trial');
              }}
              disabled={debugLoading}
            >
              <Icons.Activity size={14} />
              {debugLoading ? '执行中...' : '编排试运行'}
            </button>
            <button className={styles.saveBtn} onClick={saveWorkflowConfig} disabled={saveLoading}>
              <Icons.Check size={14} />
              {saveLoading ? '保存中...' : '保存'}
            </button>
            {onPublish && (
              <button
                className={styles.runBtn}
                onClick={onPublish}
                title="把当前已保存的编排设置（含工作流）发布为新版本并立即生效"
              >
                <Icons.Plus size={14} />
                发布
              </button>
            )}
          </div>
        </div>

        {validationIssues.length > 0 && (
          <div className={styles.validationPanel}>
            {validationIssues.map((issue, index) => (
              <button
                key={`${issue.message}-${index}`}
                type="button"
                className={`${styles.validationItem} ${issue.severity === 'error' ? styles.error : styles.warning} ${issue.nodeId ? styles.clickable : ''}`}
                onClick={() => issue.nodeId && focusNode(issue.nodeId)}
                disabled={!issue.nodeId}
              >
                <Icons.AlertTriangle size={14} />
                <span>{issue.message}</span>
              </button>
            ))}
          </div>
        )}

        <div className={styles.workspaceBody}>
          <NodeDrawer
            types={Object.entries(NODE_TYPE_META).filter(([type]) => type !== 'join' && type !== 'output') as [OrchestrationNodeType, typeof NODE_TYPE_META[OrchestrationNodeType]][]}
            onAdd={addNode}
          />
          <div className={styles.canvasArea} ref={canvasAreaRef}>
            <FlowCanvas
              config={config}
              meta={NODE_TYPE_META}
              editingNodeId={editingNodeId}
              renderSummary={renderNodeSummary}
              onSelectNode={selectNode}
              onSelectInput={selectInputNode}
              onDebugNode={debugNode}
              onRemoveNode={removeNode}
              onPositionsChange={handlePositionsChange}
              onReorderNode={reorderChainNode}
              onDropNode={handleDropNode}
              onTidy={tidyCanvas}
              fitRequest={fitRequest}
            />
            {nodes.length === 0 && (
              <div className={styles.flowEmptyHint}>
                <Icons.Layers size={28} />
                <div>从左侧组件库点击或拖入节点，新节点会追加到 OUTPUT 之前</div>
              </div>
            )}
          </div>

          {editingNode && (
            <NodeConfigDrawer open wide={editingNode.type === 'fetch'} onClose={() => setEditingNodeId(null)} data-drawer="">
              <div className={styles.configHeader} style={{ padding: '16px 20px' }}>
                <div className={styles.configTitle}>
                  <div className={`${styles.nodeTypeTag} ${styles[nodeMeta(editingNode.type).color]}`} style={{ marginBottom: 4 }}>
                    {nodeMeta(editingNode.type).icon} {nodeMeta(editingNode.type).label}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>节点配置</div>
                </div>
                <div className={styles.configHeaderActions}>
                  <button
                    className={`${styles.configCloseBtn} ${styles.configDeleteBtn}`}
                    onClick={() => { void removeNode(editingNode.id); }}
                    title="删除该节点"
                  >
                    <Icons.Trash size={16} />
                  </button>
                  <button className={styles.configCloseBtn} onClick={() => setEditingNodeId(null)} title="关闭面板">
                    <Icons.X size={18} />
                  </button>
                </div>
              </div>

              <div className={styles.configBody} style={{ padding: '20px' }}>
                <ParamsPanel
                  customParams={customParams}
                  previewParams={previewParams}
                  paramBindings={forwardConfig.paramBindings}
                  onValueChange={(key, value) => setPreviewParams((prev) => ({ ...prev, [key]: value }))}
                />
                <div className={styles.configSection} style={{ marginBottom: 24 }}>
                  <div className={styles.configSectionTitle}>节点名称</div>
                  <input type="text" value={editingNode.label || ''} onChange={(e) => updateNodeLabel(editingNode.id, e.target.value)}
                    className="form-input" placeholder="自定义节点标签" style={{ fontSize: 13 }} />
                </div>

                <div className={styles.configSection}>
                  <div className={styles.configSectionTitle}>功能配置</div>
                  {editingNode.type === 'filter' && (
                    <FilterConfigEditor config={editingNode.config as FilterNodeConfig}
                      onChange={(c) => updateNodeConfig(editingNode.id, c)}
                      availableFields={getAvailableFields(editingNode.id)} />
                  )}
                  {editingNode.type === 'map' && (
                    <MapConfigEditor config={editingNode.config as MapNodeConfig}
                      onChange={(c) => updateNodeConfig(editingNode.id, c)}
                      availableFields={getAvailableFields(editingNode.id)}
                      customParams={customParams}
                      sourceFields={getAvailableSourceOptions(editingNode.id).flatMap((source) => source.fields)} />
                  )}
                  {editingNode.type === 'compute' && (
                    <ComputeConfigEditor config={editingNode.config as ComputeNodeConfig}
                      onChange={(c) => updateNodeConfig(editingNode.id, c)}
                      availableFields={getAvailableFields(editingNode.id)}
                      customParams={customParams}
                      sourceFields={getAvailableSourceOptions(editingNode.id).flatMap((source) => source.fields)} />
                  )}
                  {editingNode.type === 'sort' && (
                    <SortConfigEditor config={editingNode.config as SortNodeConfig}
                      onChange={(c) => updateNodeConfig(editingNode.id, c)}
                      availableFields={getAvailableFields(editingNode.id)}
                      arrayFieldOptions={getArrayFieldOptions(editingNode.id)} />
                  )}
                  {editingNode.type === 'fetch' && (
                    <FetchConfigEditor
                      config={editingNode.config as FetchNodeConfig}
                      onChange={(next) => updateNodeConfig(editingNode.id, next)}
                      customParams={customParams}
                      fieldOptions={[
                        ...getAvailableFields(editingNode.id),
                        ...getAvailableSourceOptions(editingNode.id).flatMap((source) => source.fields),
                      ]}
                      onDebugFetch={() => debugFetchNode(editingNode.id)}
                      previewParams={previewParams}
                      upstreamData={getNodeInputData(editingNode.id)}
                    />
                  )}
                </div>
              </div>

              <div className={styles.configFooter} style={{ padding: '16px 20px' }}>
                <button className="btn btn-secondary btn-sm" onClick={() => debugNode(editingNode.id)} disabled={debugLoading}>
                  <Icons.Activity size={12} style={{ marginRight: 6 }} />
                  调试到此
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setEditingNodeId(null)}>
                  <Icons.Check size={12} style={{ marginRight: 6 }} />
                  完成配置
                </button>
              </div>
            </NodeConfigDrawer>
          )}

          {inputPanelOpen && (
            <NodeConfigDrawer open onClose={() => setInputPanelOpen(false)} data-drawer="">
              <div className={styles.configHeader} style={{ padding: '16px 20px' }}>
                <div className={styles.configTitle}>
                  <div className={`${styles.nodeTypeTag} ${styles.fetch}`} style={{ marginBottom: 4 }}>
                    <Icons.Server size={14} /> INPUT 输入源
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>输入源信息</div>
                </div>
                <button className={styles.configCloseBtn} onClick={() => setInputPanelOpen(false)} title="关闭面板">
                  <Icons.X size={18} />
                </button>
              </div>

              <div className={styles.configBody} style={{ padding: '20px' }}>
                <div className={styles.configSection} style={{ marginBottom: 24 }}>
                  <div className={styles.configSectionTitle}>绑定的目标接口</div>
                  {forwardConfig.targetName ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span className={`${styles.nodeTypeTag} ${styles.fetch}`}>{TARGET_TYPE_LABEL[forwardConfig.targetType]}</span>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>{forwardConfig.targetName}</span>
                      <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>{forwardConfig.targetId}</span>
                    </div>
                  ) : (
                    <div className={styles.paramsPanelEmpty}>尚未绑定目标接口，返回配置页选择后这里会展示。</div>
                  )}
                </div>
                <ParamsPanel
                  customParams={customParams}
                  previewParams={previewParams}
                  paramBindings={forwardConfig.paramBindings}
                  onValueChange={(key, value) => setPreviewParams((prev) => ({ ...prev, [key]: value }))}
                />
              </div>
            </NodeConfigDrawer>
          )}

          {/* 历史编排版本面板 */}
          {versionPanelOpen && (
            <div className={styles.versionPanel} onMouseDown={(event) => event.stopPropagation()}>
              <div className={styles.versionPanelHead}>
                <strong>编排版本历史</strong>
                <button className={styles.versionPanelClose} onClick={() => setVersionPanelOpen(false)} aria-label="关闭">
                  <Icons.X size={14} />
                </button>
              </div>
              <p className={styles.versionPanelHint}>
                点击「预览」把该版本冻结的编排设置载入画布只读查看，也可在预览中用当前目标接口的样例数据调试该版本。仅列出编排内容有变化的发布版本，服务绑定/返回缓存的发布折叠到相邻版本。
              </p>
              {historyLoading && <p className={styles.versionPanelEmpty}>正在加载版本…</p>}
              {historyError && <p className={styles.versionPanelEmpty} style={{ color: 'var(--color-danger)' }}>{historyError}</p>}
              {!historyLoading && !historyError && historyVersions?.length === 0 && (
                <p className={styles.versionPanelEmpty}>该编排还没有发布过版本</p>
              )}
              {historyVersions?.map((row) => (
                <div key={row.id} className={`${styles.versionPanelRow} ${row.active ? styles.versionPanelRowActive : ''}`}>
                  <div className={styles.versionPanelRowTop}>
                    <span className={styles.versionPanelNo}>v{row.version}</span>
                    {row.active && <span className={styles.versionPanelBadgeActive}>生效中</span>}
                    {row.latest && !row.active && <span className={styles.versionPanelBadgeLatest}>最新</span>}
                  </div>
                  <div className={styles.versionPanelRowMain}>
                    <span className={styles.versionPanelComment}>{row.comment || '（无说明）'}</span>
                    <span className={styles.versionPanelTime}>{new Date(row.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>
                  </div>
                  <button className={styles.versionPanelPreviewBtn} onClick={() => void previewHistoryVersion(row)}>
                    预览
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 历史版本画布预览（只读）：覆盖整个工作区，退出后回到当前编辑内容 */}
          {previewState && (
            <div className={styles.versionPreviewOverlay}>
              <div className={styles.versionPreviewBanner}>
                <span className={styles.versionPreviewTitle}>
                  <Icons.Layers size={14} />
                  正在预览历史版本 v{previewState.version}（只读）
                </span>
                <span className={styles.versionPreviewHint}>画布为该版本冻结的编排设置；可调试，退出后返回当前编辑内容</span>
                <div className={styles.versionPreviewActions}>
                  <button className={styles.versionPreviewBtn} onClick={() => void debugHistoryVersion()} disabled={previewDebugLoading}>
                    {previewDebugLoading ? '调试中…' : '调试此版本'}
                  </button>
                  <button className={styles.versionPreviewBtn} onClick={() => { setPreviewState(null); setPreviewDebug(null); }}>
                    退出预览
                  </button>
                </div>
              </div>
              <div className={styles.versionPreviewCanvas}>
                <FlowCanvas
                  config={previewState.config}
                  meta={NODE_TYPE_META}
                  editingNodeId={null}
                  renderSummary={renderNodeSummary}
                  onSelectNode={() => {}}
                  onSelectInput={() => {}}
                  onDebugNode={() => {}}
                  onRemoveNode={() => {}}
                  onReorderNode={() => {}}
                  onPositionsChange={() => {}}
                  onDropNode={() => {}}
                  onTidy={() => {}}
                  fitRequest={fitRequest}
                />
                {(previewDebugLoading || previewDebug) && (
                  <div className={styles.versionPreviewDebug}>
                    {previewDebugLoading && <p className={styles.versionPreviewDebugText}>正在以当前目标接口的样例数据执行该版本编排…</p>}
                    {previewDebug && 'error' in previewDebug && (
                      <p className={styles.versionPreviewDebugError}>{previewDebug.error}</p>
                    )}
                    {previewDebug && !('error' in previewDebug) && (
                      <>
                        <div className={styles.versionPreviewDebugHead}>调试结果 · 原始输入 → 该版本编排后输出</div>
                        <JsonDiffView before={previewDebug.before} after={previewDebug.after} />
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <TrialDrawer
            open={drawerOpen}
            tab={drawerTab}
            onTab={setDrawerTab}
            onClose={() => setDrawerOpen(false)}
            data-drawer=""
          >
            {drawerTab === 'trial' && (
              <div className={styles.trialPane}>
                <div className={styles.trialCardSection}>
                  <div className={styles.trialCardSectionHeader}>
                    <div className={styles.trialCardSectionTitle}>
                      <Icons.Edit size={14} />
                      <span>参数输入 (Parameter Input)</span>
                    </div>
                    {customParams.length > 0 && (
                      <span className={styles.trialParamCount}>共 {customParams.length} 个参数</span>
                    )}
                  </div>
                  {customParams.length === 0 ? (
                    <div className={styles.trialEmptyParams}>当前转发未配置自定义输入参数，点击直接运行。</div>
                  ) : (
                    <div className={styles.trialParamsGrid}>
                      {customParams.map((param) => (
                        <label key={param.key} className={styles.trialParamField}>
                          <div className={styles.trialParamFieldLabel}>
                            <span className={styles.trialParamKey}>{param.key}</span>
                            <span className={styles.trialParamType}>{param.type}</span>
                          </div>
                          <input
                            type={param.type === 'number' || param.type === 'integer' ? 'number' : 'text'}
                            value={previewParams[param.key] || ''}
                            onChange={(event) => setPreviewParams((prev) => ({ ...prev, [param.key]: event.target.value }))}
                            className={styles.trialParamInput}
                            placeholder={param.defaultValue ? `默认值: ${param.defaultValue}` : '请输入参数值'}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 12, color: 'var(--color-text-muted)' }}>
                    <input
                      id="force-real-run"
                      type="checkbox"
                      checked={forceRealRun}
                      onChange={(event) => setForceRealRun(event.target.checked)}
                    />
                    <label htmlFor="force-real-run" style={{ cursor: 'pointer' }} title="开启后每次调试都跳过缓存重新执行取数与外呼（结果照常写缓存）">
                      强制真实执行（跳过调试缓存）
                    </label>
                  </div>
                  <div className={styles.trialRunBar}>
                    <button
                      type="button"
                      className={`${styles.trialExecuteBtn} ${debugLoading ? styles.running : ''}`}
                      onClick={runFullPipeline}
                      disabled={debugLoading}
                    >
                      <Icons.Activity size={14} />
                      <span>{debugLoading ? '正在执行编排...' : '试运行'}</span>
                    </button>
                  </div>
                </div>

                {isObjectLike(debugResult) && 'error' in debugResult && (
                  <div className={styles.trialErrorBox}>
                    <Icons.AlertTriangle size={15} />
                    <span>
                      {String(debugResult.error)}
                      {String(debugResult.error).includes('安全策略') && ' 出站调试只放行平台自身的 /mock 地址与公网地址。'}
                    </span>
                  </div>
                )}

                <div className={styles.trialCardSection}>
                  <div className={styles.trialCardSectionHeader}>
                    <div className={styles.trialCardSectionTitle}>
                      <Icons.Monitor size={14} />
                      <span>原始输出与编排后输出</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className={`${styles.diffToggleBtn} ${diffOpen ? styles.diffToggleBtnActive : ''}`}
                        onClick={() => setDiffOpen((open) => !open)}
                        disabled={orchestratedOutput == null}
                      >
                        {diffOpen ? '取消差异' : '查看差异'}
                      </button>
                      <button
                        type="button"
                        className={styles.diffToggleBtn}
                        onClick={() => setOutputOpen((open) => !open)}
                        disabled={orchestratedOutput == null}
                      >
                        {outputOpen ? '收拢 JSON' : '展开 JSON'}
                      </button>
                    </div>
                  </div>
                  {outputOpen && orchestratedOutput != null ? (
                    <JsonDiffView before={inputData} after={orchestratedOutput} highlight={diffOpen} />
                  ) : (
                    <div className={styles.trialEmptyParams}>
                      {orchestratedOutput != null
                        ? 'JSON 已收拢，点击右上角「展开 JSON」查看'
                        : (inputLoading ? '正在拉取实时数据...' : '先点击上方「试运行」获取原始输出与编排后输出')}
                    </div>
                  )}
                </div>

                {Object.keys(pipelineSources).length > 0 && (
                  <div className={styles.trialCardSection}>
                    <div className={styles.trialCardSectionHeader}>
                      <div className={styles.trialCardSectionTitle}>
                        <Icons.Globe size={14} />
                        <span>数据源结果</span>
                      </div>
                      <span className={styles.trialParamCount}>{Object.keys(pipelineSources).length} 个变量 · 默认收起</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {Object.entries(pipelineSources).map(([outputKey, value]) => {
                        const node = nodes.find((item) => item.type === 'fetch' && fetchOutputKeyOf(item.id, (item.config as FetchNodeConfig).outputKey) === outputKey);
                        const cfg = node?.type === 'fetch' ? node.config as FetchNodeConfig : null;
                        const targetName = cfg
                          ? (cfg.sourceType === 'http'
                              ? (cfg.url || '自由 HTTP')
                              : (fetchTargetNames[`${cfg.sourceType}:${cfg.targetId}`] || '未命名接口')
                                + (cfg.targetVersion != null ? ` · v${cfg.targetVersion}` : ''))
                          : '未匹配到节点';
                        const params = (cfg?.paramBindings || [])
                          .map((binding) => {
                            const from = binding.customParamKey
                              ? `$param.${binding.customParamKey}`
                              : binding.staticValue !== undefined ? `固定值 ${binding.staticValue}` : (binding.dataPath || '');
                            return from ? `${binding.targetParamKey}=${from}` : '';
                          })
                          .filter(Boolean);
                        return (
                          <details key={outputKey} className={styles.sourceResultItem}>
                            <summary className={styles.sourceResultSummary}>
                              <span className={styles.sourceResultName}>{targetName}</span>
                              <span className={styles.sourceResultMeta}>
                                {`$source.${outputKey}`}
                                {params.length > 0 ? ` · 入参 ${params.join('，')}` : ' · 无入参绑定'}
                              </span>
                            </summary>
                            <pre className={styles.trialOutputPre}>{JSON.stringify(value, null, 2)}</pre>
                          </details>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            {drawerTab === 'trace' && (
              <TraceTimeline
                inputData={inputData}
                nodes={sortedNodes}
                nodeResults={pipelineNodeResults}
                focusNodeId={traceFocus?.nodeId}
                focusToken={traceFocus?.token}
              />
            )}
            {drawerTab === 'config' && (
              <div className={styles.trialConfigPane}>
                <div className={styles.trialConfigHeader}>
                  <div className={styles.trialConfigTitle}>
                    <Icons.Code size={14} />
                    <span>编排配置 JSON（只读预览）</span>
                  </div>
                  <span className={styles.trialConfigCount}>{sortedNodes.length} 个节点</span>
                </div>
                <pre className={styles.trialOutputPre}>{configJsonPreview}</pre>
              </div>
            )}
          </TrialDrawer>

          <ChatBubble
            open={chatOpen}
            loading={chatLoading}
            unread={chatUnread}
            onOpen={() => void openChatPanel()}
            onClose={() => { setChatOpen(false); setModelPickerOpen(false); }}
          >
              <div className={`${styles.chatPanel} ${styles.chatPanelFloating}`}>
                <div className={styles.chatPanelHeader}>
                  <div>
                    <div className={styles.chatPanelTitle}>
                      <Icons.Sparkles size={16} />
                      AI Chat 对话页
                    </div>
                    <div className={styles.chatPanelDesc}>
                      基于当前编排 scheme、节点格式、参数定义和接口 output 生成工作流配置
                    </div>
                  </div>
                  <div className={styles.chatHeaderActions}>
                    <div className={styles.chatModelPicker}>
                      <button
                        className={styles.chatModelBtn}
                        type="button"
                        onClick={() => setModelPickerOpen((prev) => !prev)}
                        disabled={modelOptions.length === 0}
                        title={activeModel ? getModelOptionLabel(activeModel) : '选择模型'}
                      >
                        <Icons.Sparkles size={14} />
                        <span>{activeModel ? getModelOptionLabel(activeModel) : (modelLoading ? '读取模型中...' : '选择模型')}</span>
                      </button>
                      {modelPickerOpen && (
                        <div className={styles.chatModelMenu}>
                          <div className={styles.chatModelMenuHeader}>
                            <span>切换 AI 模型</span>
                            <button type="button" className={styles.chatModelRefreshBtn} onClick={() => void loadModelProfiles()}>
                              <Icons.Refresh size={12} />
                            </button>
                          </div>
                          {modelOptions.length > 0 ? modelOptions.map((option) => {
                            const optionKey = getAIModelSelectionKey(option);
                            const isActive = activeModelKey === optionKey || (!activeModelKey && option.isDefault);
                            return (
                              <button
                                key={optionKey}
                                type="button"
                                className={`${styles.chatModelOption} ${isActive ? styles.active : ''}`}
                                onClick={() => {
                                  setActiveModelKey(optionKey);
                                  setModelPickerOpen(false);
                                }}
                              >
                                <div>{option.profileName}</div>
                                <strong>{option.modelId}</strong>
                                {option.isDefault && <span>默认</span>}
                              </button>
                            );
                          }) : (
                            <div className={styles.chatModelEmpty}>还没有可用模型，请先去模型管理创建配置。</div>
                          )}
                        </div>
                      )}
                    </div>
                    <button className={styles.configCloseBtn} onClick={() => { setChatOpen(false); setModelPickerOpen(false); }} title="关闭 AI Chat">
                      <Icons.X size={18} />
                    </button>
                  </div>
                </div>

                <div className={styles.chatContextBar}>
                  <span>当前节点 {sortedNodes.length}</span>
                  <span>可用参数 {customParams.length}</span>
                  <span>{inputData ? '已加载 output' : '待加载 output'}</span>
                  <span>{activeModel ? `当前模型 ${activeModel.modelId}` : '未选择模型'}</span>
                </div>

                <div className={styles.chatSuggestionRow}>
                  {AI_CHAT_SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      className={styles.chatSuggestionBtn}
                      onClick={() => void sendChatMessage(suggestion)}
                      disabled={chatLoading}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>

                <div className={styles.chatMessages}>
                  {chatMessages.map((message) => (
                    <div
                      key={message.id}
                      className={`${styles.chatMessage} ${message.role === 'user' ? styles.user : styles.assistant} ${message.error ? styles.error : ''}`}
                    >
                      <div className={styles.chatMessageRole}>
                        {message.role === 'user' ? '你' : 'AI'}
                      </div>
                      <div className={styles.chatMessageBubble}>
                        {message.content}
                        {message.diffLines && message.diffLines.length > 0 && (
                          <div className={styles.chatDiffCard}>
                            <div className={styles.chatDiffTitle}>本次改动摘要</div>
                            {message.diffLines.map((line, index) => (
                              <div key={`${message.id}-diff-${index}`} className={styles.chatDiffItem}>
                                <span className={styles.chatDiffBullet}>•</span>
                                <span>{line}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className={`${styles.chatMessage} ${styles.assistant}`}>
                      <div className={styles.chatMessageRole}>AI</div>
                      <div className={styles.chatMessageBubble}>正在分析接口输出并生成可渲染的工作流配置...</div>
                    </div>
                  )}
                  <div ref={chatMessagesEndRef} />
                </div>

                <div className={styles.chatComposer}>
                  <textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void sendChatMessage();
                      }
                    }}
                    className={styles.chatTextarea}
                    placeholder="例如：保留 data.list 下的 id、name、status，新增 displayName 字段，并按 updatedAt 倒序只保留 10 条。"
                  />
                  <div className={styles.chatComposerFooter}>
                    <span className={styles.chatComposerHint}>Ctrl/Command + Enter 发送，并自动应用到画布</span>
                    <div className={styles.chatComposerActions}>
                      <button
                        className={styles.chatFixBtn}
                        onClick={() => void sendChatMessage(chatInput || '请仅修复当前体检报错，尽量少改动无关节点。', 'fix-validation')}
                        disabled={chatLoading || validationErrorCount === 0}
                        title={validationErrorCount === 0 ? '当前没有体检报错' : '仅修复当前体检报错'}
                      >
                        <Icons.AlertTriangle size={14} />
                        只修复体检报错
                      </button>
                      <button
                        className={styles.chatSendBtn}
                        onClick={() => void sendChatMessage()}
                        disabled={chatLoading || !chatInput.trim()}
                      >
                        <Icons.Send size={14} />
                        {chatLoading ? '生成中...' : '发送并应用'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
          </ChatBubble>

          {modelReminderOpen && (
            <div className={styles.chatPanelOverlay}>
              <div className={styles.modelReminderCard}>
                <div className={styles.modelReminderIcon}>
                  <Icons.Sparkles size={22} />
                </div>
                <div className={styles.modelReminderTitle}>请先配置 AI 模型</div>
                <div className={styles.modelReminderDesc}>
                  AI Chat 现在改为从“模型管理”中读取 OpenAI 兼容模型配置。请先添加至少一个模型来源，并设置默认 Model ID。
                </div>
                <div className={styles.modelReminderActions}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setModelReminderOpen(false)}
                  >
                    稍后再说
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      window.location.href = '/model-management';
                    }}
                  >
                    前往模型管理
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
      {confirmDialog}
    </>
  );
}

// ============================================
// Main Export: Toggle + Workspace
// ============================================

export default function OrchestrationEditor({
  config, onChange, onSave, forwardConfig, forwardId, customParams, runParams, versionStatus, onPublish,
}: {
  config: OrchestrationConfig;
  onChange: (config: OrchestrationConfig) => void;
  onSave?: (config?: OrchestrationConfig) => Promise<void> | void;
  forwardConfig: ForwardConfigRef;
  /** 转发接口 ID：工作流内查看/预览/调试历史编排版本用 */
  forwardId?: string;
  customParams: CustomParamDef[];
  runParams: Record<string, string>;
  /** 编排版本状态：编排内容（含工作流）需发布为新版本后才对运行时生效 */
  versionStatus?: { active: number; hasVersions: boolean; unpublishedChanges: boolean };
  /** 工作流顶栏「发布版本」入口（页面弹出发布确认框） */
  onPublish?: () => void;
}) {
  const [showWorkspace, setShowWorkspace] = useState(false);
  const nodeCount = config?.nodes?.length || 0;
  const vs = versionStatus;
  const versionBadge = !vs || vs.active === 0 ? null : vs.unpublishedChanges ? (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'var(--color-warning-soft, #fffbeb)', color: '#b45309', whiteSpace: 'nowrap' }} title="已保存的编排设置与生效版本不同：需发布为新版本后运行时才会切换">
      <Icons.AlertTriangle size={11} />
      生效 v{vs.active} · 有未发布改动
    </span>
  ) : (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'var(--color-success-soft)', color: 'var(--color-success)', whiteSpace: 'nowrap' }} title={`运行时按生效版本 v${vs.active} 的编排设置执行`}>
      <i style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
      生效 v{vs.active}
    </span>
  );

  return (
    <>
      <div className={styles.orchestrationEntry}>
        <div className={styles.entryLeft}>
          <div className={styles.entryIcon}><Icons.Settings size={20} /></div>
          <div className={styles.entryInfo}>
            <div className={styles.entryTitle}>高级数据编排</div>
            <div className={styles.entryDesc}>对接口返回结果进行实时数据清洗与转换</div>
          </div>
          {nodeCount > 0 ? (
            <span className={styles.statusConfigured}><Icons.Check size={10} /> 已启用 {nodeCount} 个节点</span>
          ) : (
            <span className={styles.statusUnconfigured}>未启用</span>
          )}
          {versionBadge}
        </div>
        <button className={styles.entryNavBtn} onClick={() => setShowWorkspace(true)} title="配置工作流">
          <Icons.ChevronRight size={20} />
        </button>
      </div>

      {showWorkspace && (
        <OrchestrationWorkspace
          config={config}
          onChange={onChange}
          onSave={onSave}
          onClose={() => setShowWorkspace(false)}
          forwardConfig={forwardConfig}
          forwardId={forwardId}
          customParams={customParams}
          runParams={runParams}
          versionBadge={versionBadge}
          onPublish={onPublish}
        />
      )}
    </>
  );
}
