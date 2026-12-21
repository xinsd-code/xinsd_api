import {
  ScheduledTask,
  ScheduledTaskApiType,
  ScheduledTaskInput,
  ScheduledTaskMapping,
} from './types';

export const SCHEDULED_TASK_API_TYPES: Array<{ value: ScheduledTaskApiType; label: string }> = [
  { value: 'db-api', label: 'DB API' },
  { value: 'forward', label: 'API 转发' },
  { value: 'api-client', label: 'API 接入' },
  { value: 'mock', label: 'Mock' },
];

export const CRON_PRESETS = [
  { label: '每分钟', value: '0 * * * * ?' },
  { label: '每小时', value: '0 0 * * * ?' },
  { label: '每天', value: '0 0 0 * * ?' },
];

/** 接口调试入参的位置分组：path 即 RESTful 路径占位符 */
export type InvokeParamLocation = 'path' | 'query' | 'body' | 'header' | 'template';

export interface InvokeParamDef {
  key: string;
  location: InvokeParamLocation;
  type?: string;
  description?: string;
  defaultValue?: string;
}

/** 各接口类型完整配置的读取端点（调试入参需要完整配置，列表 summary 不含参数定义） */
export const INVOKE_CONFIG_ENDPOINT: Record<ScheduledTaskApiType, string> = {
  'db-api': '/api/db-apis',
  forward: '/api/forwards',
  'api-client': '/api/api-client',
  mock: '/api/mocks',
};

export const INVOKE_PARAM_LOCATION_LABEL: Record<InvokeParamLocation, string> = {
  path: '路径参数',
  query: 'Query 参数',
  body: 'Body 参数',
  header: 'Header 参数',
  template: '模板变量',
};

function placeholderKeys(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  return [...text.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)].map((match) => match[1]);
}

/** 按接口实际配置提取入参定义：GET→Query、POST→Body、URL 占位符→RESTful 路径参数、Mock 响应占位符→模板变量 */
export function extractInvokeParams(apiType: ScheduledTaskApiType, config: unknown): InvokeParamDef[] {
  if (!config || typeof config !== 'object') return [];
  const record = config as Record<string, unknown>;
  const params: InvokeParamDef[] = [];
  const seen = new Set<string>();
  const push = (param: InvokeParamDef) => {
    const id = `${param.location}:${param.key}`;
    if (!param.key || seen.has(id)) return;
    seen.add(id);
    params.push(param);
  };
  const pairList = (key: string): Array<Record<string, unknown>> => (
    Array.isArray(record[key]) ? (record[key] as unknown[]).filter((item): item is Record<string, unknown> => !!item && typeof item === 'object') : []
  );

  if (apiType === 'db-api' || apiType === 'forward') {
    const method = typeof record.method === 'string' ? record.method.toUpperCase() : 'GET';
    const location: InvokeParamLocation = method === 'GET' || method === 'HEAD' ? 'query' : 'body';
    for (const def of pairList('customParams')) {
      push({
        key: typeof def.key === 'string' ? def.key : '',
        location,
        type: typeof def.type === 'string' ? def.type : undefined,
        description: typeof def.description === 'string' ? def.description : undefined,
        defaultValue: typeof def.defaultValue === 'string' && def.defaultValue ? def.defaultValue : undefined,
      });
    }
    return params;
  }

  if (apiType === 'api-client') {
    for (const key of placeholderKeys(record.url)) push({ key, location: 'path' });
    for (const pair of pairList('requestParams')) {
      push({
        key: typeof pair.key === 'string' ? pair.key : '',
        location: 'query',
        type: typeof pair.type === 'string' ? pair.type : undefined,
        defaultValue: typeof pair.value === 'string' && pair.value ? pair.value : undefined,
      });
    }
    for (const key of placeholderKeys(record.requestBody)) push({ key, location: 'body' });
    for (const pair of pairList('requestHeaders')) {
      for (const key of placeholderKeys(pair.value)) push({ key, location: 'header' });
    }
    return params;
  }

  for (const key of placeholderKeys(record.responseBody)) push({ key, location: 'template' });
  return params;
}

