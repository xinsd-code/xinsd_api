'use client';

import { useEffect } from 'react';

/**
 * 弹窗的 Esc 关闭：open 为 true 时监听 Escape。
 * locked 为 true（如提交中）时不关闭，与遮罩点击的防误关语义一致。
 */
export function useEscClose(open: boolean, locked: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open || locked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, locked, onClose]);
}
