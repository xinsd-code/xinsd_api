'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import FormSelect from '@/components/FormSelect';
import ApiVersionSelect, { type VersionedModule } from '@/components/ApiVersionSelect';
import { useEscClose } from '@/hooks/use-esc-close';
import type { OfficialApiSourceType } from '@/lib/types';
import { runtimePath } from '@/lib/runtime-path';
import styles from './publish-dialog.module.css';

interface SourceOption {
  id: string;
  name: string;
  method: string;
  path: string;
  url?: string;
}

function sourcePathLabel(sourceType: OfficialApiSourceType, item: SourceOption): string {
  if (sourceType === 'db-api') return runtimePath('db', item.path);
  if (sourceType === 'forward') return runtimePath('forward', item.path);
  if (sourceType === 'mock') return `/mock${item.path.startsWith('/') ? item.path : `/${item.path}`}`;
  return item.path || item.url || '';
}

const SOURCE_TABS: { type: OfficialApiSourceType; label: string; endpoint: string; emptyHint: string }[] = [
  { type: 'mock', label: 'Mock 接口', endpoint: '/api/mocks', emptyHint: '暂无可上架的 Mock 接口' },
  { type: 'db-api', label: 'DB API', endpoint: '/api/db-apis', emptyHint: '暂无可上架的 DB API' },
  { type: 'forward', label: 'API 编排', endpoint: '/api/forwards', emptyHint: '暂无可上架的编排接口' },
  { type: 'api-client', label: 'API 接入', endpoint: '/api/api-client', emptyHint: '暂无可上架的 API 接入' },
];

/** 选中 tab 按来源配色区分，与正式接口列表里来源标签颜色一致 */
const SOURCE_TAB_CLASS: Record<OfficialApiSourceType, string> = {
  mock: styles.tabMock,
  'db-api': styles.tabDbApi,
  forward: styles.tabForward,
  'api-client': styles.tabApiClient,
};

/** 有版本概念的来源：上架时冻结所选版本；mock 无版本，始终冻结实时配置 */
const VERSIONED_SOURCE_MODULE: Partial<Record<OfficialApiSourceType, VersionedModule>> = {
  'db-api': 'db-apis',
  forward: 'forwards',
  'api-client': 'api-client',
};

interface PublishDialogProps {
  open: boolean;
  onClose: () => void;
  onPublished: (message: string) => void;
}

export default function PublishDialog({ open, onClose, onPublished }: PublishDialogProps) {
  const [sourceType, setSourceType] = useState<OfficialApiSourceType>('mock');
  const [sources, setSources] = useState<SourceOption[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [sourceVersion, setSourceVersion] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSourceType('mock');
    setSourceId('');
    setSourceVersion(null);
    setComment('');
    setError(null);
    setPublishing(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const tab = SOURCE_TABS.find((item) => item.type === sourceType);
    if (!tab) return;
    let cancelled = false;
    setSourcesLoading(true);
    setSources([]);
    setSourceId('');
    setSourceVersion(null);
    void (async () => {
      try {
        const res = await fetch(tab.endpoint);
        if (!res.ok) throw new Error(`加载${tab.label}列表失败: ${res.status}`);
        const data = await res.json();
        if (!cancelled) setSources(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载来源列表失败');
      } finally {
        if (!cancelled) setSourcesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, sourceType]);

  useEscClose(open, publishing, onClose);

  const submit = useCallback(async () => {
    if (!sourceId) {
      setError('请选择要上架的接口');
      return;
    }
    if (!comment.trim()) {
      setError('请填写版本说明');
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      const res = await fetch('/api/official-apis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType,
          sourceId,
          sourceVersion: VERSIONED_SOURCE_MODULE[sourceType] ? sourceVersion : null,
          comment: comment.trim(),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : '上架失败');
      }
      // 先复位再回调：父组件可能不卸载本组件（open 只是 return null），残留 publishing 会锁死下一次打开
      setPublishing(false);
      onPublished('接口已上架到正式接口，可在列表查看对外调用地址');
    } catch (err) {
      setError(err instanceof Error ? err.message : '上架失败');
      setPublishing(false);
    }
  }, [comment, onPublished, sourceId, sourceType, sourceVersion]);

  if (!open) return null;

  const activeTab = SOURCE_TABS.find((item) => item.type === sourceType)!;

  return (
    <div className={styles.overlay} onClick={publishing ? undefined : onClose} role="dialog" aria-modal="true" aria-label="上架正式接口">
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <strong>上架正式接口</strong>
            <span>选择 Mock、DB API、API 编排或 API 接入中的接口，上架为对外提供的正式接口</span>
          </div>
          <button className={styles.closeBtn} type="button" aria-label="关闭" onClick={onClose} disabled={publishing}>
            <Icons.X size={15} />
          </button>
        </div>
        <div className={styles.body}>
          <div className={styles.field}>
            <label className={styles.label}>来源类型</label>
            <div className={styles.tabGroup}>
              {SOURCE_TABS.map((tab) => (
                <button
                  key={tab.type}
                  type="button"
                  className={`${styles.tab} ${sourceType === tab.type ? `${styles.tabActive} ${SOURCE_TAB_CLASS[tab.type]}` : ''}`}
                  disabled={publishing}
                  onClick={() => setSourceType(tab.type)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.field}>
            <label className={styles.label}>选择接口</label>
            <FormSelect
              className={styles.select}
              value={sourceId}
              searchable
              disabled={publishing || sourcesLoading}
              onChange={(event) => {
                setSourceId(event.target.value);
                // 切换接口后原固定版本可能不存在，重置为跟随最新
                setSourceVersion(null);
              }}
            >
              <option value="">{sourcesLoading ? '正在加载…' : '请选择接口'}</option>
              {sources.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.method}] {item.name}（{sourcePathLabel(sourceType, item)}）
                </option>
              ))}
            </FormSelect>
            {!sourcesLoading && sources.length === 0 && !error && (
              <p className={styles.hint}>{activeTab.emptyHint}</p>
            )}
          </div>
          {VERSIONED_SOURCE_MODULE[sourceType] && sourceId && (
            <div className={styles.field}>
              <label className={styles.label}>源接口版本</label>
              <ApiVersionSelect
                module={VERSIONED_SOURCE_MODULE[sourceType]!}
                apiId={sourceId}
                value={sourceVersion}
                onChange={setSourceVersion}
              />
            </div>
          )}
          <div className={styles.field}>
            <label className={styles.label}>版本说明（必填）</label>
            <input
              type="text"
              className={styles.input}
              placeholder="例如：首次上架 / 修复返回结构"
              value={comment}
              disabled={publishing}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
          <div className={styles.notice}>
            <Icons.Info size={14} />
            <span>
              上架时会保存所选版本的配置快照（未选版本则冻结最新已发布版本），此后修改源接口不影响已上架的正式接口；从未发布过版本的接口无法上架，请先在其模块发布版本。若该接口已上架过，将生成一个新版本。对外路径默认取源路径，首次上架后保持不变。
            </span>
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </div>
        <div className={styles.footer}>
          <button className={styles.cancelBtn} type="button" onClick={onClose} disabled={publishing}>
            取消
          </button>
          <button className={styles.submitBtn} type="button" disabled={publishing || !sourceId || !comment.trim()} onClick={() => void submit()}>
            {publishing ? '上架中…' : '确认上架'}
          </button>
        </div>
      </div>
    </div>
  );
}
