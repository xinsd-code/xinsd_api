'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './Icons';
import styles from './date-time-input.module.css';

export interface DateTimeInputProps {
  /** 受控值：YYYY-MM-DDTHH:mm（datetime-local 格式），空串表示未设置 */
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  clearable?: boolean;
}

const WEEK_HEADS = ['日', '一', '二', '三', '四', '五', '六'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** datetime-local 值 → 触发器显示文本 */
function formatValue(value: string): string {
  if (!value) return '';
  return value.replace('T', ' ');
}

function parseValue(value: string): { y: number; m: number; d: number; hh: number; mm: number } {
  const now = new Date();
  const fallback = { y: now.getFullYear(), m: now.getMonth(), d: now.getDate(), hh: now.getHours(), mm: now.getMinutes() };
  if (!value) return fallback;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return fallback;
  return {
    y: Number(match[1]),
    m: Number(match[2]) - 1,
    d: Number(match[3]),
    hh: Number(match[4]),
    mm: Number(match[5]),
  };
}

/** 应用风格的自定义日期时间选择器：替代浏览器原生 datetime-local（其弹窗无法样式化） */
export default function DateTimeInput({ value, onChange, label, placeholder = '未设置', clearable = true }: DateTimeInputProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);
  const parsed = useMemo(() => parseValue(value), [value]);
  const [viewY, setViewY] = useState(parsed.y);
  const [viewM, setViewM] = useState(parsed.m);
  const [sel, setSel] = useState({ y: parsed.y, m: parsed.m, d: parsed.d, hh: parsed.hh, mm: parsed.mm });

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const closeOnScroll = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', closeOnScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', closeOnScroll);
    };
  }, [open]);

  const openPanel = () => {
    const next = parseValue(value);
    setViewY(next.y);
    setViewM(next.m);
    setSel(next);
    const rect = rootRef.current?.getBoundingClientRect();
    if (rect) {
      const left = Math.min(rect.left, window.innerWidth - 288);
      const below = rect.bottom + 6;
      // 面板高约 420px：下方放不下且上方空间更大时向上弹
      const top = below + 420 > window.innerHeight && rect.top - 426 > 8 ? rect.top - 426 : below;
      setPanelPos({ top: Math.max(8, top), left: Math.max(8, left) });
    }
    setOpen(true);
  };

  const commit = () => {
    onChange(`${sel.y}-${pad(sel.m + 1)}-${pad(sel.d)}T${pad(sel.hh)}:${pad(sel.mm)}`);
    setOpen(false);
  };

  const clear = () => {
    onChange('');
    setOpen(false);
  };

  // 当月日历网格：前置空白 + 当月天数 + 补齐尾行
  const firstWeekday = new Date(viewY, viewM, 1).getDay();
  const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
  const cells: Array<{ day: number | null }> = [
    ...Array.from({ length: firstWeekday }, () => ({ day: null as number | null })),
    ...Array.from({ length: daysInMonth }, (_, i) => ({ day: i + 1 })),
  ];
  while (cells.length % 7 !== 0) cells.push({ day: null });

  const today = new Date();
  const isSelected = (day: number) => sel.y === viewY && sel.m === viewM && sel.d === day;
  const isToday = (day: number) =>
    today.getFullYear() === viewY && today.getMonth() === viewM && today.getDate() === day;

  const prevMonth = () => {
    if (viewM === 0) {
      setViewY(viewY - 1);
      setViewM(11);
    } else {
      setViewM(viewM - 1);
    }
  };

  const nextMonth = () => {
    if (viewM === 11) {
      setViewY(viewY + 1);
      setViewM(0);
    } else {
      setViewM(viewM + 1);
    }
  };

  return (
    <div className={styles.root} ref={rootRef}>
      {label && <span className={styles.label}>{label}</span>}
      <button
        type="button"
        className={`${styles.trigger} ${open ? styles.triggerOpen : ''}`}
        onClick={() => (open ? setOpen(false) : openPanel())}
      >
        <span className={value ? styles.triggerValue : styles.triggerPlaceholder}>
          {formatValue(value) || placeholder}
        </span>
        <Icons.Clock size={13} className={styles.triggerIcon} />
      </button>

      {open && panelPos && (
        <div className={styles.panel} style={{ top: panelPos.top, left: panelPos.left }}>
          <div className={styles.calHead}>
            <button type="button" className={styles.navBtn} onClick={prevMonth} aria-label="上一月">
              <Icons.ChevronRight size={13} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <span className={styles.calTitle}>{viewY} 年 {viewM + 1} 月</span>
            <button type="button" className={styles.navBtn} onClick={nextMonth} aria-label="下一月">
              <Icons.ChevronRight size={13} />
            </button>
          </div>
          <div className={styles.calGrid}>
            {WEEK_HEADS.map((head) => (
              <span key={head} className={styles.calWeekHead}>{head}</span>
            ))}
            {cells.map((cell, index) => (
              <button
                key={index}
                type="button"
                disabled={cell.day === null}
                className={[
                  styles.calCell,
                  cell.day && isSelected(cell.day) ? styles.calCellSelected : '',
                  cell.day && !isSelected(cell.day) && isToday(cell.day) ? styles.calCellToday : '',
                  cell.day ? '' : styles.calCellBlank,
                ].join(' ')}
                onClick={() => cell.day !== null && setSel((prev) => ({ ...prev, y: viewY, m: viewM, d: cell.day as number }))}
              >
                {cell.day ?? ''}
              </button>
            ))}
          </div>
          <div className={styles.timeRow}>
            <div className={styles.timeColHead}>
              <span>时</span>
              <span>分</span>
            </div>
            <div className={styles.timeCols}>
              <div className={styles.timeCol}>
                {Array.from({ length: 24 }, (_, hour) => (
                  <button
                    key={hour}
                    type="button"
                    className={`${styles.timeCell} ${sel.hh === hour ? styles.timeCellActive : ''}`}
                    onClick={() => setSel((prev) => ({ ...prev, hh: hour }))}
                  >
                    {pad(hour)}
                  </button>
                ))}
              </div>
              <div className={styles.timeCol}>
                {Array.from({ length: 60 }, (_, minute) => (
                  <button
                    key={minute}
                    type="button"
                    className={`${styles.timeCell} ${sel.mm === minute ? styles.timeCellActive : ''}`}
                    onClick={() => setSel((prev) => ({ ...prev, mm: minute }))}
                  >
                    {pad(minute)}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className={styles.panelFooter}>
            {clearable && (
              <button type="button" className={styles.footerGhost} onClick={clear}>清除</button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className={styles.footerGhost} onClick={() => {
              const now = new Date();
              setViewY(now.getFullYear());
              setViewM(now.getMonth());
              setSel((prev) => ({ ...prev, y: now.getFullYear(), m: now.getMonth(), d: now.getDate(), hh: now.getHours(), mm: now.getMinutes() }));
            }}>
              现在
            </button>
            <button type="button" className={styles.footerPrimary} onClick={commit}>确定</button>
          </div>
        </div>
      )}
    </div>
  );
}
