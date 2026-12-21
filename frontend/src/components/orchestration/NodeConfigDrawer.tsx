'use client';

import { useEffect, useRef, type HTMLAttributes } from 'react';
import styles from '../orchestration.module.css';

interface NodeConfigDrawerProps extends HTMLAttributes<HTMLElement> {
  open: boolean;
  onClose: () => void;
  /** 宽版（如 fetch 节点：配置与调试预览左右两栏） */
  wide?: boolean;
  children: React.ReactNode;
}

/**
 * 节点配置右侧抽屉：与试运行抽屉互斥（由父级保证不同时打开）。
 * 打开时聚焦面板、Esc 关闭并归还焦点，Tab 在面板内循环。
 */
export default function NodeConfigDrawer({ open, onClose, wide, children, ...rest }: NodeConfigDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // onClose 由父级内联传入（每次渲染都是新引用）；存 ref 供回调读取，
  // 避免焦点 effect 因依赖变化在每次按键重渲染后重跑并抢走输入框焦点
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previousActive?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <aside
      ref={panelRef}
      className={`${styles.nodeConfigDrawer}${wide ? ` ${styles.nodeConfigDrawerWide}` : ''}`}
      role="dialog"
      aria-label="节点配置面板"
      tabIndex={-1}
      {...rest}
    >
      {children}
    </aside>
  );
}
