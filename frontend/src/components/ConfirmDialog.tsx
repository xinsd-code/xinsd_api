'use client';

import { useCallback, useId, useRef, useState } from 'react';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import { Icons } from './Icons';
import styles from './confirm-dialog.module.css';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  /** 危险操作：确认按钮与角标使用危险色 */
  danger?: boolean;
}

/**
 * 替代浏览器原生 confirm 的应用内确认弹框。
 * 用法：const { confirm, confirmDialog } = useConfirm();
 * if (!(await confirm({ message: '...', danger: true }))) return;
 * JSX 中渲染 {confirmDialog}。
 */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  const close = useCallback((result: boolean) => {
    resolveRef.current?.(result);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      options={options}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  );

  return { confirm, confirmDialog: dialog };
}

interface ConfirmDialogProps {
  open: boolean;
  options: ConfirmOptions | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, options, onConfirm, onCancel }: ConfirmDialogProps) {
  const dialogRef = useDialogFocus(open, onCancel);
  const titleId = useId();
  const descriptionId = useId();
  if (!open || !options) return null;

  return (
    <div className={styles.overlay} onClick={onCancel}>
      <div ref={dialogRef} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className={styles.body}>
          <div className={`${styles.eyebrow} ${options.danger ? styles.eyebrowDanger : ''}`}>
            <Icons.AlertTriangle size={14} />
            {options.danger ? '危险操作' : '操作确认'}
          </div>
          <div id={titleId} className={styles.title}>{options.title || (options.danger ? '确认执行该操作？' : '操作确认')}</div>
          <div id={descriptionId} className={styles.desc}>{options.message}</div>
        </div>
        <div className={styles.footer}>
          <button className="btn btn-secondary" type="button" data-dialog-autofocus onClick={onCancel}>
            {options.cancelText || '取消'}
          </button>
          <button
            className={`btn ${options.danger ? styles.dangerConfirm : 'btn-primary'}`}
            type="button"
            onClick={onConfirm}
          >
            {options.confirmText || '确定'}
          </button>
        </div>
      </div>
    </div>
  );
}
