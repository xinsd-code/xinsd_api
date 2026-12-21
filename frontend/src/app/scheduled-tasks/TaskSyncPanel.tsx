'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useConfirm } from '@/components/ConfirmDialog';
import FormSelect from '@/components/FormSelect';
import styles from './page.module.css';

type Policy = { paging: boolean; pageParam: string; sizeParam: string; pageSize: number; firstPage: number; maxPages: number; recordsPath: string; incremental: boolean; cursorParam: string; cursorField: string; cursorType: string; initialCursor: unknown; startParam: string; endParam: string };
type State = { policy: Policy; cursor: unknown; running: boolean };
type Batch = { id: string; mode: string; status: string; rowCount: number; databaseRows: number; redisKeys: number; error?: string; createdAt: string };
type Page = { page: number; status: string; rows?: number; params: Record<string, unknown>; error?: string };
type Report = { id: string; status: string; pages: Page[]; error?: string };
export type TaskSyncPanelHandle = { save: () => Promise<boolean> };
async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || '同步请求失败'); return data;
}
const labels: Record<string, string> = { running: '执行中', success: '成功', failed: '失败', interrupted: '已中断', manual: '手动', scheduled: '定时', backfill: '补跑' };

export default forwardRef<TaskSyncPanelHandle, { taskId: string; onDirtyChange: (dirty: boolean) => void; beforeSaved: () => Promise<void>; onRunsChanged: () => Promise<void> }>(function TaskSyncPanel({ taskId, onDirtyChange, beforeSaved, onRunsChanged }, ref) {
  const base = `/api/scheduled-tasks/${taskId}`;
  const [state, setState] = useState<State | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [runs, setRuns] = useState<Batch[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [reportId, setReportId] = useState('');
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const runsSignature = useRef('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [stepHours, setStepHours] = useState(24);
  const { confirm, confirmDialog } = useConfirm();
  const dirty = !!state && JSON.stringify(policy) !== JSON.stringify(state.policy);
  const running = state?.running || runs.some((r) => r.status === 'running');
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const load = useCallback(() => Promise.all([api<State>(`${base}/sync-policy`), api<Batch[]>(`${base}/sync-runs`)]).then(([s, r]) => { setState(s); setPolicy(s.policy); setRuns(r); setError(''); setPollError(''); }), [base]);
  useEffect(() => { load().catch((e: Error) => setError(e.message)); }, [load]);
  useEffect(() => {
    let cancelled = false; let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { const list = await api<Batch[]>(`${base}/sync-runs`); if (cancelled) return; setRuns(list);
        const latest = await api<State>(`${base}/sync-policy`); if (!cancelled) setState(latest);
        if (reportId) { const detail = await api<Report>(`${base}/sync-runs/${reportId}`); if (!cancelled) setReport(detail); }
        const signature = list.map((run) => `${run.id}:${run.status}`).join('|');
        if (!cancelled && signature !== runsSignature.current) { await onRunsChanged(); runsSignature.current = signature; }
        if (!cancelled) setPollError('');
      } catch (e) { if (!cancelled) setPollError((e as Error).message); }
      finally { if (!cancelled) timer = setTimeout(refresh, 2000); }
    };
    void refresh(); return () => { cancelled = true; clearTimeout(timer); };
  }, [base, reportId, onRunsChanged]);
  const save = async () => {
    if (!policy) return false; setBusy(true); setError('');
    try { const result = await api<State>(`${base}/sync-policy`, 'PUT', policy); await beforeSaved(); setState(result); setPolicy(result.policy); setMessage('同步策略已保存'); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  };
  useImperativeHandle(ref, () => ({ save }));
  const start = async (path: string, body?: unknown) => {
    if (dirty) { setError('请先保存同步策略'); return; }
    setBusy(true); setError('');
    try { const result = await api<{ id: string }>(base + path, 'POST', body); setReportId(result.id); setReport(null); setRuns(await api<Batch[]>(`${base}/sync-runs`)); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const reset = async () => {
    if (!await confirm({ message: '重置后，下次增量同步将从初始游标重新读取。请确认写入目标可按匹配列重复写入。', confirmText: '重置检查点', danger: true })) return;
    try { const result = await api<State>(`${base}/sync-policy/reset`, 'POST'); setState(result); setMessage('检查点已重置'); } catch (e) { setError((e as Error).message); }
  };
  const patch = (next: Partial<Policy>) => { setPolicy((p) => p && { ...p, ...next }); setMessage(''); };
  return <div className={styles.syncPanel}>
    {(error || pollError) && <p role="alert" className={styles.syncError}>{error || pollError}</p>}
    {message && <p role="status">{message}</p>}
    {!policy ? <p>正在读取同步策略…</p> : <>
      <div className={styles.syncToolbar}><strong>同步策略</strong><button className="btn btn-secondary btn-sm" disabled={busy || running} onClick={() => void save()}>保存策略</button><button className="btn btn-primary btn-sm" disabled={busy || running || dirty} onClick={() => void start('/sync-runs')}>执行同步</button></div>
      <fieldset disabled={busy || running} className={styles.syncFields}>
        <label>结果数组路径<input className="form-input" value={policy.recordsPath} onChange={(e) => patch({ recordsPath: e.target.value })} placeholder="例如 data.items；DB API 留空使用 rows" /></label>
        <label><input type="checkbox" checked={policy.paging} onChange={(e) => patch({ paging: e.target.checked })} />启用分页</label>
        {policy.paging && <div className={styles.syncGrid}>{(['pageParam', 'sizeParam', 'pageSize', 'firstPage', 'maxPages'] as const).map((key) => <label key={key}>{{ pageParam: '页码参数', sizeParam: '页大小参数', pageSize: '每页条数', firstPage: '起始页码', maxPages: '最多页数' }[key]}<input className="form-input" type={typeof policy[key] === 'number' ? 'number' : 'text'} value={policy[key]} onChange={(e) => patch({ [key]: typeof policy[key] === 'number' ? Number(e.target.value) : e.target.value })} /></label>)}</div>}
        <label><input type="checkbox" checked={policy.incremental} onChange={(e) => patch({ incremental: e.target.checked })} />启用增量游标</label>
        {policy.incremental && <div className={styles.syncGrid}>
          <label>游标入参<input className="form-input" value={policy.cursorParam} onChange={(e) => patch({ cursorParam: e.target.value })} /></label>
          <label>行内游标字段<input className="form-input" value={policy.cursorField} onChange={(e) => patch({ cursorField: e.target.value })} placeholder="updated_at" /></label>
          <label>游标类型<FormSelect value={policy.cursorType} onChange={(e) => patch({ cursorType: e.target.value })}><option value="number">数字</option><option value="string">文本</option><option value="time">ISO8601 时间</option></FormSelect></label>
          <label>初始游标<input className="form-input" value={String(policy.initialCursor ?? '')} onChange={(e) => patch({ initialCursor: e.target.value })} /></label>
        </div>}
        <small>所有分页使用同一读取起点，整批成功后才推进检查点。请让源接口按单调游标稳定排序。</small>
        <div className={styles.syncToolbar}><span>当前检查点：<code>{JSON.stringify(state?.cursor ?? null)}</code></span><button className="btn btn-ghost btn-sm" onClick={() => void reset()}>重置检查点</button></div>
        <div className={styles.syncGrid}><label>补跑开始参数<input className="form-input" value={policy.startParam} onChange={(e) => patch({ startParam: e.target.value })} /></label><label>补跑结束参数<input className="form-input" value={policy.endParam} onChange={(e) => patch({ endParam: e.target.value })} /></label></div>
      </fieldset>
      <details><summary>按时间段补跑</summary><div className={styles.syncGrid}>
        <label>开始时间<input className="form-input" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>结束时间<input className="form-input" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} /></label><label>窗口小时数<input className="form-input" type="number" min={1} max={744} value={stepHours} onChange={(e) => setStepHours(Number(e.target.value))} /></label>
        <button className="btn btn-secondary" disabled={busy || running || dirty || !from || !to} onClick={() => void start('/backfill', { from: new Date(from).toISOString(), to: new Date(to).toISOString(), stepHours })}>开始补跑</button>
      </div><p>按浏览器本地时间选择，最多 31 个窗口。补跑使用初始游标，不推进日常检查点。</p></details>
    </>}
    <div className={styles.syncToolbar}><strong>运行批次</strong><button className="btn btn-ghost btn-sm" disabled={dirty} onClick={() => void load().catch((e: Error) => setError(e.message))}>刷新</button></div>
    <div className={styles.syncTable}><table><thead><tr><th>时间</th><th>触发方式</th><th>状态</th><th>处理行数</th><th>操作</th></tr></thead><tbody>{runs.map((r) => <tr key={r.id}><td>{new Date(r.createdAt).toLocaleString()}</td><td>{labels[r.mode]}</td><td>{labels[r.status]}</td><td>{r.rowCount}</td><td><button className="btn btn-ghost btn-sm" onClick={() => setReportId(r.id)}>详情</button>{['failed', 'interrupted'].includes(r.status) && <button className="btn btn-ghost btn-sm" disabled={busy || running} onClick={() => void start(`/sync-runs/${r.id}/retry`)}>重跑</button>}</td></tr>)}</tbody></table></div>
    {!runs.length && <p>还没有同步批次。手动执行与定时调度都会在这里记录结果。</p>}
    {report && <section><strong>批次详情 · {labels[report.status]}</strong>{report.error && <p className={styles.syncError}>{report.error}</p>}{report.pages.map((page, i) => <details key={i} open={page.status === 'failed'}><summary>第 {page.page} 页 · {labels[page.status]} · {page.rows ?? 0} 行</summary><pre>{JSON.stringify(page.params, null, 2)}</pre>{page.error && <p className={styles.syncError}>{page.error}</p>}</details>)}</section>}
    {confirmDialog}
  </div>;
});
