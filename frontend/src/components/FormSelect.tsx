'use client';

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FocusEventHandler,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';

type OptionItem = {
  value: string;
  label: string;
  disabled: boolean;
  group: string;
};

type OptionTooltip = {
  text: string;
  top: number;
  left: number;
  transform?: string;
};

type FormSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children' | 'multiple' | 'size'> & {
  children?: ReactNode;
  /** 强制开启/关闭搜索筛选；缺省时选项超过 12 个自动开启 */
  searchable?: boolean;
};

function nodeText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return '';
}

function readOptions(children: ReactNode, group = ''): OptionItem[] {
  const items: OptionItem[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; label?: string }>(child)) return;
    if (child.type === Fragment) {
      items.push(...readOptions(child.props.children, group));
      return;
    }
    if (child.type === 'optgroup') {
      items.push(...readOptions(child.props.children, child.props.label || ''));
      return;
    }
    if (child.type !== 'option') return;
    const label = nodeText(child.props.children).trim();
    const value = child.props.value == null ? label : String(child.props.value);
    items.push({ value, label: label || value, disabled: Boolean(child.props.disabled), group });
  });
  return items;
}

export default function FormSelect({
  children,
  className,
  style,
  value,
  defaultValue,
  disabled,
  name,
  id,
  searchable: searchableProp,
  onChange,
  onBlur,
  'aria-label': ariaLabel,
}: FormSelectProps) {
  const generatedId = useId();
  const buttonId = id || generatedId;
  const listId = `${buttonId}-list`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const options = useMemo(() => readOptions(children), [children]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const [uncontrolled, setUncontrolled] = useState(defaultValue == null ? '' : String(defaultValue));
  const [optionTooltip, setOptionTooltip] = useState<OptionTooltip | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const current = value == null ? uncontrolled : String(value);
  const selected = options.find((option) => option.value === current);
  const searchable = searchableProp ?? options.length > 12;
  const visible = options.filter((option) => {
    const text = `${option.label} ${option.group}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  });

  const clearOptionHover = useCallback(() => {
    if (hoverTimerRef.current != null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setOptionTooltip(null);
  }, []);

  const closeMenu = useCallback(() => {
    setOpen(false);
    setQuery('');
    clearOptionHover();
  }, [clearOptionHover]);

  const openMenu = () => {
    setQuery('');
    setActiveIndex(Math.max(0, options.findIndex((option) => option.value === current)));
    setOpen(true);
  };

  // 选项文本被截断时，悬停 1 秒展示完整内容
  const scheduleOptionTooltip = (element: HTMLElement, option: OptionItem) => {
    if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
    setOptionTooltip(null);
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      const labelSpan = element.querySelector('span');
      if (!labelSpan || labelSpan.scrollWidth <= labelSpan.clientWidth) return;
      const rect = element.getBoundingClientRect();
      const below = rect.bottom + 6;
      const openAbove = below + 96 > window.innerHeight && rect.top > 96;
      setOptionTooltip({
        text: option.label,
        left: rect.left,
        top: openAbove ? rect.top - 6 : below,
        transform: openAbove ? 'translateY(-100%)' : undefined,
      });
    }, 1000);
  };

  useEffect(() => () => {
    if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(160, Math.min(320, (openUp ? spaceAbove : spaceBelow) - 16));
      setMenuStyle({
        position: 'fixed',
        left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
        width: rect.width,
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        transform: openUp ? 'translateY(-100%)' : undefined,
        maxHeight,
        // 编排工作区是 z-index 9999 的全屏层叠上下文，菜单 portal 在 body 上必须高于它
        zIndex: 10000,
      });
    };
    place();
    const closeOnPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('mousedown', closeOnPointer);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', closeOnPointer);
    };
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      (searchable ? searchRef.current : menuRef.current)?.focus();
      menuRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, searchable]);

  const choose = (option: OptionItem) => {
    if (option.disabled) return;
    if (option.value !== current) {
      if (value == null) setUncontrolled(option.value);
      onChange?.({ target: { value: option.value, name } } as ChangeEvent<HTMLSelectElement>);
    }
    closeMenu();
    buttonRef.current?.focus();
  };

  const moveActive = (delta: number) => {
    if (visible.length === 0) return;
    setActiveIndex((index) => {
      let next = index;
      for (let step = 0; step < visible.length; step += 1) {
        next = (next + delta + visible.length) % visible.length;
        if (!visible[next]?.disabled) {
          window.setTimeout(() => {
            menuRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
          }, 0);
          return next;
        }
      }
      return index;
    });
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = visible[activeIndex];
      if (option) choose(option);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      buttonRef.current?.focus();
    }
  };

  return (
    <>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        className={`form-select is-custom${open ? ' is-open' : ''}${className ? ` ${className.replace(/\bform-select\b/g, '').trim()}` : ''}`}
        style={style}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onBlur={onBlur as unknown as FocusEventHandler<HTMLButtonElement>}
        onClick={() => {
          if (!disabled) {
            if (open) closeMenu();
            else openMenu();
          }
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!open) openMenu();
          }
        }}
      >
        <span className={selected && selected.value ? undefined : 'is-placeholder'}>{selected?.label || '请选择'}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="form-select-menu"
          style={menuStyle}
          tabIndex={-1}
          onKeyDown={onMenuKeyDown}
          onScroll={clearOptionHover}
        >
          {searchable && (
            <input
              ref={searchRef}
              className="form-select-search"
              value={query}
              placeholder="搜索"
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
                clearOptionHover();
              }}
              onKeyDown={onMenuKeyDown}
            />
          )}
          <div id={listId} role="listbox" aria-labelledby={buttonId}>
            {visible.length === 0 && <div className="form-select-empty">没有匹配项</div>}
            {visible.map((option, index) => {
              const showGroup = option.group && option.group !== (visible[index - 1]?.group ?? '');
              const selectedOption = option.value === current;
              return (
                <Fragment key={`${option.group}-${option.value}-${index}`}>
                  {showGroup && <div className="form-select-group">{option.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedOption}
                    className={index === activeIndex ? 'is-active' : undefined}
                    disabled={option.disabled}
                    onMouseEnter={(event) => {
                      setActiveIndex(index);
                      scheduleOptionTooltip(event.currentTarget, option);
                    }}
                    onMouseLeave={clearOptionHover}
                    onClick={() => choose(option)}
                  >
                    <span>{option.label}</span>
                    {selectedOption && (
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 12.5l4.2 4.2L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
      {open && optionTooltip && createPortal(
        <div
          className="form-select-tooltip"
          style={{ position: 'fixed', top: optionTooltip.top, left: optionTooltip.left, transform: optionTooltip.transform }}
          role="tooltip"
        >
          {optionTooltip.text}
        </div>,
        document.body,
      )}
    </>
  );
}
