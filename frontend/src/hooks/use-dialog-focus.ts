'use client';

import { useEffect, useRef, type RefObject } from 'react';

const dialogLayers: symbol[] = [];
const focusableSelector = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Keep keyboard focus in the active dialog, and return it to its trigger on close. */
export function useDialogFocus(open: boolean, onClose: () => void, locked = false, returnFocusRef?: RefObject<HTMLElement | null>) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const lockedRef = useRef(locked);
  useEffect(() => {
    closeRef.current = onClose;
    lockedRef.current = locked;
  }, [onClose, locked]);

  useEffect(() => {
    if (!open) return;
    const layer = Symbol('dialog');
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const returnTarget = returnFocusRef?.current ?? previous;
    dialogLayers.push(layer);
    const visibleControls = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
      .filter((element) => element.getClientRects().length > 0);
    const initial = ref.current?.querySelector<HTMLElement>('[data-dialog-autofocus]') ?? visibleControls()[0] ?? ref.current;
    initial?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (dialogLayers.at(-1) !== layer || (event.target instanceof Element && event.target.closest('dialog[open]'))) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!lockedRef.current) closeRef.current();
      } else if (event.key === 'Tab') {
        const controls = visibleControls();
        const first = controls[0];
        const last = controls.at(-1);
        if (!first || !last) {
          event.preventDefault();
          ref.current?.focus();
        } else if (event.shiftKey && (document.activeElement === first || !ref.current?.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !ref.current?.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      const index = dialogLayers.indexOf(layer);
      if (index >= 0) dialogLayers.splice(index, 1);
      if (returnTarget?.isConnected) returnTarget.focus();
    };
  }, [open, returnFocusRef]);

  return ref;
}
