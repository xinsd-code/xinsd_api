'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './page.module.css';
import { Icons } from '@/components/Icons';

type Limits = { officialApiId: string; stream: boolean; qps: number | null; qpm: number | null; dailyLimit: number | null; concurrentLimit: number | null };
type Usage = { officialApiId: string; accepted: number; rejected: number; active: number };

export default function QuotaEditor({ projectId, api }: { projectId: string; api: Limits }) {
  const [rate, setRate] = useState(String((api.stream ? api.qpm : api.qps) ?? ''));
  const [daily, setDaily] = useState(String(api.dailyLimit ?? ''));
  const [concurrent, setConcurrent] = useState(String(api.concurrentLimit ?? ''));
  const [usage, setUsage] = useState<Usage | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    const res = await fetch(`/api/project-apps/${projectId}/usage`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '读取用量失败');
    setUsage(data.items.find((item: Usage) => item.officialApiId === api.officialApiId) ?? null);
  }, [projectId, api.officialApiId]);
  useEffect(() => { refresh().catch((e: Error) => setError(e.message)); }, [refresh]);
  const save = async () => {
    setError(''); setMessage('');
    const values = [rate, daily, ...(api.stream ? [concurrent] : [])];
    if (values.some((value) => value.trim() !== '' && (!/^\d+$/.test(value.trim()) || Number(value) > 2147483647))) {
      setError('限额须为非负整数，留空表示不限制'); return;
    }
    setBusy(true);
    try {
      const number = (value: string) => value.trim() === '' ? null : Number(value);
      const res = await fetch(`/api/project-apps/${projectId}/apis/${api.officialApiId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qps: api.stream ? null : number(rate), qpm: api.stream ? number(rate) : null, dailyLimit: number(daily), concurrentLimit: api.stream ? number(concurrent) : null }),
      });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || '保存失败');
      setMessage('配额已生效'); await refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <div className={styles.quotaEditor}>
    <div className={styles.quotaFields}>
      <label>{api.stream ? 'QPM' : 'QPS'}<input className="form-input" aria-label={api.stream ? 'QPM 限额' : 'QPS 限额'} inputMode="numeric" placeholder="不限" value={rate} onChange={(e) => { setRate(e.target.value); setMessage(''); }} /></label>
      <label>每日<input className="form-input" aria-label="每日额度" inputMode="numeric" placeholder="不限" value={daily} onChange={(e) => { setDaily(e.target.value); setMessage(''); }} /></label>
      {api.stream && <label>并发<input className="form-input" aria-label="流式并发上限" inputMode="numeric" placeholder="不限" value={concurrent} onChange={(e) => { setConcurrent(e.target.value); setMessage(''); }} /></label>}
      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存'}</button>
    </div>
    <div className={styles.quotaMeta}>
      {usage && <small>今日放行 {usage.accepted} · 拦截 {usage.rejected}{api.stream && ` · 连接 ${usage.active}`}</small>}
      <button type="button" className={styles.refreshUsage} aria-label="刷新用量" title="刷新用量" onClick={() => { setError(''); void refresh().catch((e: Error) => setError(e.message)); }}><Icons.Refresh size={12} /></button>
      {message && <span role="status" className={styles.saved}>{message}</span>}
    </div>
    {error && <small role="alert" style={{ color: 'var(--color-danger)' }}>{error}</small>}
  </div>;
}
