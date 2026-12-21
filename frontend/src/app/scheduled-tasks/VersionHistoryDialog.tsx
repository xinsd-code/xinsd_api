'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import type { ScheduledTaskVersion } from '@/lib/types';
import styles from './version-history-dialog.module.css';

interface VersionHistoryDialogProps {
  open: boolean;
  taskId: string | null;
  onClose: () => void;
  onRestored: (message: string) => void;
}

export default function VersionHistoryDialog({ open, taskId, onClose, onRestored }: VersionHistoryDialogProps) {
  const [versions, setVersions] = useState<ScheduledTaskVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configCache, setConfigCache] = useState<Record<number, Record<string, unknown>>>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !taskId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExpandedId(null);
    setConfirmId(null);
    setConfigCache({});
    void (async () => {
      try {
        const res = await fetch(`/api/scheduled-tasks/${taskId}/versions`);
        const data = await readJson<ScheduledTaskVersion[]>(res, '获取版本历史失败');
        if (!cancelled) setVersions(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '获取版本历史失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, taskId]);

  const toggleConfig = useCallback(async (item: ScheduledTaskVersion) => {
    if (expandedId === item.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.id);
    if (configCache[item.id]) return;
    try {
      const res = await fetch(`/api/scheduled-tasks/${taskId}/versions/${item.id}`);
      const data = await readJson<ScheduledTaskVersion>(res, '获取版本配置失败');
      setConfigCache((prev) => ({ ...prev, [item.id]: data.config || {} }));
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取版本配置失败');
    }
  }, [configCache, expandedId, taskId]);

  const restore = useCallback(async (item: ScheduledTaskVersion) => {
    if (!taskId) return;
    setRestoringId(item.id);
    try {
      const res = await fetch(`/api/scheduled-tasks/${taskId}/versions/${item.id}/restore`, { method: 'POST' });
      await readJson(res, '回退版本失败');
      onRestored(`已回退到 v${item.version}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '回退版本失败');
      setRestoringId(null);
    }
  }, [onRestored, taskId]);

  if (!open) return null;

  return (
    <div className={styles.overlay} onClick={restoringId === null ? onClose : undefined}>
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <strong>版本历史</strong>
            <span>每次保存会与当前版本比对，内容一致不会产生新版本</span>
          </div>
          <button className={styles.closeBtn} type="button" aria-label="关闭" onClick={onClose}>
            <Icons.X size={15} />
          </button>
        </div>
        <div className={styles.body}>
          {loading && <p className={styles.hint}>正在加载版本历史…</p>}
          {error && <p className={styles.error}>{error}</p>}
          {!loading && !error && versions.length === 0 && (
            <p className={styles.hint}>还没有版本记录。修改配置并保存后会在这里留档。</p>
          )}
          {versions.map((item) => (
            <div key={item.id} className={styles.item} data-current={item.current || undefined}>
              <div className={styles.itemHead}>
                <span className={styles.versionNo}>v{item.version}</span>
                <span className={styles.comment}>{item.comment || '保存修改'}</span>
                <span className={styles.time}>{formatTime(item.createdAt)}</span>
                {item.current && <span className={styles.currentBadge}>当前</span>}
              </div>
              <div className={styles.itemActions}>
                <button className={styles.linkBtn} type="button" onClick={() => void toggleConfig(item)}>
                  {expandedId === item.id ? '收起配置' : '查看配置'}
                </button>
                {!item.current && (confirmId === item.id ? (
                  <span className={styles.confirmGroup}>
                    <button className={styles.confirmBtn} type="button" disabled={restoringId !== null} onClick={() => void restore(item)}>
                      {restoringId === item.id ? '回退中…' : '确认回退'}
                    </button>
                    <button className={styles.linkBtn} type="button" onClick={() => setConfirmId(null)}>
                      取消
                    </button>
                  </span>
                ) : (
                  <button className={styles.linkBtn} type="button" onClick={() => setConfirmId(item.id)}>
                    回退到此版本
                  </button>
                ))}
              </div>
              {expandedId === item.id && (
                <pre className={styles.configJson}>{configCache[item.id] ? JSON.stringify(configCache[item.id], null, 2) : '正在加载配置…'}</pre>
              )}
            </div>
          ))}
        </div>
        <div className={styles.footer}>
          <span>回退会以该版本配置覆盖当前任务并同步调度中心，回退记录本身会成为最新版本。</span>
        </div>
      </div>
    </div>
  );
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function readJson<T>(res: Response, fallbackMessage: string): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : fallbackMessage;
    throw new Error(message);
  }
  return body as T;
}
