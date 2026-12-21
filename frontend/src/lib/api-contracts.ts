export type JsonObject = Record<string, unknown>;
export type Contract = { id: string; title: string; group: string; officialApiId: string; sourceVersion: number; currentSourceVersion: number | null; revision: number; publishedVersion: number; visible: boolean; available: boolean; enabled: boolean; stale: boolean; hasDraftChanges?: boolean; specification?: JsonObject; versions?: ContractVersion[] };
export type ContractVersion = { version: number; sourceVersion: number; comment: string; createdAt: string; specification?: JsonObject };
export type Target = { id: string; name: string; method: string; externalPath: string; currentVersion: number; enabled: boolean; apiGroup: string };
export type Parameter = { name: string; in: string; required: boolean; description?: string; schema: JsonObject; example?: unknown };
export type Operation = { path: string; method: string; config: JsonObject; parameters: Parameter[]; responses: JsonObject; body: JsonObject };
export function object(value: unknown): JsonObject { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {}; }
export function operation(spec: JsonObject): Operation | null {
  const path = Object.keys(object(spec.paths))[0]; if (!path) return null;
  const item = object(object(spec.paths)[path]); const method = Object.keys(item).find((k) => ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'].includes(k)); if (!method) return null;
  const config = object(item[method]);
  return { path, method: method.toUpperCase(), config, parameters: (Array.isArray(config.parameters) ? config.parameters : []).filter((p) => p && typeof p === 'object') as Parameter[], responses: object(config.responses), body: object(config.requestBody) };
}
export async function contractApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || '契约请求失败'); return data;
}
export function requestFor(op: Operation, values: Record<string, string>, body: string) {
  if (!op.path.startsWith('/open/') || /[?#\\]/.test(op.path) || op.path.includes('..')) throw new Error('只能调用本站的 /open 接口');
  let path = op.path; const query = new URLSearchParams(); const headers: Record<string, string> = {};
  for (const p of op.parameters) {
    const value = values[`${p.in}:${p.name}`] ?? '';
    if (value === '') { if (p.required) throw new Error(`请填写必填参数 ${p.name}`); continue; }
    const type = object(p.schema).type;
    if (type && !['string', 'integer', 'number', 'boolean'].includes(String(type))) throw new Error('在线调试只支持标量参数，复杂参数请使用导出的契约');
    if (['integer', 'number'].includes(String(type)) && (!Number.isFinite(Number(value)) || (type === 'integer' && !Number.isInteger(Number(value))))) throw new Error(`${p.name} 须为${type === 'integer' ? '整数' : '数字'}`);
    if (type === 'boolean' && !['true', 'false'].includes(value)) throw new Error(`${p.name} 须为 true 或 false`);
    if (p.in === 'path') { if (['.', '..'].includes(value) || /[\\/%\r\n]/.test(value)) throw new Error('路径参数不能包含斜线、百分号或路径跳转'); path = path.replaceAll(`{${p.name}}`, encodeURIComponent(value)); }
    else if (p.in === 'query') query.set(p.name, value);
    else if (p.in === 'header') {
      if (['api-forge-key', 'x-api-forge-internal', 'cookie', 'host'].includes(p.name.toLowerCase()) || /[\r\n]/.test(p.name + value)) throw new Error('请求头不合法');
      headers[p.name] = value;
    }
  }
  if (/[{}]/.test(path)) throw new Error('请填写全部路径参数');
  if (op.body.required && !body.trim()) throw new Error('请填写请求体');
  if (body.trim()) { if (['GET', 'HEAD', 'TRACE'].includes(op.method)) throw new Error('该方法不发送请求体'); JSON.parse(body); headers['Content-Type'] = 'application/json'; }
  return { path: path + (query.size ? `?${query}` : ''), method: op.method, headers, body: body.trim() || undefined };
}
export function curlFor(request: ReturnType<typeof requestFor>, origin = window.location.origin) {
  const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
  const parts = [`curl -X ${request.method} ${quote(origin + request.path)}`, `  -H 'api-forge-key: <项目密钥>'`];
  for (const [name, value] of Object.entries(request.headers)) parts.push(`  -H ${quote(name + ': ' + value)}`);
  if (request.body) parts.push(`  --data-raw ${quote(request.body)}`);
  return parts.join(' \\\n');
}

/** 由示例值推导 schema（数组取首元素推 items，8 层封顶），导出与编辑共用 */
export function schemaFromValue(value: unknown, depth = 0): JsonObject {
  if (depth > 8) return { type: 'object' };
  if (Array.isArray(value)) {
    const out: JsonObject = { type: 'array' };
    if (value.length) out.items = schemaFromValue(value[0], depth + 1);
    return out;
  }
  if (value !== null && typeof value === 'object') {
    const properties: JsonObject = {};
    const required: string[] = [];
    for (const [key, child] of Object.entries(value as JsonObject)) { required.push(key); properties[key] = schemaFromValue(child, depth + 1); }
    const out: JsonObject = { type: 'object' };
    if (Object.keys(properties).length) { out.properties = properties; out.required = required; }
    return out;
  }
  if (typeof value === 'boolean') return { type: 'boolean', example: value };
  if (typeof value === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number', example: value };
  if (value === null) return { type: 'string' };
  return { type: 'string', example: String(value) };
}

export interface DocFieldRow { path: string; type: string; required: boolean; description: string; example: string }

function exampleText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return ''; }
}

/** 把 OpenAPI schema 展平为点路径字段行（对象递归；数组整行展示）；markRequired=false 用于响应字段 */
export function schemaToRows(schema: unknown, prefix = '', markRequired = true): DocFieldRow[] {
  const node = object(schema);
  const rows: DocFieldRow[] = [];
  const properties = object(node.properties);
  const requiredSet = markRequired ? new Set((Array.isArray(node.required) ? node.required : []).map(String)) : new Set<string>();
  for (const [name, child] of Object.entries(properties)) {
    const path = prefix ? `${prefix}.${name}` : name;
    const childNode = object(child);
    const type = String(childNode.type ?? '') || 'object';
    if (type === 'object' && Object.keys(object(childNode.properties)).length) {
      rows.push(...schemaToRows(child, path, markRequired));
      continue;
    }
    rows.push({ path, type, required: requiredSet.has(name), description: String(childNode.description ?? ''), example: exampleText(childNode.example) });
  }
  if (!rows.length && prefix) {
    rows.push({ path: prefix, type: String(node.type ?? '') || 'object', required: false, description: String(node.description ?? ''), example: exampleText(node.example) });
  }
  return rows;
}

/** 取 schema 上自动组装的示例对象（顶层 example 优先，其次按 properties 的 example 逐字段组装） */
export function schemaExample(schema: unknown): JsonObject | null {
  const node = object(schema);
  if (node.example !== undefined && node.example !== null && typeof node.example === 'object' && !Array.isArray(node.example)) {
    return node.example as JsonObject;
  }
  const out: JsonObject = {};
  const properties = object(node.properties);
  for (const [name, child] of Object.entries(properties)) {
    const childNode = object(child);
    if (childNode.example !== undefined) { out[name] = childNode.example; continue; }
    if (String(childNode.type ?? '') === 'object') {
      const nested = schemaExample(child);
      if (nested && Object.keys(nested).length) out[name] = nested;
    }
  }
  return Object.keys(out).length ? out : null;
}