/** 读取 runParamsText；非法 JSON 时返回空对象（结构化表单写入前不抛错） */
export function readRunParams(text: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export interface MappingDraft {
  column: string;
  sourceType: 'params' | 'response';
  path: string;
}

export interface ScheduledTaskDraft {
  name: string;
  description: string;
  cron: string;
  enabled: boolean;
  apiType: ScheduledTaskApiType;
  apiId: string;
  /** 引用接口的版本固定：null=跟随最新已发布版本 */
  apiVersion: number | null;
  runParamsText: string;
  /** 数据库入库专用映射 */
  databaseMappings: MappingDraft[];
  /** Redis 缓存专用映射（决定每个 Key 写入的值） */
  redisMappings: MappingDraft[];
  databaseEnabled: boolean;
  databaseInstanceId: string;
  table: string;
  matchColumns: string[];
  redisEnabled: boolean;
  redisInstanceId: string;
  redisKey: string;
  expireSeconds: string;
  jobHandler: string;
  databaseRecordPath: string;
  redisRecordPath: string;
}

const SOURCE_PATH = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;
const COLUMN_NAME = /^[A-Za-z0-9_]+$/;
const CRON_PART = /^[A-Za-z0-9*,?\-/#]+$/;

export function createEmptyScheduledTaskDraft(): ScheduledTaskDraft {
  return {
    name: '',
    description: '',
    cron: '0 0 * * * ?',
    enabled: false,
    apiType: 'db-api',
    apiId: '',
    apiVersion: null,
    runParamsText: '{}',
    databaseMappings: [{ column: '', sourceType: 'response', path: '' }],
    redisMappings: [{ column: '', sourceType: 'response', path: '' }],
    databaseEnabled: false,
    databaseInstanceId: '',
    table: '',
    matchColumns: [],
    redisEnabled: false,
    redisInstanceId: '',
    redisKey: '',
    expireSeconds: '',
    jobHandler: 'scheduledApiTask',
    databaseRecordPath: '',
    redisRecordPath: '',
  };
}

const EMPTY_MAPPING: MappingDraft = { column: '', sourceType: 'response', path: '' };

export function scheduledTaskToDraft(task: ScheduledTask): ScheduledTaskDraft {
  // 映射优先读 sink 内的独立配置；旧任务无 sink 级映射时回退到顶层共享映射
  const legacyMappings = (task.mappings || []).map(splitMapping);
  const dbFromSink = (task.databaseSink?.mappings || []).map(splitMapping);
  const redisFromSink = (task.redisSink?.mappings || []).map(splitMapping);
  const databaseMappings = dbFromSink.length > 0
    ? dbFromSink
    : legacyMappings.length > 0 ? legacyMappings : [{ ...EMPTY_MAPPING }];
  const redisMappings = redisFromSink.length > 0
    ? redisFromSink
    : legacyMappings.length > 0 ? legacyMappings.map((item) => ({ ...item })) : [{ ...EMPTY_MAPPING }];
  return {
    name: task.name || '',
    description: task.description || '',
    cron: task.cron || '',
    enabled: Boolean(task.enabled),
    apiType: task.apiType,
    apiId: task.apiId || '',
    apiVersion: task.apiVersion ?? null,
    runParamsText: JSON.stringify(task.runParams || {}, null, 2),
    databaseMappings,
    redisMappings,
    databaseEnabled: Boolean(task.databaseSink?.enabled),
    databaseInstanceId: task.databaseSink?.instanceId || '',
    table: task.databaseSink?.table || '',
    matchColumns: task.databaseSink?.matchColumns || [],
    redisEnabled: Boolean(task.redisSink?.enabled),
    redisInstanceId: task.redisSink?.instanceId || '',
    redisKey: task.redisSink?.key || '',
    expireSeconds: task.redisSink?.expireSeconds ? String(task.redisSink.expireSeconds) : '',
    jobHandler: task.jobHandler || 'scheduledApiTask',
    databaseRecordPath: task.databaseSink?.recordPath ?? task.recordPath ?? '',
    redisRecordPath: task.redisSink?.recordPath ?? task.recordPath ?? '',
  };
}

function toMappingList(list: MappingDraft[]): ScheduledTaskMapping[] {
  return list.map(toMapping).filter((item) => item.column || item.source);
}

export function toScheduledTaskInput(draft: ScheduledTaskDraft): ScheduledTaskInput {
  const expireSeconds = draft.expireSeconds.trim() ? Number.parseInt(draft.expireSeconds.trim(), 10) : undefined;
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    cron: draft.cron.trim(),
    enabled: draft.enabled,
    apiType: draft.apiType,
    apiId: draft.apiId,
    apiVersion: draft.apiVersion,
    runParams: parseRunParams(draft.runParamsText),
    // 顶层 mappings 仅作旧版兼容占位，新配置分别存放在两个 sink 内
    mappings: [],
    databaseSink: draft.databaseEnabled
      ? {
          enabled: true,
          instanceId: draft.databaseInstanceId,
          table: draft.table,
          matchColumns: draft.matchColumns,
          recordPath: draft.databaseRecordPath,
          mappings: toMappingList(draft.databaseMappings),
        }
      : { enabled: false, matchColumns: [] },
    redisSink: draft.redisEnabled
      ? {
          enabled: true,
          instanceId: draft.redisInstanceId,
          key: draft.redisKey.trim(),
          expireSeconds,
          recordPath: draft.redisRecordPath,
          mappings: toMappingList(draft.redisMappings),
        }
      : { enabled: false },
    jobHandler: draft.jobHandler || 'scheduledApiTask',
  };
}

function validateMappingList(label: string, list: MappingDraft[]): string | null {
  const mappings = list.filter((item) => item.column.trim() || item.path.trim());
  if (mappings.length === 0) return `请配置${label}的字段映射`;
  const columns = new Set<string>();
  for (const mapping of mappings) {
    const column = mapping.column.trim();
    if (!COLUMN_NAME.test(column)) return '映射字段名不合法';
    if (columns.has(column)) return `映射字段重复：${column}`;
    columns.add(column);
    const path = mapping.path.trim().replace(/^\.+/, '');
    if (path && !SOURCE_PATH.test(path)) return '映射路径只允许字母、数字、下划线和点';
  }
  return null;
}

export function validateScheduledTaskDraft(draft: ScheduledTaskDraft): string | null {
  if (!draft.name.trim()) return '请输入任务名称';
  const cronError = validateCron(draft.cron);
  if (cronError) return cronError;
  if (!draft.apiId) return '请选择接口';
  try {
    parseRunParams(draft.runParamsText);
  } catch (error) {
    return error instanceof Error ? error.message : '调用入参不是合法 JSON';
  }
  if (!draft.databaseEnabled && !draft.redisEnabled) return '请至少打开数据库或 Redis 中的一项';

  if (draft.databaseEnabled) {
    const mappingError = validateMappingList('数据库入库', draft.databaseMappings);
    if (mappingError) return mappingError;
    if (!draft.databaseInstanceId) return '请选择数据库数据源';
    if (!draft.table) return '请选择目标表';
    if (draft.matchColumns.length === 0) return '请选择用于判断数据是否存在的匹配列';
    const columns = new Set(draft.databaseMappings.filter((item) => item.column.trim()).map((item) => item.column.trim()));
    if (draft.matchColumns.some((column) => !columns.has(column))) return '匹配列必须出现在字段映射中';
  }

  if (draft.redisEnabled) {
    const mappingError = validateMappingList('Redis 缓存', draft.redisMappings);
    if (mappingError) return mappingError;
    if (!draft.redisInstanceId) return '请选择 Redis 数据源';
    if (!draft.redisKey.trim()) return '请填写 Redis Key';
    if (draft.expireSeconds.trim()) {
      const expireSeconds = Number.parseInt(draft.expireSeconds.trim(), 10);
      if (!Number.isFinite(expireSeconds) || expireSeconds <= 0 || String(expireSeconds) !== draft.expireSeconds.trim()) {
        return '缓存有效时间必须是大于 0 的整数';
      }
    }
  }

  return null;
}

export function apiTypeLabel(apiType: ScheduledTaskApiType): string {
  return SCHEDULED_TASK_API_TYPES.find((item) => item.value === apiType)?.label || apiType;
}

export interface DebugField {
  source: 'params' | 'response';
  path: string;
  sample: string;
}

export interface DebugMappingPreview {
  rows: Array<Record<string, unknown>>;
  total: number;
}

export function validateDebugDraft(draft: ScheduledTaskDraft, action: 'invoke' | 'database' | 'redis'): string | null {
  if (!draft.apiId) return '请选择接口';
  try {
    parseRunParams(draft.runParamsText);
  } catch (error) {
    return error instanceof Error ? error.message : '调用入参不是合法 JSON';
  }
  if (action === 'invoke') return null;

  if (action === 'database') {
    const mappingError = validateMappingList('数据库入库', draft.databaseMappings);
    if (mappingError) return mappingError;
    if (!draft.databaseEnabled) return '请先启用数据库入库';
    if (!draft.databaseInstanceId) return '请选择数据库数据源';
    if (!draft.table) return '请选择目标表';
    if (draft.matchColumns.length === 0) return '请选择用于判断数据是否存在的匹配列';
    const columns = new Set(draft.databaseMappings.filter((item) => item.column.trim()).map((item) => item.column.trim()));
    if (draft.matchColumns.some((column) => !columns.has(column))) return '匹配列必须出现在字段映射中';
  }

  if (action === 'redis') {
    const mappingError = validateMappingList('Redis 缓存', draft.redisMappings);
    if (mappingError) return mappingError;
    if (!draft.redisEnabled) return '请先启用 Redis 缓存';
    if (!draft.redisInstanceId) return '请选择 Redis 数据源';
    if (!draft.redisKey.trim()) return '请填写 Redis Key';
    if (draft.expireSeconds.trim()) {
      const expireSeconds = Number.parseInt(draft.expireSeconds.trim(), 10);
      if (!Number.isFinite(expireSeconds) || expireSeconds <= 0 || String(expireSeconds) !== draft.expireSeconds.trim()) {
        return '缓存有效时间必须是大于 0 的整数';
      }
    }
  }

  return null;
}

export function previewDebugMappings(draft: ScheduledTaskDraft, response: unknown, recordPath: string, mappings: MappingDraft[]): DebugMappingPreview {
  let params: Record<string, unknown> = {};
  try {
    params = parseRunParams(draft.runParamsText);
  } catch {
    params = {};
  }
  const records = debugRecords(response, draft.apiType === 'db-api', recordPath);
  const usable = mappings.filter((item) => item.column.trim());
  if (usable.length === 0) return { rows: [], total: records.length };
  const rows = records.slice(0, 8).map((row) => {
    const mapped: Record<string, unknown> = {};
    for (const mapping of usable) {
      const path = mapping.path.trim().replace(/^\.+/, '');
      mapped[mapping.column.trim()] = readDebugPath(mapping.sourceType === 'params' ? params : row, path);
    }
    return mapped;
  });
  return { rows, total: records.length };
}

export function insertRedisKeyToken(key: string, path: string): string {
  const token = `{{response.${path.trim()}}}`;
  if (!path.trim() || key.includes(token)) return key;
  const trimmed = key.trim();
  return trimmed ? `${trimmed}:${token}` : token;
}

export function previewRedisKeys(draft: ScheduledTaskDraft, response: unknown, recordPath: string): { keys: string[]; total: number } {
  let params: Record<string, unknown> = {};
  try {
    params = parseRunParams(draft.runParamsText);
  } catch {
    params = {};
  }
  const records = debugRecords(response, draft.apiType === 'db-api', recordPath);
  const template = draft.redisKey.trim();
  if (!template || records.length === 0) return { keys: [], total: records.length };
  const usesResponse = /\{\{\s*response\b/.test(template);
  const keys = records.slice(0, 8).map((row, index) => {
    let key = resolveKeyTemplate(template, params, row);
    if (records.length > 1 && !usesResponse) {
      key = `${key}:${redisSuffix(draft, params, row, index)}`;
    }
    return key;
  });
  return { keys, total: records.length };
}

function resolveKeyTemplate(template: string, params: Record<string, unknown>, row: unknown): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, expression: string) => {
    const path = expression.trim();
    const fromParams = path === 'params' || path.startsWith('params.');
    const fromResponse = path === 'response' || path.startsWith('response.');
    if (!fromParams && !fromResponse) return '';
    const relative = path.includes('.') ? path.slice(path.indexOf('.') + 1) : '';
    const value = readDebugPath(fromParams ? params : row, relative);
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
    return JSON.stringify(value);
  });
}

