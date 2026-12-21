'use client';

import FormSelect from '@/components/FormSelect';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import { Contract, DocFieldRow, JsonObject, contractApi, object, operation, schemaFromValue, schemaToRows } from '@/lib/api-contracts';
import { useCallback, useRef, useState } from 'react';
import drawer from './detail.module.css';

interface DocTabProps {
  detail: {
    id: string;
    name: string;
    method: string;
    externalPath: string;
    sourceType: string;
    currentVersion: number;
    sourceConfig: Record<string, unknown>;
  };
  showToast: (message: string, type?: 'success' | 'error') => void;
}

const PARAM_TYPES = ['string', 'integer', 'number', 'boolean'];
const FIELD_TYPES = ['string', 'integer', 'number', 'boolean', 'object', 'array'];
interface ParamRow { name: string; type: string; required: boolean; description: string; example: string }
type FieldRow = DocFieldRow;

const SCALAR_EXAMPLE_TYPES = ['string', 'integer', 'number', 'boolean'];

function exampleText(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return ''; }
}

function asText(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

/** 由点路径字段行重建嵌套 schema（数组 items 按示例首元素推导，与自动生成保持一致） */
function rowsToSchema(rows: FieldRow[]): JsonObject | null {
  interface TreeNode { type: string; required: boolean; description: string; example: string; children: Map<string, TreeNode> }
  const root = new Map<string, TreeNode>();
  const ensure = (map: Map<string, TreeNode>, key: string): TreeNode => {
    let node = map.get(key);
    if (!node) { node = { type: 'string', required: false, description: '', example: '', children: new Map() }; map.set(key, node); }
    return node;
  };
  for (const row of rows) {
    const parts = row.path.trim().split('.').filter(Boolean);
    if (!parts.length) continue;
    let map = root;
    let node: TreeNode | null = null;
    for (const part of parts) { node = ensure(map, part); map = node.children; }
    if (node) { node.type = row.type; node.required = row.required; node.description = row.description; node.example = row.example; }
  }
  const build = (map: Map<string, TreeNode>): JsonObject | null => {
    if (!map.size) return null;
    const properties: JsonObject = {};
    const required: string[] = [];
    for (const [name, node] of map) {
      const child = node.children.size ? build(node.children) : null;
      const entry: JsonObject = child ?? { type: node.type };
      if (node.type === 'array') {
        entry.type = 'array';
        let exampleValue: unknown;
        try { exampleValue = node.example.trim() ? JSON.parse(node.example) : undefined; } catch { exampleValue = undefined; }
        if (Array.isArray(exampleValue)) {
          if (exampleValue.length) entry.items = schemaFromValue(exampleValue[0]);
          entry.example = exampleValue;
        } else {
          entry.items = { type: 'string' };
        }
      }
      if (node.description) entry.description = node.description;
      if (!node.children.size && SCALAR_EXAMPLE_TYPES.includes(node.type) && node.example.trim()) {
        if (node.type === 'integer' || node.type === 'number') { const num = Number(node.example); if (Number.isFinite(num)) entry.example = num; }
        else if (node.type === 'boolean') { if (node.example === 'true' || node.example === 'false') entry.example = node.example === 'true'; }
        else entry.example = node.example;
      }
      properties[name] = entry;
      if (node.required) required.push(name);
    }
    const out: JsonObject = { type: 'object', properties };
    if (required.length) out.required = required;
    return out;
  };
  return build(root);
}

/** 由字段行示例重建示例 JSON（object 行跳过；array 行示例须为合法 JSON 数组） */
function rowsToExample(rows: FieldRow[]): JsonObject | null {
  const out: JsonObject = {};
  for (const row of rows) {
    const parts = row.path.trim().split('.').filter(Boolean);
    if (!parts.length) continue;
    if (row.type === 'object') continue;
    let value: unknown = row.example;
    if (row.type === 'array') { try { value = row.example.trim() ? JSON.parse(row.example) : undefined; } catch { value = undefined; } if (value === undefined) continue; }
    else if (row.type === 'integer' || row.type === 'number') { const num = Number(row.example); if (!Number.isFinite(num)) continue; value = num; }
    else if (row.type === 'boolean') { if (row.example !== 'true' && row.example !== 'false') continue; value = row.example === 'true'; }
    let cursor: JsonObject = out;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const key = parts[i];
      if (!(cursor[key] instanceof Object) || Array.isArray(cursor[key])) cursor[key] = {};
      cursor = cursor[key] as JsonObject;
    }
    if (value !== undefined) cursor[parts[parts.length - 1]] = value;
  }
  return Object.keys(out).length ? out : null;
}

