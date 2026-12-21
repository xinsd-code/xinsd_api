'use client';

import { useCallback, useEffect, useState } from 'react';
import FormSelect from '@/components/FormSelect';
import { useConfirm } from '@/components/ConfirmDialog';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import styles from './page.module.css';

type Rule = { target: string; path: string; operator: string; expected: unknown };
type Config = { name: string; targetType: string; targetId: string; projectId: string; params: Record<string, unknown>; headers: Record<string, string>; body: string; assertions: Rule[] };
type Case = { id: string; name: string; config: Config; updatedAt: string };
type Target = { id: string; name: string; method?: string; path?: string };
type AssertionResult = Rule & { actual: unknown; passed: boolean };
type Result = { caseId: string; name: string; passed: boolean; status?: number; durationMs?: number; error?: string; response?: string; assertions?: AssertionResult[] };
type Run = { id: string; status: string; total: number; passed: number; failed: number; createdAt: string; finishedAt?: string; results?: Result[] };
const kinds: Record<string, string> = { mock: 'Mock 接口', 'api-client': 'API 接入', 'db-api': 'DB API', forward: 'API 编排', official: '正式接口' };
const endpoints: Record<string, string> = { mock: 'mocks', 'api-client': 'api-client', 'db-api': 'db-apis', forward: 'forwards', official: 'official-apis' };
const states: Record<string, string> = { running: '运行中', passed: '通过', failed: '失败', interrupted: '已中断' };
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`); return data;
}
const format = (value: unknown) => JSON.stringify(value, null, 2) ?? 'null';

function Editor({ item, targets, projects, onSaved, onClose }: { item: Case | null; targets: Record<string, Target[]>; projects: Target[]; onSaved: () => Promise<void>; onClose: () => void }) {
  const initial: Config = item?.config ?? { name: '', targetType: 'mock', targetId: '', projectId: '', params: {}, headers: {}, body: '', assertions: [{ target: 'status', path: '', operator: 'equals', expected: 200 }] };
  const [name, setName] = useState(initial.name);
  const [kind, setKind] = useState(initial.targetType);
  const [target, setTarget] = useState(initial.targetId);
  const [project, setProject] = useState(initial.projectId ?? '');
  const [params, setParams] = useState(format(initial.params ?? {}));
  const [headers, setHeaders] = useState(format(initial.headers ?? {}));
  const [body, setBody] = useState(initial.body ?? '');
  const [rules, setRules] = useState(initial.assertions.map((rule) => ({ ...rule, expected: format(rule.expected) })));
  const signature = JSON.stringify({ name, kind, target, project, params, headers, body, rules });
  const [baseline] = useState(signature);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const guard = useUnsavedChangesGuard({ isDirty: signature !== baseline, onSave: () => save() });
  const save = async () => {
    setError(''); setBusy(true);
    try {
      const object = (text: string, label: string) => { const v = JSON.parse(text); if (!v || Array.isArray(v) || typeof v !== 'object') throw new Error(`${label}须为 JSON 对象`); return v; };
      const payload = { name, targetType: kind, targetId: target, projectId: project, params: object(params, '参数'), headers: object(headers, '请求头'), body, assertions: rules.map((r) => ({ ...r, expected: r.operator === 'exists' ? null : JSON.parse(r.expected) })) };
      if (!name.trim() || !target) throw new Error('请填写名称并选择接口');
      if (Object.values(payload.headers).some((v) => typeof v !== 'string')) throw new Error('请求头的值须为字符串');
      await request(`/api/test-center/cases${item ? `/${item.id}` : ''}`, item ? 'PUT' : 'POST', payload);
      await guard.releaseHistory(); await onSaved(); return true;
    } catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  const updateRule = (index: number, patch: Partial<(typeof rules)[number]>) => setRules((old) => old.map((r, i) => i === index ? { ...r, ...patch } : r));
  return <section className={styles.editor} aria-label="测试用例编辑">
    <div className={styles.toolbar}><h2>{item ? '编辑用例' : '新建用例'}</h2><button className="btn btn-secondary" disabled={busy} onClick={() => guard.confirmAction(onClose)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存用例'}</button></div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <label>用例名称<input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：用户列表返回有效 ID" /></label>
    <div className={styles.fields}><label>接口类型<FormSelect value={kind} onChange={(e) => { setKind(e.target.value); setTarget(''); }}>{Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</FormSelect></label>
    <label>测试接口<FormSelect value={target} onChange={(e) => setTarget(e.target.value)}><option value="">选择已配置接口</option>{(targets[kind] ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} {t.method} {t.path}</option>)}</FormSelect></label></div>
    {kind === 'official' && <label>调用项目<FormSelect value={project} onChange={(e) => setProject(e.target.value)}><option value="">选择已绑定该接口的项目</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</FormSelect><small>正式接口使用项目密钥执行，会计入该项目的调用配额。</small></label>}
    <div className={styles.fields}><label>请求参数<textarea className="form-textarea" rows={4} value={params} onChange={(e) => setParams(e.target.value)} /><small>JSON 对象；同名参数用于替换路径中的 :id。</small></label><label>请求头<textarea className="form-textarea" rows={4} value={headers} onChange={(e) => setHeaders(e.target.value)} /></label></div>
    <label>请求体<textarea className="form-textarea" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="可选，GET / HEAD 不发送请求体" /></label>
    <div className={styles.toolbar}><h3>结果断言</h3><button className="btn btn-secondary btn-sm" onClick={() => setRules([...rules, { target: 'body', path: '', operator: 'equals', expected: 'null' }])}>添加断言</button></div>
    <small>JSON 字段路径使用 /data/0/id；预期值填写 JSON，例如 200、true 或 &quot;ok&quot;。所有断言通过才算成功。</small>
    {rules.map((rule, i) => <div className={styles.rule} key={i}>
      <label>检查项<FormSelect value={rule.target} onChange={(e) => updateRule(i, { target: e.target.value })}><option value="status">HTTP 状态码</option><option value="duration">耗时（毫秒）</option><option value="body">响应 JSON 字段</option></FormSelect></label>
      {rule.target === 'body' && <label>字段路径<input className="form-input" value={rule.path} onChange={(e) => updateRule(i, { path: e.target.value })} placeholder="/data/0/id，空为完整响应" /></label>}
      <label>比较方式<FormSelect value={rule.operator} onChange={(e) => updateRule(i, { operator: e.target.value })}>{Object.entries({ equals: '等于', notEquals: '不等于', contains: '包含文字', exists: '字段存在', lt: '小于', lte: '小于等于', gte: '大于等于' }).map(([v, text]) => <option key={v} value={v}>{text}</option>)}</FormSelect></label>
      {rule.operator !== 'exists' && <label>预期值<input className="form-input" value={rule.expected} onChange={(e) => updateRule(i, { expected: e.target.value })} /></label>}
      <button className="btn btn-ghost btn-sm" aria-label={`删除断言 ${i + 1}`} disabled={rules.length === 1} onClick={() => setRules(rules.filter((_, j) => j !== i))}>移除</button>
    </div>)}
    <UnsavedChangesDialog open={guard.dialogOpen} saving={guard.saving} onCancel={guard.closeDialog} onDiscard={guard.handleDiscard} onSaveAndContinue={guard.handleSaveAndContinue} />
  </section>;
}

export default function TestCenterPage() {
  const [cases, setCases] = useState<Case[]>([]);
  const [targets, setTargets] = useState<Record<string, Target[]>>({});
  const [projects, setProjects] = useState<Target[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Case | null | undefined>();
  const [tab, setTab] = useState<'cases' | 'runs'>('cases');
  const [reportId, setReportId] = useState('');
  const [report, setReport] = useState<Run | null>(null);
  const [pollRevision, setPollRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const { confirm, confirmDialog } = useConfirm();
  const loadCases = useCallback(() => request<Case[]>('/api/test-center/cases').then(setCases), []);
  const loadRuns = useCallback(() => request<Run[]>('/api/test-center/runs').then(setRuns), []);
  const load = useCallback(() => Promise.all([loadCases(), loadRuns(), request<Target[]>('/api/project-apps').then(setProjects), ...Object.entries(endpoints).map(([kind, endpoint]) => request<Target[]>(`/api/${endpoint}`).then((data) => setTargets((old) => ({ ...old, [kind]: data }))))]), [loadCases, loadRuns]);
  useEffect(() => { load().catch((e: Error) => setError(e.message)).finally(() => setLoading(false)); }, [load]);
  useEffect(() => {
    if (!reportId) return;
    let cancelled = false; let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try { const data = await request<Run>(`/api/test-center/runs/${reportId}`); if (cancelled) return; setReport(data); if (data.status === 'running') timer = setTimeout(poll, 1000); else await loadRuns(); }
      catch (e) { if (!cancelled) setError((e as Error).message); }
    };
    void poll(); return () => { cancelled = true; clearTimeout(timer); };
  }, [reportId, loadRuns, pollRevision]);
  const run = async () => {
    setBusy(true); setError('');
    try { const data = await request<Run>('/api/test-center/runs', 'POST', { caseIds: selected }); setReport(null); setReportId(data.id); setTab('runs'); await loadRuns(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (item: Case) => {
    if (!await confirm({ message: `删除用例「${item.name}」？历史报告会保留。`, danger: true, confirmText: '删除' })) return;
    try { await request(`/api/test-center/cases/${item.id}`, 'DELETE'); setSelected((old) => old.filter((id) => id !== item.id)); await loadCases(); }
    catch (e) { setError((e as Error).message); }
  };
  const visible = cases.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()));
  const download = () => { if (!report) return; const url = URL.createObjectURL(new Blob([format(report)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = `test-report-${report.id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return <div className={styles.page}>
    <header className={styles.toolbar}><div><h1>自动化测试</h1><p>把接口预期保存为用例，追踪每次执行的结果。</p></div></header>
    {error && <div role="alert" className={styles.error}>{error} <button className="btn btn-ghost btn-sm" onClick={() => { setError(''); setPollRevision((value) => value + 1); void load().catch((e: Error) => setError(e.message)); }}>重试加载</button></div>}
    {editing !== undefined ? <Editor key={editing?.id ?? 'new'} item={editing} targets={targets} projects={projects} onClose={() => setEditing(undefined)} onSaved={async () => { await loadCases(); setEditing(undefined); }} /> : <>
      <div className={styles.tabs}><button aria-pressed={tab === 'cases'} onClick={() => setTab('cases')}>测试用例 <small>{cases.length}</small></button><button aria-pressed={tab === 'runs'} onClick={() => { setTab('runs'); void loadRuns().catch((e: Error) => setError(e.message)); }}>运行报告</button></div>
      {tab === 'cases' ? <>
        <div className={styles.toolbar}><input className="form-input" aria-label="搜索测试用例" placeholder="搜索用例名称" value={query} onChange={(e) => setQuery(e.target.value)} /><button className="btn btn-secondary" onClick={() => setEditing(null)}>新建用例</button><button className="btn btn-primary" disabled={busy || !selected.length || selected.length > 20} onClick={() => void run()}>{busy ? '启动中…' : `运行所选${selected.length ? `（${selected.length}）` : ''}`}</button></div>
        <div className={styles.tableWrap}><table><thead><tr><th><input type="checkbox" aria-label="全选可见用例" checked={visible.length > 0 && visible.every((c) => selected.includes(c.id))} onChange={(e) => setSelected(e.target.checked ? [...new Set([...selected, ...visible.map((c) => c.id)])] : selected.filter((id) => !visible.some((c) => c.id === id)))} /></th><th>用例</th><th>接口类型</th><th>断言</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td><input type="checkbox" aria-label={`选择 ${item.name}`} checked={selected.includes(item.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} /></td><td><strong>{item.name}</strong></td><td>{kinds[item.config.targetType]}</td><td>{item.config.assertions.length} 条</td><td>{new Date(item.updatedAt).toLocaleString()}</td><td><button className="btn btn-ghost btn-sm" onClick={() => setEditing(item)}>编辑</button><button className="btn btn-ghost btn-sm" onClick={() => void remove(item)}>删除</button></td></tr>)}</tbody></table></div>
        {!visible.length && <div className={styles.empty}>{loading ? '正在加载…' : cases.length ? '没有匹配的用例' : '还没有测试用例。选择已有接口，添加预期状态码或响应字段断言即可开始。'}</div>}
        <small>每批最多 20 个用例，依次执行。请求会实际访问接口，请使用适合测试的参数。</small>
      </> : <div className={styles.reports}>
        <aside aria-label="历史运行">{runs.length ? runs.map((r) => <button key={r.id} aria-current={r.id === reportId ? 'true' : undefined} onClick={() => { setReport(null); setReportId(r.id); }}><strong>{states[r.status]}</strong><span>{new Date(r.createdAt).toLocaleString()}</span><small>{r.passed} 通过 / {r.failed} 失败 / 共 {r.total}</small></button>) : <p>还没有运行报告</p>}</aside>
        <section aria-label="测试报告">{report ? <><div className={styles.toolbar}><h2>{states[report.status]} · {report.passed}/{report.total} 通过</h2><button className="btn btn-secondary btn-sm" onClick={download}>导出报告</button></div>{report.status === 'running' && <p role="status">正在执行，结果自动更新…</p>}{report.status === 'interrupted' && <p className={styles.error}>该批次未完整执行，请重新运行。</p>}{report.results?.map((result) => <details key={result.caseId} className={styles.result} open={!result.passed}><summary><span className={result.passed ? styles.pass : styles.error}>{result.passed ? '通过' : '失败'}</span> {result.name} <small>{result.status ? `HTTP ${result.status} · ${result.durationMs}ms` : '执行异常'}</small></summary>{result.error && <p className={styles.error}>{result.error}</p>}{result.assertions?.map((a, i) => <div className={styles.assertion} key={i}><strong>{a.passed ? '✓' : '✕'} {a.target} {a.path} · {a.operator}</strong><div>预期 <code>{format(a.expected)}</code></div><div>实际 <code>{format(a.actual)}</code></div></div>)}<details><summary>响应预览</summary><pre>{result.response}</pre></details></details>)}</> : <p className={styles.empty}>选择一批运行查看断言详情</p>}</section>
      </div>}
    </>}{confirmDialog}
  </div>;
}