function redisSuffix(draft: ScheduledTaskDraft, params: Record<string, unknown>, row: unknown, index: number): string {
  if (draft.databaseEnabled) {
    for (const column of draft.matchColumns) {
      const mapping = draft.redisMappings.find((item) => item.column.trim() === column);
      if (!mapping) continue;
      const value = readDebugPath(mapping.sourceType === 'params' ? params : row, mapping.path.trim().replace(/^\.+/, ''));
      if (value != null && String(value).trim()) return String(value);
    }
  }
  return String(index + 1);
}

function hasDbApiRows(response: unknown, apiType: string): boolean {
  return apiType === 'db-api' && !!response && typeof response === 'object' && !Array.isArray(response) && Array.isArray((response as { rows?: unknown }).rows);
}

function debugRecords(response: unknown, expandDbApiRows: boolean, recordPath: string): unknown[] {
  const path = recordPath.trim();
  if (!path) {
    if (expandDbApiRows && response && typeof response === 'object' && !Array.isArray(response)) {
      const rows = (response as { rows?: unknown }).rows;
      if (Array.isArray(rows)) return rows;
    }
    if (Array.isArray(response)) return response;
    return [response];
  }
  if (path === '$') return [response];
  const target = path === '.' ? response : readDebugPath(response, path);
  if (Array.isArray(target)) return target;
  if (target == null) return [];
  return [target];
}

