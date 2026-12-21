'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import FormSelect from '@/components/FormSelect';
import { useEscClose } from '@/hooks/use-esc-close';
import type { OfficialApiSourceType, OfficialApiSummary } from '@/lib/types';
import styles from './publish-dialog.module.css';

/** 有版本概念的来源：上架新版本时可选冻结哪个已发布版本；mock 无版本，始终冻结实时配置 */
const VERSIONED_SOURCE_MODULE: Partial<Record<OfficialApiSourceType, string>> = {
  'db-api': 'db-apis',
  forward: 'forwards',
  'api-client': 'api-client',
};

const SOURCE_LABELS: Record<OfficialApiSourceType, string> = {
  mock: 'Mock 接口',
  'db-api': 'DB API',
  forward: 'API 编排',
  'api-client': 'API 接入',
};

interface ModuleVersion {
  id: number;
  version: number;
  comment: string;
  latest: boolean;
}

interface RepublishDialogProps {
  open: boolean;
  officialApi: OfficialApiSummary | null;
  onClose: () => void;
  onPublished: (message: string) => void;
}

/** 上架新版本弹窗：为已上架的正式接口选择绑定接口的版本号后重新冻结快照 */
export default function RepublishDialog({ open, officialApi, onClose, onPublished }: RepublishDialogProps) {
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [sourceVersion, setSourceVersion] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sourceType = officialApi?.sourceType ?? null;
  const sourceId = officialApi?.sourceId ?? '';
  const versionedModule = sourceType ? VERSIONED_SOURCE_MODULE[sourceType] : undefined;

  useEffect(() => {
    if (!open) return;
    setSourceVersion(null);
    setComment('');
    setError(null);
    setPublishing(false);
    setVersions([]);
    setVersionsLoading(false);
    if (!open || !versionedModule || !sourceId) return;
    let cancelled = false;
    setVersionsLoading(true);
    void (async () => {
      try {
        const res = await fetch(`/api/${versionedModule}/${sourceId}/versions`);
        if (!res.ok) throw new Error(`加载绑定接口版本失败: ${res.status}`);
        const data = await res.json();
        if (!cancelled) setVersions(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载绑定接口版本失败');
      } finally {
        if (!cancelled) setVersionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sourceType, sourceId]);

  useEscClose(open, publishing, onClose);

  const submit = useCallback(async () => {
    if (!officialApi || !sourceType) return;
    // 从未发布过版本的绑定接口不允许上架（与后端校验一致）
    if (versionedModule && versions.length === 0 && !versionsLoading) {
      setError(`该${SOURCE_LABELS[sourceType]}尚未发布任何版本，无法上架；请先在其模块发布版本`);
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
          sourceVersion: versionedModule ? sourceVersion : null,
          comment: comment.trim(),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : '上架新版本失败');
      }
      const nextVersion = body && typeof body === 'object' && 'currentVersion' in body ? Number(body.currentVersion) : 0;
      setPublishing(false);
      onPublished(nextVersion > officialApi.currentVersion ? `已上架新版本 v${nextVersion}` : '绑定接口配置与当前生效版本一致，未产生新版本');
    } catch (err) {
      setError(err instanceof Error ? err.message : '上架新版本失败');
      setPublishing(false);
    }
  }, [comment, officialApi, onPublished, sourceId, sourceType, sourceVersion, versionedModule, versions.length, versionsLoading]);

  if (!open || !officialApi || !sourceType) return null;

  const blocked = Boolean(versionedModule) && !versionsLoading && versions.length === 0;

  return (
    <div className={styles.overlay} onClick={publishing ? undefined : onClose} role="dialog" aria-modal="true" aria-label="上架新版本">
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <strong>上架新版本</strong>
            <span>选择绑定接口的版本号，重新冻结为{officialApi.name}的新版本</span>
          </div>
          <button className={styles.closeBtn} type="button" aria-label="关闭" onClick={onClose} disabled={publishing}>
            <Icons.X size={15} />
          </button>
        </div>
        <div className={styles.body}>
          <div className={styles.field}>
            <label className={styles.label}>绑定接口</label>
            <div className={styles.hint} style={{ margin: 0 }}>
              {SOURCE_LABELS[sourceType]} · {officialApi.sourceName || officialApi.sourceId}
            </div>
          </div>
          {versionedModule ? (
            <div className={styles.field}>
              <label className={styles.label}>绑定接口版本</label>
              <FormSelect
                className={styles.select}
                value={sourceVersion == null ? '' : String(sourceVersion)}
                disabled={publishing || versionsLoading}
                onChange={(event) => setSourceVersion(event.target.value === '' ? null : Number(event.target.value))}
              >
                <option value="">{versionsLoading ? '正在加载版本…' : '最新版本（跟随最新已发布版本）'}</option>
                {versions.map((item) => (
                  <option key={item.id} value={String(item.version)}>
                    v{item.version}
                    {item.comment ? ` · ${item.comment}` : ''}
                    {item.latest ? ' · 最新' : ''}
                  </option>
                ))}
              </FormSelect>
              {blocked && (
                <p className={styles.error}>
                  该{SOURCE_LABELS[sourceType]}尚未发布任何版本，无法上架新版本；请先在其模块发布版本后再操作。
                </p>
              )}
            </div>
          ) : (
            <div className={styles.field}>
              <label className={styles.label}>绑定接口版本</label>
              <p className={styles.hint} style={{ margin: 0 }}>Mock 接口无版本概念，将按当前实时配置冻结为新版本。</p>
            </div>
          )}
          <div className={styles.field}>
            <label className={styles.label}>版本说明（必填）</label>
            <input
              type="text"
              className={styles.input}
              placeholder="例如：冻结 v3 的 SQL、同步编排 v2"
              value={comment}
              disabled={publishing}
              onChange={(event) => setComment(event.target.value)}
            />
          </div>
          <div className={styles.notice}>
            <Icons.Info size={14} />
            <span>
              将所选版本的配置快照为正式接口新版本并立即生效（与最新版本内容一致时不产生新版本）；对外路径与历史版本保持不变。
            </span>
          </div>
          {error && <p className={styles.error}>{error}</p>}
        </div>
        <div className={styles.footer}>
          <button className={styles.cancelBtn} type="button" onClick={onClose} disabled={publishing}>
            取消
          </button>
          <button className={styles.submitBtn} type="button" disabled={publishing || blocked || !comment.trim()} onClick={() => void submit()}>
            {publishing ? '上架中…' : '确认上架'}
          </button>
        </div>
      </div>
    </div>
  );
}
