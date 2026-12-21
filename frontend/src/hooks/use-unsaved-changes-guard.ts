'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface UseUnsavedChangesGuardOptions {
  enabled?: boolean;
  isDirty: boolean;
  onSave?: () => Promise<boolean> | boolean;
}

type PendingAction = (() => void | Promise<void>) | null;

export interface NavigationGuardEntry {
  /** 当前是否存在未保存修改（enabled && isDirty），供全局链接点击门判断是否拦截 */
  isBlocked: () => boolean;
  confirmNavigation: (href: string, action: () => void | Promise<void>) => void;
}

// 全局守卫注册表：侧边栏等 SPA <Link> 跳转不触发 popstate/beforeunload，
// 由布局层 UnsavedNavigationGate 在捕获阶段拦截 <a> 点击后经注册表转交页面守卫弹框
const navigationGuardEntries = new Set<NavigationGuardEntry>();

export function getNavigationGuards(): NavigationGuardEntry[] {
  return Array.from(navigationGuardEntries);
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function isDescendantNavigation(currentUrl: URL, nextUrl: URL): boolean {
  const currentPath = normalizePathname(currentUrl.pathname);
  const nextPath = normalizePathname(nextUrl.pathname);

  if (currentPath === '/' || nextPath === currentPath) {
    return false;
  }

  return nextPath.startsWith(`${currentPath}/`);
}

export function useUnsavedChangesGuard({
  enabled = true,
  isDirty,
  onSave,
}: UseUnsavedChangesGuardOptions) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingActionRef = useRef<PendingAction>(null);
  const isDirtyRef = useRef(isDirty);
  const enabledRef = useRef(enabled);
  const onSaveRef = useRef(onSave);
  const bypassPopstateRef = useRef(false);
  const guardStateActiveRef = useRef(false);
  const releasePromiseRef = useRef<Promise<void> | null>(null);
  const finishReleaseRef = useRef<((event: PopStateEvent) => void) | null>(null);
  const leavingRef = useRef(false);
  const suppressBeforeUnloadRef = useRef(false);
  const suppressBeforeUnloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isDirtyRef.current = isDirty;
    enabledRef.current = enabled;
    onSaveRef.current = onSave;
  }, [enabled, isDirty, onSave]);

  useEffect(() => {
    // 「保存后离开」进行中不清 pendingAction：保存成功可能先把脏状态复位
    // （如编辑器关闭使 enabled 变 false），跳转动作须等保存流程自己执行
    if (saving) return;
    if (dialogOpen && !(enabled && isDirty)) {
      pendingActionRef.current = null;
      setDialogOpen(false);
    }
  }, [dialogOpen, enabled, isDirty, saving]);

  // history.back 是异步的。保存更新 URL 或执行下一次导航前，先等副本撤回，
  // 并隐藏这次内部 popstate，避免页面把它当成用户返回而恢复旧表单。
  const releaseHistory = useCallback((): Promise<void> => {
    if (releasePromiseRef.current) return releasePromiseRef.current;
    if (!guardStateActiveRef.current) return Promise.resolve();
    guardStateActiveRef.current = false;
    leavingRef.current = true;
    if (!window.history.state?.__unsavedChangesGuard) return Promise.resolve();
    releasePromiseRef.current = new Promise<void>((resolve) => {
      const finishRelease = (event: PopStateEvent) => {
        event.stopImmediatePropagation();
        window.removeEventListener('popstate', finishRelease, true);
        finishReleaseRef.current = null;
        releasePromiseRef.current = null;
        resolve();
      };
      finishReleaseRef.current = finishRelease;
      window.addEventListener('popstate', finishRelease, true);
      window.history.back();
    });
    return releasePromiseRef.current;
  }, []);

  const runPendingAction = useCallback(async () => {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    if (!action) return;
    await releaseHistory();
    await action();
  }, [releaseHistory]);

  const closeDialog = useCallback(() => {
    if (saving) return;
    pendingActionRef.current = null;
    setDialogOpen(false);
  }, [saving]);

  const confirmAction = useCallback((action: () => void | Promise<void>) => {
    if (!(enabledRef.current && isDirtyRef.current)) {
      void releaseHistory().then(action);
      return;
    }

    pendingActionRef.current = action;
    setDialogOpen(true);
  }, [releaseHistory]);

  const confirmNavigation = useCallback((href: string, action: () => void | Promise<void>) => {
    const currentUrl = new URL(window.location.href);
    const nextUrl = new URL(href, currentUrl.href);

    if (nextUrl.origin === currentUrl.origin && isDescendantNavigation(currentUrl, nextUrl)) {
      suppressBeforeUnloadRef.current = true;
      if (suppressBeforeUnloadTimerRef.current !== null) {
        window.clearTimeout(suppressBeforeUnloadTimerRef.current);
      }
      suppressBeforeUnloadTimerRef.current = window.setTimeout(() => {
        suppressBeforeUnloadRef.current = false;
        suppressBeforeUnloadTimerRef.current = null;
      }, 1200);
      void releaseHistory().then(action);
      return;
    }

    confirmAction(action);
  }, [confirmAction, releaseHistory]);

  // 挂载期间把本页守卫挂进全局注册表，供 UnsavedNavigationGate 拦截链接点击
  useEffect(() => {
    const entry: NavigationGuardEntry = {
      isBlocked: () => Boolean(enabledRef.current && isDirtyRef.current),
      confirmNavigation,
    };
    navigationGuardEntries.add(entry);
    return () => {
      navigationGuardEntries.delete(entry);
    };
  }, [confirmNavigation]);

  const handleDiscard = useCallback(async () => {
    setDialogOpen(false);
    suppressBeforeUnloadRef.current = true;
    if (suppressBeforeUnloadTimerRef.current !== null) {
      window.clearTimeout(suppressBeforeUnloadTimerRef.current);
    }
    suppressBeforeUnloadTimerRef.current = window.setTimeout(() => {
      suppressBeforeUnloadRef.current = false;
      suppressBeforeUnloadTimerRef.current = null;
    }, 1200);
    await runPendingAction();
  }, [runPendingAction]);

  const handleSaveAndContinue = useCallback(async () => {
    if (!onSaveRef.current) {
      setDialogOpen(false);
      suppressBeforeUnloadRef.current = true;
      if (suppressBeforeUnloadTimerRef.current !== null) {
        window.clearTimeout(suppressBeforeUnloadTimerRef.current);
      }
      suppressBeforeUnloadTimerRef.current = window.setTimeout(() => {
        suppressBeforeUnloadRef.current = false;
        suppressBeforeUnloadTimerRef.current = null;
      }, 1200);
      await runPendingAction();
      return;
    }

    setSaving(true);
    try {
      const saved = await onSaveRef.current();
      if (!saved) {
        return;
      }
      setDialogOpen(false);
      suppressBeforeUnloadRef.current = true;
      if (suppressBeforeUnloadTimerRef.current !== null) {
        window.clearTimeout(suppressBeforeUnloadTimerRef.current);
      }
      suppressBeforeUnloadTimerRef.current = window.setTimeout(() => {
        suppressBeforeUnloadRef.current = false;
        suppressBeforeUnloadTimerRef.current = null;
      }, 1200);
      await runPendingAction();
    } finally {
      setSaving(false);
    }
  }, [runPendingAction]);

  useEffect(() => {
    if (!(enabled && isDirty)) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (suppressBeforeUnloadRef.current) {
        return;
      }
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [enabled, isDirty]);

  useEffect(() => {
    if (!(enabled && isDirty)) {
      return;
    }

    if (!guardStateActiveRef.current) {
      leavingRef.current = false;
      // 上一轮保存撤副本时监听器已经卸掉，当时设下的跳过标志没人消费，进入新的脏周期必须清掉。
      bypassPopstateRef.current = false;
      window.history.pushState({ __unsavedChangesGuard: true }, '', window.location.href);
      guardStateActiveRef.current = true;
    }
  }, [enabled, isDirty]);

  // 始终在页面的 URL 恢复监听器之前注册，不能等变脏后再注册。
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (releasePromiseRef.current) {
        // popstate 的目标是 window；先注册的页面监听器可能早于临时监听器执行。
        finishReleaseRef.current?.(event);
        return;
      }
      if (!(enabledRef.current && isDirtyRef.current)) return;
      if (bypassPopstateRef.current) {
        bypassPopstateRef.current = false;
        return;
      }

      event.stopImmediatePropagation();
      window.history.pushState({ __unsavedChangesGuard: true }, '', window.location.href);
      pendingActionRef.current = () => {
        // runPendingAction 已撤回守卫副本，继续返回进入本页之前的条目。
        leavingRef.current = true;
        guardStateActiveRef.current = false;
        bypassPopstateRef.current = true;
        window.history.back();
      };
      setDialogOpen(true);
    };

    window.addEventListener('popstate', handlePopState, true);
    return () => window.removeEventListener('popstate', handlePopState, true);
  }, []);

  useEffect(() => {
    if ((enabled && isDirty) || !guardStateActiveRef.current || leavingRef.current) {
      return;
    }
    void releaseHistory();
  }, [enabled, isDirty, releaseHistory]);

  useEffect(() => () => {
    if (suppressBeforeUnloadTimerRef.current !== null) {
      window.clearTimeout(suppressBeforeUnloadTimerRef.current);
    }
  }, []);

  return {
    dialogOpen,
    saving,
    confirmAction,
    confirmNavigation,
    closeDialog,
    handleDiscard,
    handleSaveAndContinue,
    releaseHistory,
  };
}