const emptyFieldRow = (): FieldRow => ({ path: '', type: 'string', required: false, description: '', example: '' });
const emptyParamRow = (): ParamRow => ({ name: '', type: 'string', required: false, description: '', example: '' });

function toParamRows(parameters: JsonObject[], where: string): ParamRow[] {
  return parameters.filter((p) => asText(p.in) === where).map((p) => ({
    name: asText(p.name),
    type: asText(object(p.schema).type) || 'string',
    required: p.required === true,
    description: asText(p.description),
    example: exampleText(p.example),
  }));
}

const emptyText: React.CSSProperties = { margin: '8px 4px', fontSize: 12.5, color: 'var(--color-text-muted)' };
const chipStyle: React.CSSProperties = { background: 'var(--color-primary-soft, #eef4ff)', color: 'var(--color-primary)', padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 700 };
const badgeStyle: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', background: 'var(--color-bg-subtle)', border: '1px solid var(--color-border)', borderRadius: 999, padding: '1px 8px' };
const examplePreStyle: React.CSSProperties = { margin: 0, padding: 12, background: 'var(--color-bg-subtle)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6, overflow: 'auto', maxHeight: 320, whiteSpace: 'pre-wrap', wordBreak: 'break-word' };

/** 预览态字段/参数行：名称徽标 + 类型 + 必需/可选 + 说明 + 示例（图一式） */
function RowLines({ lines }: { lines: Array<{ code: string; type: string; required: boolean; description: string; example: string }> }) {
  if (!lines.length) return <p style={emptyText}>无字段。</p>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {lines.map((line, index) => (
        <div key={`${line.code}:${index}`} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '12px 4px', borderBottom: index < lines.length - 1 ? '1px solid var(--color-border)' : 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <code style={chipStyle}>{line.code}</code>
            <span style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', fontFamily: 'var(--font-mono)' }}>{line.type}</span>
            {line.required
              ? <span style={{ fontSize: 11, fontWeight: 700, color: '#b45309' }}>必需</span>
              : <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)' }}>可选</span>}
          </div>
          {line.description && <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{line.description}</div>}
          {line.example !== '' && (
            <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              示例：<code style={{ fontFamily: 'var(--font-mono)', background: 'var(--color-bg-subtle)', padding: '1px 6px', borderRadius: 4 }}>{line.example}</code>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const paramLines = (rows: ParamRow[]) => rows.map((row) => ({ code: row.name, ...row }));
const fieldLines = (rows: FieldRow[]) => rows.map((row) => ({ code: row.path, ...row }));

/** 编辑态：参数行（query/header） */
function ParamRowsEditor({ title, rows, onChange }: { title: string; rows: ParamRow[]; onChange: (rows: ParamRow[]) => void }) {
  const update = (index: number, patch: Partial<ParamRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 800 }}>{title}</span>
        <button className="btn btn-ghost btn-sm" onClick={() => onChange([...rows, emptyParamRow()])}><Icons.Plus size={13} />添加参数</button>
      </div>
      {rows.length === 0 && <p style={emptyText}>无参数，可点击「添加参数」补充。</p>}
      {rows.map((row, index) => (
        <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 1fr) 108px 64px minmax(140px, 1.4fr) minmax(110px, 1fr) 32px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
          <input className="form-input" style={{ fontFamily: 'var(--font-mono)' }} value={row.name} placeholder="参数名" onChange={(e) => update(index, { name: e.target.value })} />
          <FormSelect value={row.type} onChange={(e) => update(index, { type: e.target.value })}>
            {PARAM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </FormSelect>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <input type="checkbox" checked={row.required} onChange={(e) => update(index, { required: e.target.checked })} />必填
          </label>
          <input className="form-input" value={row.description} placeholder="说明" onChange={(e) => update(index, { description: e.target.value })} />
          <input className="form-input" style={{ fontFamily: 'var(--font-mono)' }} value={row.example} placeholder="示例" onChange={(e) => update(index, { example: e.target.value })} />
          <button className="btn btn-ghost btn-sm" title="删除该参数" onClick={() => onChange(rows.filter((_, i) => i !== index))}><Icons.Trash size={13} /></button>
        </div>
      ))}
    </div>
  );
}

/** 编辑态：Body/响应字段行（点路径，对象嵌套用 user.id） */
function FieldRowsEditor({ title, badge, rows, onChange, disabled, disabledHint }: {
  title: string;
  badge?: string;
  rows: FieldRow[];
  onChange: (rows: FieldRow[]) => void;
  disabled?: boolean;
  disabledHint?: string;
}) {
  const update = (index: number, patch: Partial<FieldRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div style={disabled ? { opacity: 0.6 } : undefined}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 800 }}>{title}</span>
          {badge && <span style={badgeStyle}>{badge}</span>}
        </div>
        {!disabled && <button className="btn btn-ghost btn-sm" onClick={() => onChange([...rows, emptyFieldRow()])}><Icons.Plus size={13} />添加字段</button>}
      </div>
      {disabled ? <p style={emptyText}>{disabledHint || '不可编辑。'}</p> : (
        <>
          {rows.length === 0 && <p style={emptyText}>无字段，可点击「添加字段」补充；对象嵌套用点路径，如 user.id。</p>}
          {rows.map((row, index) => (
            <div key={index} style={{ display: 'grid', gridTemplateColumns: 'minmax(130px, 1.2fr) 108px 64px minmax(140px, 1.4fr) minmax(110px, 1fr) 32px', gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <input className="form-input" style={{ fontFamily: 'var(--font-mono)' }} value={row.path} placeholder="字段路径，如 user.id" onChange={(e) => update(index, { path: e.target.value })} />
              <FormSelect value={row.type} onChange={(e) => update(index, { type: e.target.value })}>
                {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </FormSelect>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <input type="checkbox" checked={row.required} onChange={(e) => update(index, { required: e.target.checked })} />必填
              </label>
              <input className="form-input" value={row.description} placeholder="说明" onChange={(e) => update(index, { description: e.target.value })} />
              <input className="form-input" style={{ fontFamily: 'var(--font-mono)' }} value={row.example} placeholder="示例" onChange={(e) => update(index, { example: e.target.value })} />
              <button className="btn btn-ghost btn-sm" title="删除该字段" onClick={() => onChange(rows.filter((_, i) => i !== index))}><Icons.Trash size={13} /></button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export default function DocTab({ detail, showToast }: DocTabProps) {
  const [phase, setPhase] = useState<'loading' | 'ready'>('loading');
  const [contract, setContract] = useState<Contract | null>(null);
  const [spec, setSpec] = useState<JsonObject | null>(null);
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');

  // 编辑缓冲：预览/编辑共用同一份行数据，编辑态直接改行，预览态实时反映
  const [docName, setDocName] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [pathParams, setPathParams] = useState<JsonObject[]>([]);
  const [queryRows, setQueryRows] = useState<ParamRow[]>([]);
  const [headerRows, setHeaderRows] = useState<ParamRow[]>([]);
  const [bodyRows, setBodyRows] = useState<FieldRow[]>([]);
  const [respRows, setRespRows] = useState<FieldRow[]>([]);
  const [statusCode, setStatusCode] = useState('200');
  const [baseline, setBaseline] = useState('');
  const loadStarted = useRef(false);
  const { confirm, confirmDialog } = useConfirm();

  const signature = JSON.stringify({ docName, docDesc, queryRows, headerRows, bodyRows, respRows, statusCode });
  const dirty = signature !== baseline;

  const hydrate = useCallback((nextSpec: JsonObject) => {
    const op = operation(nextSpec);
    if (!op) { setLoadError('生成的文档缺少有效的路径与操作'); return; }
    setSpec(nextSpec);
    const name = asText(object(nextSpec.info).title) || detail.name;
    const desc = asText(op.config.description);
    const query = toParamRows(op.parameters as unknown as JsonObject[], 'query');
    const header = toParamRows(op.parameters as unknown as JsonObject[], 'header');
    const bodySchema = object(object(object(op.body.content)['application/json']).schema);
    const body = schemaToRows(bodySchema);
    const primaryEntry = Object.entries(op.responses).find(([code]) => !['401', '429', 'default'].includes(code));
    const status = primaryEntry ? primaryEntry[0] : '200';
    const primaryObj = object(primaryEntry?.[1]);
    const mediaType = Object.keys(object(primaryObj.content))[0] || 'application/json';
    const mediaObj = object(object(primaryObj.content)[mediaType]);
    const resp = mediaType.includes('event-stream') ? [] : schemaToRows(mediaObj.schema, '', false);
    setDocName(name);
    setDocDesc(desc);
    setPathParams(op.parameters.filter((p) => p.in === 'path') as unknown as JsonObject[]);
    setQueryRows(query);
    setHeaderRows(header);
    setBodyRows(body);
    setRespRows(resp);
    setStatusCode(status);
    setBaseline(JSON.stringify({ docName: name, docDesc: desc, queryRows: query, headerRows: header, bodyRows: body, respRows: resp, statusCode: status }));
  }, [detail.name]);

  const load = useCallback(async () => {
    setPhase('loading');
    setLoadError('');
    setError('');
    setMessage('');
    try {
      const list = await contractApi<Contract[]>('/api/api-contracts');
      const found = list.find((item) => item.officialApiId === detail.id) || null;
      if (found) {
        const full = await contractApi<Contract>(`/api/api-contracts/${found.id}`);
        if (!full.specification) throw new Error('契约缺少文档内容');
        setContract(full);
        hydrate(full.specification);
      } else {
        const generated = await contractApi<{ sourceVersion: number; specification: JsonObject }>(`/api/api-contracts/generate/${detail.id}`);
        setContract(null);
        hydrate(generated.specification);
      }
      setPhase('ready');
    } catch (e) {
      setLoadError((e as Error).message || '加载接口文档失败');
    }
  }, [detail.id, hydrate]);

  if (phase === 'loading' && !spec && !loadError && !loadStarted.current) {
    loadStarted.current = true;
    void load();
  }

  if (loadError) {
    return (
      <div className={drawer.tabPane}>
        <section className={drawer.panel}>
          <p style={{ color: 'var(--color-danger)', fontSize: 13 }}>{loadError}</p>
          <button className="btn btn-secondary btn-sm" onClick={() => { loadStarted.current = false; void load(); }}>重试</button>
        </section>
      </div>
    );
  }

  if (phase === 'loading' || !spec) {
    return <div className={drawer.tabPane}><section className={drawer.panel}><div className={drawer.chartState}>正在生成接口文档…</div></section></div>;
  }

  const op = operation(spec);
  if (!op) { return <div className={drawer.tabPane}><section className={drawer.panel}><div className={drawer.chartState}>文档缺少有效的路径与操作</div></section></div>; }
  const methodLower = op.method.toLowerCase();

  /** 由编辑缓冲重建 OpenAPI 文档（路径参数、servers/security/components 等保留原样） */
  const buildSpecification = (): JsonObject => {
    const next: JsonObject = JSON.parse(JSON.stringify(spec));
    next.info = { ...object(next.info), title: docName };
    const paths = object(next.paths);
    const item = object(paths[op.path]);
    const operationNode: JsonObject = {
      ...object(item[methodLower]),
      summary: docName,
      description: docDesc,
      parameters: [
        ...pathParams,
        ...queryRows.filter((row) => row.name.trim()).map((row) => ({
          name: row.name.trim(), in: 'query', required: row.required, description: row.description,
          schema: { type: row.type }, ...(row.example.trim() ? { example: row.example } : {}),
        })),
        ...headerRows.filter((row) => row.name.trim()).map((row) => ({
          name: row.name.trim(), in: 'header', required: row.required, description: row.description,
          schema: { type: row.type }, ...(row.example.trim() ? { example: row.example } : {}),
        })),
      ],
    };
    // 响应：主状态码内容按缓冲重建，其余（401/429/default）保留
    const previousResponses = object(operationNode.responses);
    const previousPrimaryCode = Object.keys(previousResponses).find((code) => !['401', '429', 'default'].includes(code)) || statusCode;
    const previousPrimary = object(previousResponses[previousPrimaryCode]);
    const mediaType = Object.keys(object(previousPrimary.content))[0] || 'application/json';
    const responses: JsonObject = {};
    for (const [code, value] of Object.entries(previousResponses)) {
      if (code === statusCode || ['401', '429', 'default'].includes(code)) responses[code] = value;
    }
    if (mediaType.includes('event-stream')) {
      responses[statusCode] = { ...previousPrimary, description: asText(previousPrimary.description) || '接口响应（文本流）' };
    } else {
      const schema = rowsToSchema(respRows);
      const example = rowsToExample(respRows);
      const mediaEntry: JsonObject = { schema: schema ?? object(object(previousPrimary.content)[mediaType]).schema };
      if (example) mediaEntry.example = example;
      responses[statusCode] = { description: '接口响应', content: { [mediaType]: mediaEntry } };
    }
    operationNode.responses = responses;
    // 请求体：非 GET/HEAD 按缓冲重建 schema 与示例
    if (object(operationNode.requestBody).content) {
      const schema = rowsToSchema(bodyRows);
      const example = rowsToExample(bodyRows);
      const mediaEntry: JsonObject = { schema: schema ?? object(object(object(operationNode.requestBody).content)['application/json']).schema };
      if (example) mediaEntry.example = example;
      operationNode.requestBody = { ...object(operationNode.requestBody), content: { 'application/json': mediaEntry } };
    }
    item[methodLower] = operationNode;
    paths[op.path] = item;
    return next;
  };

  const saveDraft = async (): Promise<Contract> => {
    const payload = {
      officialApiId: detail.id,
      sourceVersion: detail.currentVersion,
      specification: buildSpecification(),
      revision: contract?.revision ?? 0,
    };
    const saved = contract
      ? await contractApi<Contract>(`/api/api-contracts/${contract.id}`, 'PUT', payload)
      : await contractApi<Contract>('/api/api-contracts', 'POST', payload);
    setContract(saved);
    hydrate(saved.specification as JsonObject);
    return saved;
  };

  const handleSave = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      await saveDraft();
      setMessage('文档草稿已保存');
      showToast('文档草稿已保存');
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  /** 按原始接口当前的入参与返回重新生成文档（本地缓冲替换，保存后才落库） */
  const regenerate = async () => {
    if (contract || dirty) {
      if (!(await confirm({ message: '将按原始接口当前的入参与返回重新生成文档，覆盖现有内容（含手工修改）。继续？', confirmText: '重新生成' }))) return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const generated = await contractApi<{ sourceVersion: number; specification: JsonObject }>(`/api/api-contracts/generate/${detail.id}`);
      hydrate(generated.specification);
      setMode('preview');
      setMessage('已按原始接口重新生成，确认内容后请保存');
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  const stale = contract ? contract.stale : false;
  const bodyExample = rowsToExample(bodyRows);
  const respExample = rowsToExample(respRows);
  const previousPrimaryEntry = Object.entries(object(op.config.responses)).find(([code]) => !['401', '429', 'default'].includes(code));
  const primaryObj = object(previousPrimaryEntry?.[1]);
  const mediaType = Object.keys(object(primaryObj.content))[0] || 'application/json';
  const isStream = mediaType.includes('event-stream');
  const storedBodyExample = object(object(object(op.body.content)['application/json'])).example;
  const storedRespExample = object(object(object(primaryObj.content)[mediaType])).example;

  return (
    <div className={drawer.tabPane} style={{ maxWidth: 980 }}>
      {/* 顶部：门户状态 + 操作 */}
      <section className={drawer.panel}>
        <div className={drawer.panelHead}>
          <div>
            <div className={drawer.panelTitle}>接口文档</div>
            <div className={drawer.panelHint}>
              按原始接口的入参和返回自动生成 · {contract ? `文档修订 ${contract.revision}` : '尚未保存'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {mode === 'preview' ? (
              <>
                <button className="btn btn-ghost btn-sm" disabled={busy} title="按原始接口当前的入参与返回重新生成文档" onClick={() => void regenerate()}><Icons.Refresh size={13} />重新生成</button>
                <button className="btn btn-secondary btn-sm" onClick={() => setMode('edit')}><Icons.Edit size={13} />编辑文档</button>
              </>
            ) : (
              <>
                <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setMode('preview')}>返回预览</button>
                <button className="btn btn-primary btn-sm" disabled={busy || !dirty} title={dirty ? undefined : '内容未修改'} onClick={() => void handleSave()}>{busy ? '处理中…' : '保存文档'}</button>
              </>
            )}
          </div>
        </div>
        {stale && (
          <p style={{ margin: '8px 0 0', fontSize: 12.5, color: '#b45309' }}>
            正式接口版本已变化（文档对应源版本 v{contract?.sourceVersion}，当前 v{detail.currentVersion}）；请按最新入参核对文档内容后保存。
          </p>
        )}
        {message && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--color-success)' }}>{message}</p>}
        {error && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--color-danger)' }}>{error}</p>}
      </section>

      {/* 接口说明 */}
      <section className={drawer.panel}>
        <div className={drawer.panelHead}><div className={drawer.panelTitle}>接口说明</div></div>
        {mode === 'preview' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className={`method-badge method-${methodLower}`} style={{ fontSize: 11 }}>{op.method}</span>
              <code style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>{op.path}</code>
            </div>
            <strong style={{ fontSize: 15 }}>{docName}</strong>
            {docDesc
              ? <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)', whiteSpace: 'pre-wrap' }}>{docDesc}</p>
              : <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-text-muted)' }}>暂无说明，编辑文档可补充。</p>}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              接口名称
              <input className="form-input" value={docName} onChange={(event) => setDocName(event.target.value)} maxLength={255} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
              接口说明
              <textarea className="form-textarea" style={{ minHeight: 64 }} value={docDesc} onChange={(event) => setDocDesc(event.target.value)} placeholder="补充接口用途、调用注意事项等" />
            </label>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>
              {op.method} <code style={{ fontFamily: 'var(--font-mono)' }}>{op.path}</code>
              {pathParams.length > 0 && ` · 路径参数 ${pathParams.map((p) => asText(p.name)).join('、')}（由对外路径决定，自动带入）`}
            </div>
          </div>
        )}
      </section>

      {/* 请求参数 */}
      <section className={drawer.panel}>
        <div className={drawer.panelHead}><div className={drawer.panelTitle}>请求参数</div></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {mode === 'preview' ? (
            <>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>Query 参数</div>
                <RowLines lines={paramLines(queryRows)} />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>Header 参数</div>
                <RowLines lines={paramLines(headerRows)} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>Body 参数</span>
                  <span style={badgeStyle}>application/json</span>
                </div>
                {['GET', 'HEAD'].includes(op.method)
                  ? <p style={emptyText}>当前请求方法不发送请求体。</p>
                  : <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                    <RowLines lines={fieldLines(bodyRows)} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>示例</div>
                      <pre style={examplePreStyle}>{JSON.stringify(bodyExample ?? storedBodyExample ?? {}, null, 2)}</pre>
                    </div>
                  </div>}
              </div>
            </>
          ) : (
            <>
              <ParamRowsEditor title="Query 参数" rows={queryRows} onChange={setQueryRows} />
              <ParamRowsEditor title="Header 参数" rows={headerRows} onChange={setHeaderRows} />
              <FieldRowsEditor
                title="Body 参数"
                badge="application/json"
                disabled={['GET', 'HEAD'].includes(op.method)}
                disabledHint="当前请求方法不发送请求体。"
                rows={bodyRows}
                onChange={setBodyRows}
              />
            </>
          )}
        </div>
      </section>

      {/* 返回响应 */}
      <section className={drawer.panel}>
        <div className={drawer.panelHead}><div className={drawer.panelTitle}>返回响应</div></div>
        {isStream ? (
          <p style={emptyText}>流式接口响应为 {mediaType} 文本流，不提供字段表。</p>
        ) : mode === 'preview' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--color-success)' }}>{statusCode}</span>
                <span style={badgeStyle}>HTTP 状态码: {statusCode}</span>
                <span style={badgeStyle}>{mediaType}</span>
              </div>
              <RowLines lines={fieldLines(respRows)} />
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>示例</div>
              <pre style={examplePreStyle}>{JSON.stringify(respExample ?? storedRespExample ?? {}, null, 2)}</pre>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
              成功状态码
              <input className="form-input" style={{ width: 120 }} value={statusCode} onChange={(event) => setStatusCode(event.target.value.replace(/[^0-9Xx]/g, '').slice(0, 3))} placeholder="200" />
              <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--color-text-muted)' }}>401/429 说明由平台自动保留</span>
            </label>
            <FieldRowsEditor title="响应字段" rows={respRows} onChange={setRespRows} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>响应示例（按字段示例自动组装）</div>
              <pre style={examplePreStyle}>{JSON.stringify(respExample ?? {}, null, 2)}</pre>
            </div>
          </div>
        )}
      </section>
      {confirmDialog}
    </div>
  );
}
