'use client';

import { useEffect, useRef, useState } from 'react';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

const STORAGE_KEY = 'orchestration.chatBubble';

interface ChatBubbleProps {
  open: boolean;
  loading: boolean;
  unread: boolean;
  onOpen: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

function readPosition(): { x: number; y: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '');
    if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') return parsed;
  } catch {
    return null;
  }
  return null;
}

export default function ChatBubble({ open, loading, unread, onOpen, onClose, children }: ChatBubbleProps) {
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(() => {
    if (typeof window === 'undefined') return { x: 24, y: 24 };
    const stored = readPosition();
    if (stored) {
      return {
        x: Math.min(window.innerWidth - 72, Math.max(8, stored.x)),
        y: Math.min(window.innerHeight - 72, Math.max(8, stored.y)),
      };
    }
    return { x: window.innerWidth - 88, y: window.innerHeight - 88 };
  });

  useEffect(() => {
    const resize = () => setPosition((current) => ({
      x: Math.min(window.innerWidth - 64, Math.max(8, current.x)),
      y: Math.min(window.innerHeight - 64, Math.max(8, current.y)),
    }));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (bubbleRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open, onClose]);

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = position;
    let moved = false;
    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      const x = Math.min(window.innerWidth - 64, Math.max(8, origin.x + dx));
      const y = Math.min(window.innerHeight - 64, Math.max(8, origin.y + dy));
      setPosition({ x, y });
    };
    const up = (next: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      const x = Math.min(window.innerWidth - 64, Math.max(8, origin.x + dx));
      const y = Math.min(window.innerHeight - 64, Math.max(8, origin.y + dy));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ x, y }));
      if (!moved) {
        if (open) onClose();
        else onOpen();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const panelStyle = (): React.CSSProperties => {
    const width = Math.min(440, window.innerWidth - 24);
    const height = Math.min(640, window.innerHeight - 24);
    let left = position.x - width - 16;
    let top = position.y - height + 56;
    if (left < 12) left = Math.min(position.x + 68, window.innerWidth - width - 12);
    if (top < 12) top = 12;
    if (top + height > window.innerHeight - 12) top = Math.max(12, window.innerHeight - height - 12);
    if (left + width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - width - 12);
    return { left, top, width, height };
  };

  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    onClose();
    bubbleRef.current?.focus();
  };

  return (
    <>
      <button
        ref={bubbleRef}
        type="button"
        className={`${styles.chatBubble} ${loading ? styles.chatBubbleBusy : ''}`}
        style={{ left: position.x, top: position.y }}
        onPointerDown={onPointerDown}
        onKeyDown={closeOnEscape}
        onClick={(event) => {
          if (event.detail !== 0) return;
          if (open) onClose();
          else onOpen();
        }}
        aria-expanded={open}
        aria-label={open ? '收起 AI 对话' : '打开 AI 对话'}
        title={open ? '收起 AI 对话' : '打开 AI 对话'}
      >
        <Icons.MessageSquare size={22} />
        {unread && <span className={styles.chatBubbleDot} />}
      </button>
      {open && (
        <div ref={panelRef} className={styles.chatFloat} style={panelStyle()} role="dialog" aria-label="编排 AI 对话" onKeyDown={closeOnEscape}>
          {children}
        </div>
      )}
    </>
  );
}