export interface DataShapeOption {
  path: string;
  title: string;
  hint: string;
}

export function dataShapeOptions(response: unknown, apiType: string, listPaths: Array<{ path: string; count: number }>): DataShapeOption[] {
  const options: DataShapeOption[] = [];
  const expanded = debugRecords(response, apiType === 'db-api', '');
  const expandsByDefault = Array.isArray(response) || hasDbApiRows(response, apiType);
  if (expandsByDefault) {
    options.push({ path: '', title: '逐条写入', hint: `${expanded.length} 条` });
  }
  options.push({ path: '$', title: '整段作为一行', hint: '不拆开列表' });
  for (const item of listPaths) {
    if (item.path === '.' || (apiType === 'db-api' && item.path === 'rows')) continue;
    options.push({ path: item.path, title: `按 ${item.path} 逐条`, hint: `${item.count} 条` });
  }
  return options;
}

export function suggestRecordPath(response: unknown, apiType: string, listPaths: Array<{ path: string; count: number }>, current: string): string {
  const options = dataShapeOptions(response, apiType, listPaths);
  if (current && options.some((item) => item.path === current)) return current;
  if (Array.isArray(response) || hasDbApiRows(response, apiType)) return '';
  const objectLists = listPaths.filter((item) => {
    if (item.path === '.' || item.path === 'rows') return false;
    const value = readDebugPath(response, item.path);
    return Array.isArray(value) && value.some((row) => row !== null && typeof row === 'object' && !Array.isArray(row));
  });
  if (objectLists.length === 1) return objectLists[0].path;
  return options.some((item) => item.path === '$') ? '$' : '';
}

