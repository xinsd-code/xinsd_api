'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import { buildCurlCommands, CurlSpec } from '@/lib/curl';
import { copyTextToClipboard } from '@/lib/clipboard';
import styles from './copy-curl-button.module.css';

interface CopyCurlButtonProps {
  /** 点选命令时拉取接口定义（含参数与默认值）；按钮渲染在列表行内，避免列表期全量拉详情 */
  loadSpec: () => Promise<CurlSpec> | CurlSpec;
  /** 复制结果提示；未传时静默复制 */
  onToast?: (message: string) => void;
  /** 传入后菜单追加「撤销临时密钥」，删除该接口的全部临时 api-forge-key */
  revokeApiId?: string;
}

/** 列表行内的「命令行快速复制」按钮：点开菜单选 cURL / cURL (Windows) 后复制到剪贴板 */
export default function CopyCurlButton({ loadSpec, onToast, revokeApiId }: CopyCurlButtonProps) {
  const { confirm, confirmDialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (buttonRef.current?.contains(target)) return;
      if (target.closest(`.${styles.menu}`)) return;
      close();
    };
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    // 菜单按打开时的视口坐标定位，滚动/缩放后会悬空脱离按钮，直接关闭（与 DateTimeInput 一致）
    const onScrollOrResize = () => close();
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onEsc);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onEsc);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [close, open]);

  const openMenu = (event: React.MouseEvent) => {
    // 行本身可点击（进编辑器），菜单交互不能触发行跳转
    event.stopPropagation();
    event.preventDefault();
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 230;
      const left = Math.min(rect.left, window.innerWidth - menuWidth - 12);
      setMenuPos({ top: rect.bottom + 6, left: Math.max(8, left) });
    }
    setOpen((prev) => !prev);
  };

  const revokeKeys = async () => {
    if (!revokeApiId) return;
    close();
    const ok = await confirm({
      message: '撤销后该接口已签发的临时 api-forge-key 立即失效，已复制的 cURL 命令将无法再调用。',
      confirmText: '撤销密钥',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/runtime-keys/${encodeURIComponent(revokeApiId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || '撤销临时密钥失败');
      onToast?.('临时密钥已撤销');
    } catch (error) {
      console.error('Revoke runtime keys failed:', error);
      onToast?.(error instanceof Error && !error.message.startsWith('Failed') ? error.message : '撤销临时密钥失败');
    }
  };

  const copyCommand = async (variant: 'unix' | 'windows') => {
    close();
    try {
      const spec = await loadSpec();
      if (spec.access) {
        const res = await fetch('/api/runtime-keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(spec.access),
        });
        const issued = await res.json().catch(() => ({}));
        if (!res.ok || !issued.key) {
          throw new Error(issued.error || '签发 api-forge-key 失败，未能生成命令');
        }
        spec.headers = [...(spec.headers || []), { key: 'api-forge-key', value: issued.key }];
      }
      const commands = buildCurlCommands(spec);
      await copyTextToClipboard(variant === 'unix' ? commands.unix : commands.windows);
      const ttlNote = spec.access ? '（api-forge-key 12 小时内有效）' : '';
      onToast?.(variant === 'unix' ? `cURL 命令已复制${ttlNote}` : `cURL (Windows) 命令已复制${ttlNote}`);
    } catch (error) {
      console.error('Copy cURL failed:', error);
      const message = error instanceof Error ? error.message : '';
      onToast?.(message && !message.startsWith('Failed') ? message : '读取接口定义失败，未能生成命令');
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        title="复制命令行调用（cURL）"
        onClick={openMenu}
      >
        <Icons.Code size={14} />
      </button>
      {open && menuPos && createPortal(
        <div className={styles.menu} style={{ top: menuPos.top, left: menuPos.left }} role="menu">
          <button type="button" role="menuitem" title="macOS / Linux / PowerShell" onClick={() => void copyCommand('unix')}>
            <Icons.Code size={13} />
            cURL
          </button>
          <button type="button" role="menuitem" title="cmd.exe 双引号转义格式" onClick={() => void copyCommand('windows')}>
            <Icons.Code size={13} />
            cURL-Windows
          </button>
          {revokeApiId && (
            <button type="button" role="menuitem" title="删除该接口已签发的临时密钥（12 小时内有效）" onClick={() => void revokeKeys()}>
              <Icons.Trash size={13} />
              撤销临时密钥
            </button>
          )}
        </div>,
        document.body
      )}
      {confirmDialog}
    </>
  );
}
