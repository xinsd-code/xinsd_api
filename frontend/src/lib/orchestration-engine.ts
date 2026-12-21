import { OrchestrationConfig, OrchestrationNode, FilterNodeConfig, MapNodeConfig, ComputeNodeConfig, SortNodeConfig } from './types';
import { mergeBranchResults, resolveExecutionPlan } from './orchestration-graph';

/** 一个工作流最多允许的数据源转发（fetch）节点数，与后端 OrchestrationEngine 保持一致。 */
export const MAX_FETCH_NODES = 2;

interface PathSegment {
  key: string;
  index: number | null;
  wildcard: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePath(path: string): PathSegment[] {
  return path
    .split('.')
    .filter(Boolean)
    .map((segment) => {
      const match = segment.match(/^([^[\]]+)(?:\[(\d*)\])?$/);
      if (!match) {
        return { key: segment, index: null, wildcard: false };
      }

      const key = match[1];
      const bracket = match[2];
      if (bracket === undefined) {
        return { key, index: null, wildcard: false };
      }
      if (bracket === '') {
        return { key, index: null, wildcard: true };
      }
      return { key, index: Number.parseInt(bracket, 10), wildcard: false };
    });
}

function cloneContainer(value: unknown): Record<string, unknown> | unknown[] {
  if (Array.isArray(value)) return [...value];
  if (isRecord(value)) return { ...value };
  return {};
}

function normalizeArrayPath(path: string): string {
  return path.replace(/\[\]/g, '').trim().replace(/\.$/, '');
}

function resolveRefValue(ref: string, data: unknown, context?: Record<string, unknown>): unknown {
  if (ref.startsWith('$param.') && context) {
    const paramKey = ref.slice(7);
    return context[paramKey];
  }
  if (ref.startsWith('$source.')) {
    return resolveSourceRef(ref.slice('$source.'.length), context);
  }

  // 与后端一致：JSONPath 写法归一，$.a[0].b / $ 指向当前数据
  if (ref === '$') return data;
  const path = ref.startsWith('$.') ? ref.slice(2) : ref;
  const dataValue = getByPath(data, path);
  // 与后端一致：显式 null 不直接返回，继续回退到 context 查找
  if (dataValue !== undefined && dataValue !== null) return dataValue;
  // hasOwn 与 Java Map.containsKey 语义一致（in 会命中 Object.prototype 继承属性）
  if (context && Object.hasOwn(context, ref)) return context[ref];
  return undefined;
}

function resolveSourceRef(rest: string, context?: Record<string, unknown>): unknown {
  const sources = context?.$sources;
  if (!isRecord(sources) || !rest) return undefined;
  const dot = rest.indexOf('.');
  const key = dot < 0 ? rest : rest.slice(0, dot);
  const path = dot < 0 ? '' : rest.slice(dot + 1);
  const source = sources[key];
  if (!path) return source;
  return getByPath(source, path);
}

/**
 * Get a value from a nested object using a dot-separated path.
 * e.g. getByPath({ a: { b: 1 } }, 'a.b') => 1
 */
function getByPath(obj: unknown, path: string): unknown {
  if (!path) return obj;
  const segments = parsePath(path);
  let values: unknown[] = [obj];
  let hasWildcard = false;

  for (const segment of segments) {
    const nextValues: unknown[] = [];

    for (const value of values) {
      if (!isRecord(value)) continue;
      // 与 Java Map.get 一致：只读自身属性，不命中 Object.prototype 继承属性
      const next = Object.hasOwn(value, segment.key) ? value[segment.key] : undefined;

      if (segment.wildcard) {
        hasWildcard = true;
        if (Array.isArray(next)) {
          nextValues.push(...next);
        }
      } else if (segment.index !== null) {
        if (Array.isArray(next)) {
          nextValues.push(next[segment.index]);
        }
      } else {
        nextValues.push(next);
      }
    }

    values = nextValues;
    if (values.length === 0) break;
  }

  if (hasWildcard) return values;
  return values[0];
}

/**
 * Set a value on a nested object using a dot-separated path.
 */
function setByPath(obj: unknown, path: string, value: unknown): unknown {
  if (!path) return value;
  const segments = parsePath(path);

  if (segments.some(segment => segment.wildcard)) {
    return obj;
  }

  const result = cloneContainer(obj);
  let current = result as Record<string, unknown>;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const isLast = i === segments.length - 1;

    if (segment.index !== null) {
      const existingValue = current[segment.key];
      const currentArray = Array.isArray(existingValue) ? [...existingValue] : [];
      if (isLast) {
        currentArray[segment.index] = value;
        current[segment.key] = currentArray;
      } else {
        currentArray[segment.index] = cloneContainer(currentArray[segment.index]);
        current[segment.key] = currentArray;
        current = currentArray[segment.index] as Record<string, unknown>;
      }
      continue;
    }

    if (isLast) {
      current[segment.key] = value;
    } else {
      current[segment.key] = cloneContainer(current[segment.key]);
      current = current[segment.key] as Record<string, unknown>;
    }
  }

