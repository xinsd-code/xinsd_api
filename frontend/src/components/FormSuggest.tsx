'use client';

import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

type FormSuggestProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'list' | 'onChange' | 'value'> & {
  value: string;
  options: string[];
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

export default function FormSuggest({
  value,
  options,
  onChange,
  className,
  style,
  id,
  disabled,
  placeholder,
  ...rest
}: FormSuggestProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const listId = `${inputId}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const visible = useMemo(() => {
    const query = value.trim().toLowerCase();
    return options.filter((option) => option.toLowerCase().includes(query));
  }, [options, value]);

  const [previousInput, setPreviousInput] = useState({ value, open });
  if (previousInput.value !== value || previousInput.open !== open) {
    setPreviousInput({ value, open });
    setActiveIndex(0);
  }

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = inputRef.current?.getBoundingClientRect();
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
      if (inputRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('mousedown', closeOnPointer);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', closeOnPointer);
    };
  }, [open]);

  const emit = (next: string) => {
    onChange({ target: { value: next } } as ChangeEvent<HTMLInputElement>);
  };

  const choose = (option: string) => {
    emit(option);
    setOpen(false);
    inputRef.current?.focus();
  };

  const moveActive = (delta: number) => {
    if (visible.length === 0) return;
    setActiveIndex((index) => {
      const next = (index + delta + visible.length) % visible.length;
      window.setTimeout(() => {
        menuRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
      }, 0);
      return next;
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) setOpen(true);
      else moveActive(1);
    } else if (event.key === 'ArrowUp' && open) {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === 'Enter' && open) {
      const option = visible[activeIndex];
      if (option) {
        event.preventDefault();
        choose(option);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const showMenu = open && !disabled && visible.length > 0;

  return (
    <>
      <input
        {...rest}
        ref={inputRef}
        id={inputId}
        type="text"
        className={className}
        style={style}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showMenu}
        aria-controls={listId}
        onChange={(event) => {
          emit(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (options.length > 0) setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {showMenu && createPortal(
        <div
          ref={menuRef}
          className="form-select-menu"
          style={menuStyle}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div id={listId} role="listbox">
            {visible.map((option, index) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={option === value}
                className={index === activeIndex ? 'is-active' : undefined}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(option)}
              >
                <span>{option}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
