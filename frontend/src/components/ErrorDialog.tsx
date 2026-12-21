'use client';

import { Icons } from '@/components/Icons';
import { useId } from 'react';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import styles from './error-dialog.module.css';

interface ErrorDialogProps {
  /** 后端返回的失败原因（如路径重复）；为空时不渲染 */
  message: string | null;
  onClose: () => void;
  onHelp?: () => void;
}

/** 保存失败弹框：展示后端权威校验的报错（如「接口路径 /x 已存在」），需要用户确认后关闭 */
export default function ErrorDialog({ message, onClose, onHelp }: ErrorDialogProps) {
  const dialogRef = useDialogFocus(Boolean(message), onClose);
  const titleId = useId();
  const descriptionId = useId();
  if (!message) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div ref={dialogRef} className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className={styles.body}>
          <div className={styles.icon}>
            <Icons.AlertTriangle size={20} />
          </div>
          <div id={titleId} className={styles.title}>保存失败</div>
          <div id={descriptionId} className={styles.message}>{message}</div>
        </div>
        <div className={styles.footer}>
          {onHelp && <button className="btn btn-secondary" type="button" onClick={onHelp}>询问平台助手</button>}
          <button className="btn btn-primary" type="button" onClick={onClose}>
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