  return result;
}

interface SelectionNode {
  terminal: boolean;
  children: Map<string, SelectionNode>;
}

function createSelectionNode(): SelectionNode {
  return {
    terminal: false,
    children: new Map<string, SelectionNode>(),
  };
}

function deepClone(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(item => deepClone(item));
  }
  if (isRecord(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      result[key] = deepClone(child);
    }
    return result;
  }
  return value;
}

function getOrCreateSelectionChild(node: SelectionNode, key: string): SelectionNode {
  const existing = node.children.get(key);
  if (existing) return existing;
  const created = createSelectionNode();
  node.children.set(key, created);
  return created;
}

function buildSelectionTree(paths: string[]): SelectionNode {
  const root = createSelectionNode();

  for (const path of paths) {
    // 与后端一致：空路径不跳过（空串使根节点 terminal=true → include 返回全量）
    const segments = parsePath(path ?? '');
    if (segments.length === 0) {
      root.terminal = root.children.size === 0;
      continue;
    }

    let current = root;
    for (const segment of segments) {
      if (current.terminal) {
        current.terminal = false;
      }
      current = getOrCreateSelectionChild(current, segment.key);
      if (segment.wildcard) {
        if (current.terminal) {
          current.terminal = false;
        }
        current = getOrCreateSelectionChild(current, '__ALL__');
      } else if (segment.index !== null) {
        if (current.terminal) {
          current.terminal = false;
        }
        current = getOrCreateSelectionChild(current, `[${segment.index}]`);
      }
    }
    current.terminal = current.children.size === 0;
  }

  return root;
}

