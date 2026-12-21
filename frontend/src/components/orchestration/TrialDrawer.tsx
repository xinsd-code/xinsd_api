'use client';

import { useState, type HTMLAttributes } from 'react';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

export type TrialTab = 'trial' | 'trace' | 'config';

const WIDTH_KEY = 'orchestration.trialDrawerWidth';

interface TrialDrawerProps extends HTMLAttributes<HTMLElement> {
  open: boolean;
  tab: TrialTab;
  onTab: (tab: TrialTab) => void;
  onClose: () => void;
  children: React.ReactNode;
}

export default function TrialDrawer({ open, tab, onTab, onClose, children, ...rest }: TrialDrawerProps) {
  const [width, setWidth] = useState(() => {
    if (typeof window === 'undefined') return 600;
    const stored = Number(window.localStorage.getItem(WIDTH_KEY));
    return stored >= 460 && stored <= 960 ? stored : 600;
  });

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const move = (next: PointerEvent) => {
      const resized = Math.min(960, Math.max(460, startWidth + startX - next.clientX));
      setWidth(resized);
    };
    const up = (next: PointerEvent) => {
      const resized = Math.min(960, Math.max(460, startWidth + startX - next.clientX));
      window.localStorage.setItem(WIDTH_KEY, String(resized));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const TAB_ITEMS: Array<{ id: TrialTab; label: string; icon: React.ReactNode }> = [
    { id: 'trial', label: '试运行调试', icon: <Icons.Activity size={14} /> },
    { id: 'trace', label: '数据观测轨迹', icon: <Icons.Layers size={14} /> },
    { id: 'config', label: '配置 JSON', icon: <Icons.Code size={14} /> },
  ];

  return (
    <aside className={`${styles.trialDrawer} ${open ? styles.trialDrawerOpen : styles.trialDrawerClosed}`} style={{ width: open ? width : 0 }} inert={!open} aria-hidden={!open} {...rest}>
      {open && (
        <div className={styles.trialResizer} onPointerDown={startResize} title="左右拖动调整宽度">
          <div className={styles.trialResizerBar} />
        </div>
      )}
      <div className={styles.trialDrawerInner}>
        <div className={styles.trialDrawerHeader}>
          <div className={styles.trialTabs}>
            {TAB_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`${styles.trialTab} ${tab === item.id ? styles.trialTabActive : ''}`}
                onClick={() => onTab(item.id)}
              >
                <span className={styles.trialTabIcon}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          <button type="button" className={styles.trialCloseBtn} onClick={onClose} title="收起试运行抽屉">
            <Icons.X size={15} />
          </button>
        </div>
        <div className={styles.trialDrawerBody}>{children}</div>
      </div>
    </aside>
  );
}