export function alignResponsePaths(mappings: MappingDraft[], recordPath: string): MappingDraft[] {
  if (!recordPath || recordPath === '$' || recordPath === '.') return mappings;
  const indexed = `${recordPath}.0.`;
  const direct = `${recordPath}.`;
  return mappings.map((mapping) => {
    if (mapping.sourceType !== 'response') return mapping;
    const path = mapping.path.trim();
    if (path.startsWith(indexed)) return { ...mapping, path: path.slice(indexed.length) };
    if (path.startsWith(direct) && !/^\d+(\.|$)/.test(path.slice(direct.length))) {
      return { ...mapping, path: path.slice(direct.length) };
    }
    return mapping;
  });
}

export function responseFieldsForShape(response: unknown, apiType: string, recordPath: string): DebugField[] {
  const records = debugRecords(response, apiType === 'db-api', recordPath);
  const sample = records[0];
  if (sample == null) return [];
  const envelope = recordPath === '$' || (recordPath === '' && !Array.isArray(response) && records.length <= 1);
  return sampleLeaves(sample, '', [], 0, 60, envelope).map((field) => ({ ...field, source: 'response' as const }));
}

function sampleLeaves(value: unknown, path: string, fields: Array<{ path: string; sample: string }>, depth: number, limit: number, stopAtLists: boolean): Array<{ path: string; sample: string }> {
  if (fields.length >= limit || depth > 6) return fields;
  if (Array.isArray(value)) {
    if (stopAtLists || value.length === 0) return fields;
    return sampleLeaves(value[0], path ? `${path}.0` : '0', fields, depth + 1, limit, false);
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (fields.length >= limit) return fields;
      if (!/^[A-Za-z0-9_]+$/.test(key)) continue;
      const next = path ? `${path}.${key}` : key;
      if (Array.isArray(child) && stopAtLists) continue;
      sampleLeaves(child, next, fields, depth + 1, limit, stopAtLists);
    }
    return fields;
  }
  const text = value == null ? 'null' : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value);
  const compact = text.replace(/\s+/g, ' ').trim();
  fields.push({ path, sample: compact.length > 80 ? `${compact.slice(0, 80)}…` : compact });
  return fields;
}

