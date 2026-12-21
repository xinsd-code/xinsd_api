'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import FormSelect from '@/components/FormSelect';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { useConfirm } from '@/components/ConfirmDialog';
import styles from '../test-center/page.module.css';

type Parameter = { key: string; type: string; defaultValue?: unknown; description?: string };
type Example = { name: string; params: Record<string, unknown>; assertions: unknown[] };
type Metric = { valueColumn: string; unit: string; definition: string; dimensions: string[]; timeField: string };
type Definition = { kind: string; name: string; description: string; question: string; databaseInstanceId: string; sqlTemplate: string; customParams: Parameter[]; metric: Metric | null; examples: Example[] };
type SampleResult = { name: string; passed: boolean; error?: string; assertions?: { target: string; path: string; expected: unknown; actual: unknown; passed: boolean }[]; preview?: string };
type Asset = { id: string; config: Definition; verified: boolean; verifiedAt?: string; publishedApiId?: string; verification?: { passed: boolean; results: SampleResult[] } };
type Database = { id: string; name: string; type: string };
async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || '查询资产请求失败'); return data;
}
const sample = () => ({ name: '默认样例', params: '{}', assertions: JSON.stringify([{ target: 'body', path: '/rows', operator: 'exists', expected: null }], null, 2) });
const emptyMetric: Metric = { valueColumn: '', unit: '', definition: '', dimensions: [], timeField: '' };
function editorUrl(id: string | null, replace = false) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('edit', id); else url.searchParams.delete('edit');
  window.history[replace ? 'replaceState' : 'pushState'](window.history.state, '', url);
}

