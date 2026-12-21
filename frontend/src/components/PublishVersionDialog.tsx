'use client';

import { useId, useState } from 'react';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import { Icons } from './Icons';
import styles from './version-history-panel.module.css';

interface PublishVersionDialogProps {
  open: boolean;
  /** 弹窗预告的版本号（最新+1） */
  nextVersion: number;
  /** 最新版本号（无版本时为 0），用于副标题提示 */
  latestVersion: number;
  /** 编辑区有未保存改动时提示先保存，并提供「保存并发布 / 直接发布」双选项 */
  dirty?: boolean;
  /** 页面支持先保存（dirty 时才出现双选项） */
  canSaveFirst?: boolean;
  /** 编排模块副标题 */
  orchestration?: boolean;
  busy?: boolean;
  /** 发布失败信息：展示在弹窗内并保留已输入的版本说明，供修正后重试 */
  error?: string | null;
  onCancel: () => void;
  onConfirm: (comment: string, options: { saveFirst: boolean }) => void;
}

/** 发布新版本确认弹窗：编辑页头部与编排工作流的发布入口共用 */
export default function PublishVersionDialog({
  open,
  nextVersion,
  latestVersion,
  dirty = false,
  canSaveFirst = false,
  orchestration = false,
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: PublishVersionDialogProps) {
  const [comment, setComment] = useState('');
  const dialogRef = useDialogFocus(open, onCancel, busy);
  const titleId = useId();
  const descriptionId = useId();
  const commentId = useId();
  // 每次打开重置输入；发布失败弹窗保持打开，说明文字得以保留重试（渲染期调整状态，勿用 effect）
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setComment('');
  }
  if (!open) return null;

  const close = () => {
    if (busy) return;
    setComment('');
    onCancel();
  };

  const saveFirstOffered = dirty && canSaveFirst;

  return (
    <div className={styles.publishOverlay} onClick={close}>
      <div ref={dialogRef} className={styles.publishDialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={busy} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className={styles.publishHead}>
          <span className={styles.publishHeadIcon}><Icons.Plus size={16} /></span>
          <div className={styles.publishHeadText}>
            <span id={titleId} className={styles.publishTitle}>发布新版本 v{nextVersion}</span>
            <span id={descriptionId} className={styles.publishSub}>
              {orchestration ? '将冻结当前已保存的编排设置（含工作流编排内容）并立即生效' : '将冻结当前已保存的配置，引用处按所选版本快照执行'}
              {latestVersion > 0 ? `；与最新版本 v${latestVersion} 内容一致时不会产生新版本` : ''}
            </span>
          </div>
        </div>
        <div className={styles.publishBody}>
          {dirty && (
            <div className={styles.dirtyWarn}>
              <Icons.AlertTriangle size={14} />
              <span>
                {saveFirstOffered
                  ? '编辑区有未保存改动：可选择「保存并发布」先保存当前改动再生成版本，或「直接发布」按已保存配置生成。'
                  : '编辑区有未保存改动：发布基于「已保存配置」，请先保存再发布，否则新版本不包含这些改动。'}
              </span>
            </div>
          )}
          {error && (
            <div className={styles.dirtyWarn} style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}>
              <Icons.AlertTriangle size={14} />
              <span>{error}</span>
            </div>
          )}
          <div>
            <label htmlFor={commentId} className={styles.publishFieldLabel} style={{ display: 'block', marginBottom: 6 }}>版本说明</label>
            <input
              id={commentId}
              className={`form-input ${styles.publishInput}`}
              placeholder="例如：新增返回字段、修正 SQL、调整绑定（选填）"
              value={comment}
              maxLength={200}
              data-dialog-autofocus
              disabled={busy}
              onChange={(event) => setComment(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !busy) onConfirm(comment, { saveFirst: saveFirstOffered });
              }}
            />
          </div>
        </div>
        <div className={styles.publishFooter}>
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={close}>取消</button>
          {saveFirstOffered && (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={busy}
              onClick={() => onConfirm(comment, { saveFirst: false })}
            >
              直接发布
            </button>
          )}
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy}
            onClick={() => onConfirm(comment, { saveFirst: saveFirstOffered })}
          >
            {busy ? '发布中…' : saveFirstOffered ? '保存并发布' : '发布'}
          </button>
        </div>
      </div>
    </div>
  );
}