function readDebugPath(source: unknown, path: string): unknown {
  if (!path) return source;
  let current = source;
  for (const segment of path.split('.')) {
    if (typeof current === 'string' && (current.startsWith('{') || current.startsWith('['))) {
      try {
        const parsed = JSON.parse(current) as unknown;
        if (parsed && typeof parsed === 'object') current = parsed;
      } catch {
        // 非 JSON 文本按原值继续取值。
      }
    }
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index)) return null;
      current = current[index];
      continue;
    }
    if (!current || typeof current !== 'object') return null;
    current = (current as Record<string, unknown>)[segment];
  }
  return current ?? null;
}

function toMapping(draft: MappingDraft): ScheduledTaskMapping {
  const path = draft.path.trim().replace(/^\.+/, '');
  if (path && !SOURCE_PATH.test(path)) {
    return { column: draft.column.trim(), source: path };
  }
  return {
    column: draft.column.trim(),
    source: path ? `${draft.sourceType}.${path}` : draft.sourceType,
  };
}

function splitMapping(mapping: ScheduledTaskMapping): MappingDraft {
  if (mapping.source === 'params' || mapping.source.startsWith('params.')) {
    return {
      column: mapping.column,
      sourceType: 'params',
      path: mapping.source === 'params' ? '' : mapping.source.slice('params.'.length),
    };
  }
  return {
    column: mapping.column,
    sourceType: 'response',
    path: mapping.source === 'response' || !mapping.source.startsWith('response.') ? (mapping.source === 'response' ? '' : mapping.source) : mapping.source.slice('response.'.length),
  };
}

function parseRunParams(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('调用入参不是合法 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('调用入参需要是 JSON 对象');
  }
  return parsed as Record<string, unknown>;
}

function validateCron(cron: string): string | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 6 && parts.length !== 7) return 'Cron 需要 6 或 7 段 Quartz 表达式';
  if (parts.some((part) => !CRON_PART.test(part))) return 'Cron 含有非法字符';
  return null;
}