function includeBySelection(value: unknown, node: SelectionNode): unknown {
  // 与后端一致：null 值字段直接剔除（包括 terminal 字段值为 null 的情况）
  if (value === undefined || value === null) return undefined;
  if (node.terminal) return deepClone(value);

  if (Array.isArray(value)) {
    const wildcardChild = node.children.get('__ALL__');
    if (wildcardChild) {
      const included = value
        .map(item => includeBySelection(item, wildcardChild))
        .filter(item => item !== undefined);
      return included;
    }

    // 与后端一致：数组下没有通配子节点时原样返回（非通配子路径/索引路径不参与 include 裁剪）
    return value;
  }

  if (!isRecord(value)) {
    return undefined;
  }

  const result: Record<string, unknown> = {};
  for (const [key, childNode] of node.children) {
    if (key === '__ALL__' || key.startsWith('[')) continue;
    const included = includeBySelection(value[key], childNode);
    if (included !== undefined) {
      result[key] = included;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function removeBySegments(current: unknown, segments: PathSegment[], index: number): unknown {
  if (current === null || current === undefined) return current;
  if (index >= segments.length) return current;
  const segment = segments[index];
  const isLast = index === segments.length - 1;

  if (Array.isArray(current)) {
    if (segment.wildcard) {
      if (isLast) return [];
      return current.map(item => removeBySegments(item, segments, index + 1));
    }

    if (segment.index !== null) {
      const next = [...current];
      if (segment.index < 0 || segment.index >= next.length) return next;
      if (isLast) {
        next.splice(segment.index, 1);
      } else {
        next[segment.index] = removeBySegments(next[segment.index], segments, index + 1);
      }
      return next;
    }

    return current.map(item => removeBySegments(item, segments, index));
  }

  if (!isRecord(current)) return current;

  const result: Record<string, unknown> = { ...current };
  if (!(segment.key in result)) return result;

  if (segment.wildcard) {
    const currentValue = result[segment.key];
    if (!Array.isArray(currentValue)) return result;
    if (isLast) {
      delete result[segment.key];
      return result;
    }
    result[segment.key] = currentValue.map((item: unknown) => removeBySegments(item, segments, index + 1));
    return result;
  }

  if (segment.index !== null) {
    if (!Array.isArray(result[segment.key])) return result;
    const currentValue = result[segment.key];
    const next = Array.isArray(currentValue) ? [...currentValue] : [];
    if (segment.index < 0 || segment.index >= next.length) {
      result[segment.key] = next;
      return result;
    }
    if (isLast) {
      next.splice(segment.index, 1);
    } else {
      next[segment.index] = removeBySegments(next[segment.index], segments, index + 1);
    }
    result[segment.key] = next;
    return result;
  }

  if (isLast) {
    delete result[segment.key];
    return result;
  }

  result[segment.key] = removeBySegments(result[segment.key], segments, index + 1);
  return result;
}

function removeByPath(data: unknown, path: string): unknown {
  const segments = parsePath(path);
  if (segments.length === 0) return data;
  return removeBySegments(data, segments, 0);
}

function splitArrayItemPath(path: string): { arrayPath: string; itemPath: string } | null {
  const marker = '[].';
  const markerIndex = path.indexOf(marker);
  if (markerIndex === -1) return null;

  const arrayPath = path.slice(0, markerIndex);
  const itemPath = path.slice(markerIndex + marker.length);
  if (!itemPath) return null;

  return { arrayPath, itemPath };
}

function isRefPath(path: string): boolean {
  return path.startsWith('$source.') || path.startsWith('$param.');
}

function applyArrayItemMapping(data: unknown, sourceData: unknown, fromPath: string, toPath: string, context?: Record<string, unknown>): unknown {
  const fromMeta = splitArrayItemPath(fromPath);
  if (!fromMeta) return data;

  const targetMeta = splitArrayItemPath(toPath);
  const sourceArrayPath = fromMeta.arrayPath;
  const itemSourcePath = fromMeta.itemPath;
  const targetArrayPath = targetMeta?.arrayPath ?? sourceArrayPath;
  const itemTargetPath = targetMeta?.itemPath ?? toPath;

  // 与后端一致：来源数组路径支持 $source./$param. 前缀（引用数据源转发结果/入参），此时不做当前数据回退
  const sourceArrayFromCurrent = !sourceArrayPath
    ? data
    : isRefPath(sourceArrayPath)
      ? resolveRefValue(sourceArrayPath, data, context)
      : getByPath(data, sourceArrayPath);
  const sourceArrayFromOriginal = sourceArrayPath && isRefPath(sourceArrayPath)
    ? undefined
    : (sourceArrayPath ? getByPath(sourceData, sourceArrayPath) : sourceData);
  const sourceArray = Array.isArray(sourceArrayFromCurrent)
    ? sourceArrayFromCurrent
    : sourceArrayFromOriginal;
  if (!Array.isArray(sourceArray)) return data;

  const targetArrayFromCurrent = targetArrayPath ? getByPath(data, targetArrayPath) : data;
  const targetArray = Array.isArray(targetArrayFromCurrent) ? targetArrayFromCurrent : null;

  const mappedArray = sourceArray.map((sourceItem, index) => {
    if (!isRecord(sourceItem)) return sourceItem;
    const sourceValue = getByPath(sourceItem, itemSourcePath);
    const targetItemCandidate = targetArray?.[index];
    const baseItem = isRecord(targetItemCandidate)
      ? targetItemCandidate
      : sourceItem;
    // 与后端一致：值为 null 的字段不搬移（无法区分"字段为 null"与"字段缺失"时一律跳过）
    if (sourceValue === undefined || sourceValue === null) return baseItem;

    let updatedItem = setByPath(baseItem, itemTargetPath, sourceValue);
    if (itemTargetPath !== itemSourcePath) {
      updatedItem = removeByPath(updatedItem, itemSourcePath);
    }
    return updatedItem;
  });

  if (targetArrayPath) {
    return setByPath(data, targetArrayPath, mappedArray);
  }
  return mappedArray;
}

function applyArrayItemCompute(
  data: unknown,
  fieldPath: string,
  expression: string | undefined,
  sourceField: string | undefined,
  context?: Record<string, unknown>
): unknown {
  const marker = '[].';
  const markerIndex = fieldPath.indexOf(marker);
  if (markerIndex === -1) return data;

  const arrayPath = fieldPath.slice(0, markerIndex);
  const itemTargetPath = fieldPath.slice(markerIndex + marker.length);
  if (!itemTargetPath) return data;

  const sourceArray = arrayPath ? getByPath(data, arrayPath) : data;
  if (!Array.isArray(sourceArray)) return data;

  const computedArray = sourceArray.map((item) => {
    if (!isRecord(item)) return item;

    let computedValue: unknown = undefined;
    if (sourceField) {
      computedValue = resolveRefValue(sourceField, item, context);
    } else if (expression) {
      try {
        computedValue = safeEvaluate(expression, item, context);
      } catch {
        computedValue = expression;
      }
    }

    return setByPath(item, itemTargetPath, computedValue);
  });

  if (arrayPath) {
    return setByPath(data, arrayPath, computedArray);
  }
  return computedArray;
}

/**
 * Apply a filter node: include or exclude specified fields.
 */
function applyFilter(data: unknown, config: FilterNodeConfig): unknown {
  if (!isRecord(data) && !Array.isArray(data)) return data;

  if (!config.fields || config.fields.length === 0) {
    return config.mode === 'include' ? (Array.isArray(data) ? [] : {}) : data;
  }

  if (config.mode === 'include') {
    const selectionTree = buildSelectionTree(config.fields);
    const included = includeBySelection(data, selectionTree);
    if (included === undefined) return Array.isArray(data) ? [] : {};
    return included;
  }

  let result = deepClone(data);
  for (const field of config.fields) {
    result = removeByPath(result, field);
  }
  return result;
}

/**
 * Apply a map node: rename fields or copy values into new paths.
 * from 支持 `$source.<key>.<path>`（数据源转发结果）与 `$param.<key>`（入参）引用，
 * 来源解析为空时该条映射跳过（与后端 applyMap 语义一致）。
 */
function applyMap(data: unknown, config: MapNodeConfig, context?: Record<string, unknown>): unknown {
  if (!isRecord(data) && !Array.isArray(data)) return data;

  if (Array.isArray(data)) {
    return data.map(item => applyMap(item, config, context));
  }

  const sourceSnapshot = deepClone(data);
  let result: Record<string, unknown> = { ...data };
  for (const mapping of config.mappings) {
    if (mapping.from.includes('[].')) {
      result = applyArrayItemMapping(result, sourceSnapshot, mapping.from, mapping.to, context) as Record<string, unknown>;
      continue;
    }

    const val = isRefPath(mapping.from)
      ? resolveRefValue(mapping.from, result, context)
      : getByPath(result, mapping.from) ?? getByPath(sourceSnapshot, mapping.from);
    // 与后端一致：解析结果为 null 时不做搬移/重命名
    if (val !== undefined && val !== null) {
      const nextResult = setByPath(result, mapping.to, val);
      result = nextResult as Record<string, unknown>;
      if (mapping.from !== mapping.to && !mapping.from.includes('.') && !mapping.from.includes('[')) {
        delete result[mapping.from];
      }
    }
  }
  return result;
}

/**
 * Apply a compute node: add new computed fields.
 * Supports {{field}} syntax in expressions for referencing data fields.
 * Supports {{$param.key}} for referencing custom params.
 */
function applyCompute(data: unknown, config: ComputeNodeConfig, context?: Record<string, unknown>): unknown {
  if (!isRecord(data) && !Array.isArray(data)) return data;

  if (Array.isArray(data)) {
    return data.map(item => applyCompute(item, config, context));
  }

  let result: Record<string, unknown> = { ...data };
  for (const comp of config.computations) {
    if (!comp.field) continue;

    if (comp.field.includes('[].')) {
      result = applyArrayItemCompute(result, comp.field, comp.expression, comp.sourceField, context) as Record<string, unknown>;
      continue;
    }
    
    let computedValue: unknown = undefined;
    if (comp.sourceField) {
      // Copy from existing field or param
      computedValue = resolveRefValue(comp.sourceField, result, context);
    } else if (comp.expression) {
      try {
        computedValue = safeEvaluate(comp.expression, result, context);
      } catch {
        computedValue = comp.expression;
      }
    }

    result = setByPath(result, comp.field, computedValue) as Record<string, unknown>;
  }
  return result;
}

/**
 * Safely evaluate an expression with {{field}} reference syntax.
 * Supports: {{fieldName}}, {{$param.key}}, basic arithmetic (+, -, *, /)
 * Example: "{{price}} * 0.1" or "{{$param.taxRate}} * {{total}}"
 */
function safeEvaluate(expression: string, data: Record<string, unknown>, context?: Record<string, unknown>): unknown {
  // Replace {{...}} references with actual values
  const templatePattern = /\{\{([^}]+)\}\}/g;
  const hasTemplates = templatePattern.test(expression);
  templatePattern.lastIndex = 0;
  
  if (hasTemplates) {
    let processedExpr = expression;
    const replacements: Array<{ placeholder: string; value: unknown }> = [];
    
    let match;
    while ((match = templatePattern.exec(expression)) !== null) {
      const ref = match[1].trim();
      let value: unknown = undefined;
      
      value = resolveRefValue(ref, data, context);
      
      replacements.push({ placeholder: match[0], value });
    }

    // If expression is just a single {{ref}}, return the value directly
    if (replacements.length === 1 && expression.trim() === replacements[0].placeholder) {
      return replacements[0].value ?? '';
    }

    // Replace all references with their values（与后端一致：全部出现处替换；数字用 Java Double.toString 格式）
    for (const rep of replacements) {
      if (typeof rep.value === 'number') {
        processedExpr = processedExpr.split(rep.placeholder).join(javaDoubleString(rep.value));
      } else if (typeof rep.value === 'string') {
        processedExpr = processedExpr.split(rep.placeholder).join(JSON.stringify(rep.value));
      } else if (rep.value === undefined || rep.value === null) {
        processedExpr = processedExpr.split(rep.placeholder).join('undefined');
      } else {
        processedExpr = processedExpr.split(rep.placeholder).join(JSON.stringify(rep.value));
      }
    }

    // 与后端一致：替换后仅含数字与四则运算符（含逗号/引号字符门）的表达式才求值
    if (/^[\d\s+\-*/().,"]+$/.test(processedExpr)) {
      try {
        return evalArithmetic(processedExpr);
      } catch {
        return processedExpr;
      }
    }
    return processedExpr;
  }

  // 与后端一致：不含 {{}} 的裸表达式原样返回，不做字段替换求值
  return expression;
}

/**
 * 后端替换数字时的格式化语义：JSON 整数被 Jackson 反序列化为 Integer → 纯整数字符串；
 * 小数是 Double → Java Double.toString 格式（|v| >= 1e7 或 < 1e-3 时走科学计数法，如 1.23456789E7）。
 */
function javaDoubleString(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  const abs = Math.abs(value);
  if (abs >= 1e-3 && abs < 1e7) {
    return String(value);
  }
  const scientific = value.toExponential();
  const [mantissa, exponent] = scientific.split('e');
  const normalizedMantissa = mantissa.includes('.') ? mantissa : `${mantissa}.0`;
  return `${normalizedMantissa}E${Number(exponent)}`;
}

/**
 * 逐语义复刻后端 Arith 求值器（OrchestrationEngine.Arith）：
 * 先去掉全部空格；factor 只消费一个正负号（连续符号视为非法，由上层回退原文）；
 * 括号缺失右半不报错（吞掉）；顶层不做尾随字符校验。除零按 IEEE754 得 Infinity。
 */
function evalArithmetic(rawExpr: string): number {
  const expr = rawExpr.split(' ').join('');
  let i = 0;

  const parseFactor = (): number => {
    if (i < expr.length && expr[i] === '(') {
      i++;
      const value = parse();
      if (i < expr.length && expr[i] === ')') {
        i++;
      }
      return value;
    }
    const start = i;
    if (i < expr.length && (expr[i] === '+' || expr[i] === '-')) {
      i++;
    }
    while (i < expr.length && (/[0-9]/.test(expr[i]) || expr[i] === '.')) {
      i++;
    }
    // Java Double.parseDouble 对 "", "+", ".", "1.2.3" 均抛错——保持一致以便上层回退原文
    const literal = expr.slice(start, i);
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(literal)) {
      throw new Error('bad number');
    }
    return Number.parseFloat(literal);
  };

  const parseTerm = (): number => {
    let value = parseFactor();
    while (i < expr.length && (expr[i] === '*' || expr[i] === '/')) {
      const op = expr[i];
      i++;
      const right = parseFactor();
      value = op === '*' ? value * right : value / right;
    }
    return value;
  };

  const parse = (): number => {
    let value = parseTerm();
    while (i < expr.length && (expr[i] === '+' || expr[i] === '-')) {
      const op = expr[i];
      i++;
      const right = parseTerm();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  };

  return parse();
}

/**
 * Apply a sort node: sort an array field and optionally limit results.
 * 与后端一致：sortField 原样使用（不做前缀剥离），arrayPath 缺省或目标不是数组时原样返回。
 */
function applySort(data: unknown, config: SortNodeConfig): unknown {
  if (!config.sortField) return data;

  const arrayPath = normalizeArrayPath(config.arrayPath || '');
  const sortField = config.sortField;

  let targetArray: unknown;
  if (arrayPath) {
    targetArray = getByPath(data, arrayPath);
  } else {
    targetArray = data;
  }
  if (!Array.isArray(targetArray)) {
    return data;
  }

  const sorted = sortArray(targetArray as unknown[], { ...config, sortField });

  if (arrayPath) {
    return setByPath(data, arrayPath, sorted);
  }
  return sorted;
}

function sortArray(arr: unknown[], config: SortNodeConfig): unknown[] {
  const sorted = [...arr].sort((a, b) => {
    const aVal = getByPath(a, config.sortField);
    const bVal = getByPath(b, config.sortField);

    if (typeof aVal === 'number' && typeof bVal === 'number') {
      return config.order === 'asc' ? aVal - bVal : bVal - aVal;
    }

    // 与后端一致：UTF-16 码点比较（compareTo），不用 localeCompare
    const aStr = aVal == null ? '' : String(aVal);
    const bStr = bVal == null ? '' : String(bVal);
    if (aStr === bStr) return 0;
    const byCodeUnit = aStr < bStr ? -1 : 1;
    return config.order === 'asc' ? byCodeUnit : -byCodeUnit;
  });

  return config.limit && config.limit > 0 ? sorted.slice(0, config.limit) : sorted;
}

/**
 * Apply a single orchestration node.
 */
export function applyNode(data: unknown, node: OrchestrationNode, context?: Record<string, unknown>): unknown {
  switch (node.type) {
    case 'filter':
      return applyFilter(data, node.config as FilterNodeConfig);
    case 'map':
      return applyMap(data, node.config as MapNodeConfig, context);
    case 'compute':
      return applyCompute(data, node.config as ComputeNodeConfig, context);
    case 'sort':
      return applySort(data, node.config as SortNodeConfig);
    case 'join': {
      const c = node.config as import('./types').JoinNodeConfig;
      const left = resolveRefValue(c.left, data, context), right = resolveRefValue(c.right, data, context);
      if (!Array.isArray(left) || !Array.isArray(right)) throw new Error('关联节点的左右输入必须是数组');
      const index = new Map<string, unknown>();
      for (const row of right) {
        const key = getByPath(row,c.rightKey);
        if (key != null && !index.has(String(key))) index.set(String(key),row);
      }
      return left.map(row => {
        const key = getByPath(row,c.leftKey);
        if (row == null || typeof row !== 'object' || Array.isArray(row)) throw new Error('左侧数组元素必须是对象');
        return { ...row, [c.as]: key == null ? null : index.get(String(key)) ?? null };
      });
    }
    case 'output': {
      const c = node.config as import('./types').OutputNodeConfig;
      const project = (row: unknown) => ({
        ...(c.mode === 'merge' && row && typeof row === 'object' ? row : {}),
        ...Object.fromEntries(Object.entries(c.fields).map(([key,ref]) => [key,resolveRefValue(ref,row,context) ?? null])),
      });
      return Array.isArray(data) ? data.map(project) : project(data);
    }
    case 'fetch':
      return data;
    default:
      return data;
  }
}

/** 与后端一致：按配置的节点总数（含未连线节点）校验数据源转发节点上限。 */
function ensureFetchLimit(config: OrchestrationConfig): void {
  const fetchCount = (config.nodes || []).filter((node) => node.type === 'fetch').length;
  if (fetchCount > MAX_FETCH_NODES) {
    throw new Error(`数据源转发节点最多支持 ${MAX_FETCH_NODES} 个`);
  }
}

/**
 * Apply the full orchestration pipeline: execute nodes in order.
 */
export function applyOrchestration(data: unknown, config: OrchestrationConfig, context?: Record<string, unknown>): unknown {
  if (!config || !config.nodes || config.nodes.length === 0) return data;
  ensureFetchLimit(config);

  const plan = resolveExecutionPlan(config);
  if (plan.hasCycle) throw new Error('编排连线存在循环，无法执行');
  const byId = new Map(config.nodes.map((node) => [node.id, node]));
  const results = new Map<string, unknown>();
  for (const id of plan.order) {
    results.set(id, applyNode(branchInput(id, data, results, plan.upstreams), byId.get(id)!, context));
  }
  if (plan.finalNodeIds.length === 0) return data;
  return mergeBranchResults(plan.finalNodeIds.map((id) => results.get(id)));
}

function branchInput(
  id: string,
  data: unknown,
  results: Map<string, unknown>,
  upstreams: Record<string, string[]>,
): unknown {
  const sources = upstreams[id] || [];
  if (sources.length === 0) return data;
  return mergeBranchResults(sources.map((source) => results.get(source)));
}

/**
 * fetch 节点的 $source 变量名：显式配置优先；未配置时按节点 id 自动生成
 * （id 中非字母数字下划线替换为下划线，数字开头补 s_ 前缀）。
 * 与后端 OrchestrationEngine.applyFetch 的兜底规则保持一致。
 */
export function fetchOutputKeyOf(nodeId: string, outputKey?: string): string {
  const trimmed = (outputKey || '').trim();
  if (trimmed) return trimmed;
  const sanitized = nodeId.replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(sanitized) ? sanitized : `s_${sanitized}`;
}
