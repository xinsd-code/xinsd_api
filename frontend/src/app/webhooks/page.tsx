'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import styles from './page.module.css';

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  secret: string;
  secretSet: boolean;
  events: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

const EVENT_OPTIONS = [
  { value: 'task.completed', label: '定时任务完成' },
  { value: 'official.call.failed', label: '正式接口 5xx 失败' },
];

const EVENT_LABELS: Record<string, string> = {
  'task.completed': '任务完成',
  'official.call.failed': '接口 5xx',
};

interface Draft {
  name: string;
  url: string;
  secret: string;
  events: string[];
  enabled: boolean;
}

const emptyDraft = (): Draft => ({ name: '', url: '', secret: '', events: ['task.completed'], enabled: true });

export default function WebhooksPage() {
  const { confirm, confirmDialog } = useConfirm();
  const [items, setItems] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/webhooks');
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || '加载 Webhook 失败');
      setItems(Array.isArray(body) ? body : []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 Webhook 失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setDraft(emptyDraft());
  };

  const openEdit = (item: WebhookItem) => {
    setEditingId(item.id);
    setDraft({ name: item.name, url: item.url, secret: '', events: item.events, enabled: item.enabled });
  };

  const save = async () => {
    if (!draft.name.trim()) {
      showToast('请输入名称', 'error');
      return;
    }
    if (!draft.url.trim()) {
      showToast('请输入回调地址', 'error');
      return;
    }
    if (draft.events.length === 0) {
      showToast('至少选择一个事件', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: draft.name.trim(),
        url: draft.url.trim(),
        secret: draft.secret.trim() || null,
        events: draft.events,
        enabled: draft.enabled,
      };
      const res = await fetch(editingId ? `/api/webhooks/${editingId}` : '/api/webhooks', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || '保存失败');
      setEditingId(null);
      setDraft(emptyDraft());
      await load();
      showToast(editingId ? 'Webhook 已更新' : 'Webhook 已创建');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const testSend = async (item: WebhookItem) => {
    setTestingId(item.id);
    try {
      const res = await fetch(`/api/webhooks/${item.id}/test`, { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || '测试发送失败');
      showToast(body?.ok ? `测试事件已送达（HTTP ${body.status}）` : `订阅方返回非 2xx（HTTP ${body?.status}）`, body?.ok ? 'success' : 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '测试发送失败', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const remove = async (item: WebhookItem) => {
    if (!(await confirm({ message: `删除「${item.name}」后事件不再推送到该地址。`, danger: true, confirmText: '删除' }))) return;
    const res = await fetch(`/api/webhooks/${item.id}`, { method: 'DELETE' });
    if (!res.ok) {
      showToast('删除失败', 'error');
      return;
    }
    await load();
    showToast('Webhook 已删除');
  };

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <strong>Webhook 通知</strong>
          <span>定时任务完成、正式接口 5xx 失败时主动推送到外部地址（HMAC-SHA256 签名）</span>
        </div>
        <button className="btn btn-primary" type="button" onClick={openCreate}>
          <Icons.Plus size={14} />
          新建 Webhook
        </button>
      </div>

      <div className={styles.body}>
        {editingId === null && (
          <div className={styles.editorCard}>
            <div className={styles.editorTitle}>{items.length === 0 ? '创建第一个 Webhook' : '新建 Webhook'}</div>
            <div className={styles.editorGrid}>
              <label className={styles.field}>
                <span>名称</span>
                <input className="form-input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="例如：运维群机器人" />
              </label>
              <label className={styles.field}>
                <span>回调地址 (POST)</span>
                <input className="form-input" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} placeholder="https://example.com/hooks/apiforge" />
              </label>
              <label className={styles.field}>
                <span>签名密钥（可选）</span>
                <input className="form-input" value={draft.secret} onChange={(event) => setDraft({ ...draft, secret: event.target.value })} placeholder="留空则不签名" />
              </label>
              <div className={styles.field}>
                <span>订阅事件</span>
                <div className={styles.eventChecks}>
                  {EVENT_OPTIONS.map((option) => (
                    <label key={option.value} className={styles.eventCheck}>
                      <input
                        type="checkbox"
                        checked={draft.events.includes(option.value)}
                        onChange={(event) => setDraft({
                          ...draft,
                          events: event.target.checked
                            ? [...draft.events, option.value]
                            : draft.events.filter((item) => item !== option.value),
                        })}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.editorActions}>
              <label className={styles.eventCheck}>
                <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
                启用
              </label>
              <button className="btn btn-primary btn-sm" type="button" disabled={saving} onClick={() => void save()}>
                {saving ? '保存中…' : '创建'}
              </button>
            </div>
          </div>
        )}

        {editingId !== null && (
          <div className={styles.editorCard}>
            <div className={styles.editorTitle}>编辑 Webhook（签名密钥留空保持原值）</div>
            <div className={styles.editorGrid}>
              <label className={styles.field}>
                <span>名称</span>
                <input className="form-input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label className={styles.field}>
                <span>回调地址 (POST)</span>
                <input className="form-input" value={draft.url} onChange={(event) => setDraft({ ...draft, url: event.target.value })} />
              </label>
              <label className={styles.field}>
                <span>签名密钥</span>
                <input className="form-input" value={draft.secret} onChange={(event) => setDraft({ ...draft, secret: event.target.value })} placeholder="留空保持原密钥" />
              </label>
              <div className={styles.field}>
                <span>订阅事件</span>
                <div className={styles.eventChecks}>
                  {EVENT_OPTIONS.map((option) => (
                    <label key={option.value} className={styles.eventCheck}>
                      <input
                        type="checkbox"
                        checked={draft.events.includes(option.value)}
                        onChange={(event) => setDraft({
                          ...draft,
                          events: event.target.checked
                            ? [...draft.events, option.value]
                            : draft.events.filter((item) => item !== option.value),
                        })}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.editorActions}>
              <label className={styles.eventCheck}>
                <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
                启用
              </label>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditingId(null)}>取消</button>
              <button className="btn btn-primary btn-sm" type="button" disabled={saving} onClick={() => void save()}>
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className={styles.empty}>正在加载…</div>
        ) : error ? (
          <div className={styles.empty}>{error}</div>
        ) : items.length === 0 ? (
          <div className={styles.empty}>还没有 Webhook 订阅</div>
        ) : (
          <div className={styles.list}>
            {items.map((item) => (
              <div key={item.id} className={`${styles.item} ${item.enabled ? '' : styles.itemOff}`}>
                <div className={styles.itemMain}>
                  <div className={styles.itemHead}>
                    <strong>{item.name}</strong>
                    <span className={item.enabled ? styles.statusOn : styles.statusOff}>{item.enabled ? '启用中' : '已停用'}</span>
                    {item.secretSet && <span className={styles.signed}>签名</span>}
                  </div>
                  <div className={styles.itemUrl} title={item.url}>{item.url}</div>
                  <div className={styles.itemEvents}>
                    {item.events.map((event) => (
                      <span key={event} className={styles.eventTag}>{EVENT_LABELS[event] || event}</span>
                    ))}
                  </div>
                </div>
                <div className={styles.itemActions}>
                  <button className="btn btn-secondary btn-sm" type="button" disabled={testingId === item.id} onClick={() => void testSend(item)}>
                    {testingId === item.id ? '发送中…' : '测试'}
                  </button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => openEdit(item)}>编辑</button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => void remove(item)}>删除</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmDialog}
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}
    </div>
  );
}