function AssetEditor({ item, databases, onBack, onSaved, onPersisted }: { item: Asset | null; databases: Database[]; onBack: () => void; onSaved: () => Promise<void>; onPersisted: (id: string) => void }) {
  const initial: Definition = item?.config ?? { kind: 'query', name: '', description: '', question: '', databaseInstanceId: '', sqlTemplate: '', customParams: [], metric: null, examples: [] };
  const [asset, setAsset] = useState(item);
  const [form, setForm] = useState({ ...initial, metric: initial.metric ?? emptyMetric });
  const [parameters, setParameters] = useState(initial.customParams.map((p) => ({ ...p, defaultText: p.defaultValue == null ? '' : String(p.defaultValue) })));
  const [samples, setSamples] = useState(initial.examples.length ? initial.examples.map((s) => ({ name: s.name, params: JSON.stringify(s.params, null, 2), assertions: JSON.stringify(s.assertions, null, 2) })) : [sample()]);
  const signature = JSON.stringify({ form, parameters, samples });
  const [baseline, setBaseline] = useState(signature);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState(item ? `/${initial.kind === 'metric' ? 'metrics' : 'queries'}/${item.id}` : '');
  const [method, setMethod] = useState('GET');
  const [group, setGroup] = useState('查询服务');
  const [newCopy, setNewCopy] = useState(false);
  const [trialParams, setTrialParams] = useState(JSON.stringify(initial.examples[0]?.params ?? {}, null, 2));
  const [output, setOutput] = useState<unknown>(null);
  const dirty = signature !== baseline;
  const guard = useUnsavedChangesGuard({ isDirty: dirty, onSave: () => save() });
  useEffect(() => {
    if (!item?.publishedApiId) return;
    let cancelled = false;
    api<{ path: string; method: string; apiGroup: string }>(`/api/db-apis/${item.publishedApiId}`).then((d) => { if (!cancelled) { setPath(d.path); setMethod(d.method); setGroup(d.apiGroup); } }).catch((e: Error) => { if (!cancelled) setError(`${e.message}，可勾选“发布为新接口”重新发布。`); });
    return () => { cancelled = true; };
  }, [item?.publishedApiId]);
  const patch = (next: Partial<typeof form>) => setForm((old) => ({ ...old, ...next }));
  const parse = (text: string, label: string, array = false) => { let value; try { value = JSON.parse(text); } catch { throw new Error(`${label}不是有效的 JSON`); } if (!value || (array ? !Array.isArray(value) : typeof value !== 'object' || Array.isArray(value))) throw new Error(`${label}须为 JSON ${array ? '数组' : '对象'}`); return value; };
  const payload = (): Definition => ({ ...form, metric: form.kind === 'metric' ? form.metric : null,
    customParams: parameters.map(({ defaultText, ...p }) => {
      let value: unknown = defaultText === '' ? null : defaultText;
      if (defaultText && ['number', 'integer'].includes(p.type)) { value = Number(defaultText); if (!Number.isFinite(value) || (p.type === 'integer' && !Number.isInteger(value))) throw new Error(`参数 ${p.key} 的默认值须为${p.type === 'integer' ? '整数' : '数字'}`); }
      if (defaultText && p.type === 'boolean') { if (!['true', 'false'].includes(defaultText)) throw new Error('布尔默认值须为 true 或 false'); value = defaultText === 'true'; }
      return { ...p, defaultValue: value };
    }), examples: samples.map((s) => ({ name: s.name, params: parse(s.params, '样例参数'), assertions: parse(s.assertions, '断言', true) })) });
  const save = async () => {
    if (asset && !dirty) { setMessage('内容未修改，已保留当前验证结果'); return true; }
    setBusy(true); setError(''); setMessage('');
    try { const saved = await api<Asset>(`/api/query-library${asset ? `/${asset.id}` : ''}`, asset ? 'PUT' : 'POST', payload()); await guard.releaseHistory(); onPersisted(saved.id); setAsset(saved); setBaseline(signature); if (!path) setPath(`/${form.kind === 'metric' ? 'metrics' : 'queries'}/${saved.id}`); setMessage('已保存，请运行样例验证后发布'); await onSaved(); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const verify = async () => {
    let current = asset;
    if (dirty || !current) {
      setBusy(true); setError('');
      try { current = await api<Asset>(`/api/query-library${asset ? `/${asset.id}` : ''}`, asset ? 'PUT' : 'POST', payload()); await guard.releaseHistory(); onPersisted(current.id); setAsset(current); setBaseline(signature); if (!path) setPath(`/${form.kind === 'metric' ? 'metrics' : 'queries'}/${current.id}`); }
      catch (e) { setError((e as Error).message); setBusy(false); return; }
    }
    setBusy(true); setError(''); setMessage('');
    try { const verified = await api<Asset>(`/api/query-library/${current.id}/verify`, 'POST'); setAsset(verified); setMessage(verified.verified ? '所有样例通过，可以发布为 DB API' : '验证未通过，请检查下方结果'); await onSaved(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const publish = async () => {
    if (!asset) return; setBusy(true); setError('');
    try { const result = await api<{ apiId: string; version: number; versionSaved: boolean }>(`/api/query-library/${asset.id}/publish`, 'POST', { path, method, apiGroup: group, newCopy }); setAsset(await api<Asset>(`/api/query-library/${asset.id}`)); setNewCopy(false); setMessage(result.versionSaved ? `已发布 DB API v${result.version}` : '当前内容已发布，无需重复发布'); await onSaved(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const trial = async () => { if (!asset) return; setBusy(true); setError(''); try { setOutput(await api(`/api/query-library/${asset.id}/execute`, 'POST', parse(trialParams, '运行参数'))); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <section className={styles.editor} style={{ minWidth: 0, gridTemplateColumns: 'minmax(0, 1fr)', overflowWrap: 'anywhere' }}>
    <div className={styles.toolbar}><h2>{asset ? form.name : '新建查询资产'}</h2><button className="btn btn-secondary" disabled={busy} onClick={() => guard.confirmAction(onBack)}>返回列表</button><button className="btn btn-secondary" disabled={busy} onClick={() => void save()}>保存</button><button className="btn btn-primary" disabled={busy} onClick={() => void verify()}>{busy ? '处理中…' : dirty || !asset ? '保存并验证' : '验证样例'}</button></div>
    {error && <p role="alert" className={styles.error}>{error}</p>}{message && <p role="status">{message}</p>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0, display: 'grid', gap: 16 }}>
      <div className={styles.fields}><label>名称<input className="form-input" value={form.name} onChange={(e) => patch({ name: e.target.value })} /></label><label>资产类型<FormSelect value={form.kind} onChange={(e) => patch({ kind: e.target.value })}><option value="query">查询模板</option><option value="metric">指标服务</option></FormSelect></label></div>
      <label>数据源<FormSelect value={form.databaseInstanceId} onChange={(e) => patch({ databaseInstanceId: e.target.value })}><option value="">选择 SQL 数据源</option>{databases.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.type}</option>)}</FormSelect></label>
      <label>关联业务问句<input className="form-input" value={form.question ?? ''} onChange={(e) => patch({ question: e.target.value })} placeholder="例如：各渠道每天的订单金额是多少？" /></label>
      <label>说明<input className="form-input" value={form.description ?? ''} onChange={(e) => patch({ description: e.target.value })} /></label>
      <label>只读 SQL<textarea className="form-textarea" rows={7} spellCheck={false} value={form.sqlTemplate} onChange={(e) => patch({ sqlTemplate: e.target.value })} placeholder="SELECT ... WHERE channel = {{channel}}" /></label>
      <div className={styles.toolbar}><h3>查询参数</h3><button className="btn btn-secondary btn-sm" onClick={() => setParameters([...parameters, { key: '', type: 'string', description: '', defaultText: '' }])}>添加参数</button></div>
      {parameters.map((p, i) => <div className={styles.rule} key={i}><label>变量名<input className="form-input" value={p.key} onChange={(e) => setParameters(parameters.map((v, j) => j === i ? { ...v, key: e.target.value } : v))} /></label><label>类型<FormSelect value={p.type} onChange={(e) => setParameters(parameters.map((v, j) => j === i ? { ...v, type: e.target.value } : v))}>{['string', 'integer', 'number', 'boolean'].map((t) => <option key={t} value={t}>{t}</option>)}</FormSelect></label><label>默认值<input className="form-input" value={p.defaultText} onChange={(e) => setParameters(parameters.map((v, j) => j === i ? { ...v, defaultText: e.target.value } : v))} /></label><button className="btn btn-ghost btn-sm" onClick={() => setParameters(parameters.filter((_, j) => j !== i))}>移除</button></div>)}
      {form.kind === 'metric' && <><h3>业务口径</h3><div className={styles.fields}><label>指标值列<input className="form-input" value={form.metric.valueColumn} onChange={(e) => patch({ metric: { ...form.metric, valueColumn: e.target.value } })} placeholder="total_amount" /></label><label>单位<input className="form-input" value={form.metric.unit} onChange={(e) => patch({ metric: { ...form.metric, unit: e.target.value } })} placeholder="元 / 个 / % / 无量纲" /></label></div><label>维度列<input className="form-input" value={form.metric.dimensions.join(',')} onChange={(e) => patch({ metric: { ...form.metric, dimensions: e.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean) } })} placeholder="以逗号分隔，例如 channel,day" /></label><label>时间口径<input className="form-input" value={form.metric.timeField} onChange={(e) => patch({ metric: { ...form.metric, timeField: e.target.value } })} placeholder="例如：按订单支付时间统计，上海时区自然日" /></label><label>计算与过滤口径<textarea className="form-textarea" rows={3} value={form.metric.definition} onChange={(e) => patch({ metric: { ...form.metric, definition: e.target.value } })} placeholder="明确聚合方式、统计范围、去重和排除条件" /></label></>}
      <div className={styles.toolbar}><h3>验证样例</h3><button className="btn btn-secondary btn-sm" onClick={() => setSamples([...samples, sample()])}>添加样例</button></div>
      <small>断言格式与自动化测试相同，响应路径例如 /rows/0/total。发布前所有样例必须通过。</small>
      {samples.map((s, i) => <div key={i} style={{ display: 'grid', gap: 12, borderBottom: '1px solid var(--color-border)', paddingBottom: 16 }}><div className={styles.toolbar}><input className="form-input" aria-label={`样例 ${i + 1} 名称`} value={s.name} onChange={(e) => setSamples(samples.map((v, j) => j === i ? { ...v, name: e.target.value } : v))} /><button className="btn btn-ghost btn-sm" onClick={() => setSamples(samples.filter((_, j) => j !== i))}>移除样例</button></div><div className={styles.fields}><label>样例参数（JSON 对象）<textarea className="form-textarea" rows={4} value={s.params} onChange={(e) => setSamples(samples.map((v, j) => j === i ? { ...v, params: e.target.value } : v))} /></label><label>结果断言（JSON 数组）<textarea className="form-textarea" rows={4} value={s.assertions} onChange={(e) => setSamples(samples.map((v, j) => j === i ? { ...v, assertions: e.target.value } : v))} /></label></div></div>)}
    </fieldset>
    {asset?.verification && <section><h3>验证结果 · {asset.verification.passed ? '通过' : '未通过'}</h3>{asset.verification.results.map((r, i) => <details key={i} open={!r.passed}><summary>{r.passed ? '通过' : '失败'} · {r.name}</summary>{r.error && <p className={styles.error}>{r.error}</p>}{r.assertions?.map((a, j) => <div className={styles.assertion} key={j}>{a.passed ? '✓' : '✕'} {a.path}<div>预期 {JSON.stringify(a.expected)}</div><div>实际 {JSON.stringify(a.actual)}</div></div>)}<pre style={{ maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap' }}>{r.preview}</pre></details>)}</section>}
    <details><summary>使用已保存模板试运行</summary><label>运行参数<textarea className="form-textarea" rows={3} value={trialParams} onChange={(e) => setTrialParams(e.target.value)} /></label><button className="btn btn-secondary btn-sm" disabled={busy || dirty || !asset} onClick={() => void trial()}>执行查询</button>{output !== null && <pre style={{ maxHeight: 260, overflow: 'auto' }}>{JSON.stringify(output, null, 2)}</pre>}</details>
    <h3>发布为 DB API</h3><div className={styles.fields}><label>接口路径<input className="form-input" value={path} onChange={(e) => setPath(e.target.value)} placeholder="/metrics/order-amount" /></label><label>方法<FormSelect value={method} onChange={(e) => setMethod(e.target.value)}><option value="GET">GET</option><option value="POST">POST</option></FormSelect></label><label>分组<input className="form-input" value={group} onChange={(e) => setGroup(e.target.value)} /></label></div>
    {asset?.publishedApiId && <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={newCopy} onChange={(e) => setNewCopy(e.target.checked)} />发布为新接口（保留原接口）</label>}
    <small>发布会创建或更新关联 DB API，并发布配置版本。更新内容以当前已验证模板为准。</small>
    <div className={styles.toolbar}><button className="btn btn-primary" disabled={busy || dirty || !asset?.verified} onClick={() => void publish()}>{asset?.publishedApiId && !newCopy ? '更新 DB API' : '发布为 DB API'}</button>{asset?.publishedApiId && <Link className="btn btn-secondary" href={`/db-api?edit=${asset.publishedApiId}`}>查看关联接口</Link>}</div>
    <UnsavedChangesDialog open={guard.dialogOpen} saving={guard.saving} onCancel={guard.closeDialog} onDiscard={guard.handleDiscard} onSaveAndContinue={guard.handleSaveAndContinue} />
  </section>;
}

export default function QueryLibraryPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [databases, setDatabases] = useState<Database[]>([]);
  const [editing, setEditing] = useState<Asset | null | undefined>();
  const [kind, setKind] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { confirm, confirmDialog } = useConfirm();
  const locationRef = useRef<string | null | undefined>(undefined);
  const navigate = (id: string | null, replace = false) => { setError(''); locationRef.current = id; editorUrl(id, replace); };
  const load = useCallback(() => api<Asset[]>('/api/query-library').then(setAssets), []);
  useEffect(() => {
    let disposed = false; let revision = 0;
    const restore = async (event?: PopStateEvent) => {
      const id = new URLSearchParams(window.location.search).get('edit');
      // 守卫撤回同 URL 的历史副本时，保留正在保存的编辑器。
      if (event && id === locationRef.current) return;
      setError('');
      locationRef.current = id;
      const current = ++revision;
      if (!id || id === 'new') { setEditing(id ? null : undefined); return; }
      try { const asset = await api<Asset>(`/api/query-library/${id}`); if (!disposed && current === revision) setEditing(asset); }
      catch (e) { if (!disposed && current === revision) setError((e as Error).message); }
    };
    Promise.all([api<Asset[]>('/api/query-library'), api<Database[]>('/api/database-instances')]).then(([list, sources]) => {
      if (disposed) return;
      setAssets(list); setDatabases(sources.filter((s) => ['mysql', 'pgsql'].includes(s.type)));
      return restore();
    }).catch((e: Error) => setError(e.message)).finally(() => setLoading(false));
    window.addEventListener('popstate', restore);
    return () => { disposed = true; window.removeEventListener('popstate', restore); };
  }, []);
  const open = async (id: string) => { try { setEditing(await api<Asset>(`/api/query-library/${id}`)); navigate(id); } catch (e) { setError((e as Error).message); } };
  const remove = async (item: Asset) => {
    if (!await confirm({ message: `删除「${item.config.name}」？已发布的 DB API 会保留。`, danger: true, confirmText: '删除资产' })) return;
    try { await api(`/api/query-library/${item.id}`, 'DELETE'); await load(); } catch (e) { setError((e as Error).message); }
  };
  const visible = assets.filter((a) => (kind === 'all' || a.config.kind === kind) && `${a.config.name} ${a.config.question ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  return <div className={styles.page}>
    <header><h1>查询模板与指标</h1><p>保存业务查询与统计口径，验证样例后发布为可复用接口。</p></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {editing !== undefined ? <AssetEditor key={editing?.id ?? 'new'} item={editing} databases={databases} onSaved={load} onPersisted={(id) => navigate(id, true)} onBack={() => { setEditing(undefined); navigate(null); }} /> : <>
      <div className={styles.toolbar}><input className="form-input" aria-label="搜索查询资产" placeholder="搜索名称或业务问句" value={search} onChange={(e) => setSearch(e.target.value)} /><button className="btn btn-primary" onClick={() => { setEditing(null); navigate('new'); }}>新建资产</button></div>
      <div className={styles.tabs}>{Object.entries({ all: '全部', query: '查询模板', metric: '指标服务' }).map(([value, text]) => <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{text}</button>)}</div>
      <div className={styles.tableWrap}><table><thead><tr><th>名称与业务问句</th><th>类型</th><th>验证状态</th><th>发布状态</th><th>操作</th></tr></thead><tbody>{visible.map((a) => <tr key={a.id}><td><strong>{a.config.name}</strong><div>{a.config.question}</div></td><td>{a.config.kind === 'metric' ? '指标服务' : '查询模板'}</td><td>{a.verified ? '已验证' : '待验证'}</td><td>{a.publishedApiId ? '已关联 DB API' : '未发布'}</td><td><button className="btn btn-ghost btn-sm" onClick={() => void open(a.id)}>打开</button><button className="btn btn-ghost btn-sm" onClick={() => void remove(a)}>删除</button></td></tr>)}</tbody></table></div>
      {!visible.length && <p className={styles.empty}>{loading ? '正在加载…' : '还没有查询资产。新建一份 SQL 模板，或从自然语言取数保存当前查询。'}</p>}
    </>}{confirmDialog}
  </div>;
}
