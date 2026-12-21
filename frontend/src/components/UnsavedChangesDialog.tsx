'use client';

import { Icons } from '@/components/Icons';
import { useId } from 'react';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import styles from './unsaved-changes-dialog.module.css';

interface UnsavedChangesDialogProps {
  open: boolean;
  saving?: boolean;
  title?: string;
  description?: string;
  onCancel: () => void;
  onDiscard: () => void;
  onSaveAndContinue: () => void;
}

export default function UnsavedChangesDialog({
  open,
  saving = false,
  title = '当前页面还有未保存修改',
  description = '离开后，本次修改不会保留。',
  onCancel,
  onDiscard,
  onSaveAndContinue,
}: UnsavedChangesDialogProps) {
  const dialogRef = useDialogFocus(open, onCancel, saving);
  const titleId = useId();
  const descriptionId = useId();
  if (!open) return null;

  return (
    <div className={styles.overlay} onClick={saving ? undefined : onCancel}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={saving} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className={styles.body}>
          <div className={styles.eyebrow}>
            <Icons.AlertTriangle size={14} />
            未保存修改
          </div>
          <div id={titleId} className={styles.title}>{title}</div>
          <div id={descriptionId} className={styles.desc}>{description}</div>
        </div>
        <div className={styles.footer}>
          <button className={`btn btn-secondary ${styles.ghostBtn}`} type="button" data-dialog-autofocus onClick={onCancel} disabled={saving}>
            继续编辑
          </button>
          <button className={`btn btn-danger-ghost ${styles.dangerBtn}`} type="button" onClick={onDiscard} disabled={saving}>
            不保存离开
          </button>
          <button className="btn btn-primary" type="button" onClick={onSaveAndContinue} disabled={saving}>
            <Icons.Check size={16} />
            {saving ? '保存中...' : '保存后离开'}
          </button>
        </div>
      </div>
    </div>
  );
}
