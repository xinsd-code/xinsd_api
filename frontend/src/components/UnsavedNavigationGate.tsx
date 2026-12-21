'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getNavigationGuards } from '@/hooks/use-unsaved-changes-guard';

/**
 * 全局链接点击门：当前页通过 useUnsavedChangesGuard 报告有未保存修改时，
 * 拦截站内 <a> 链接（侧边栏等 Next Link 点击既不触发 popstate 也不触发 beforeunload），
 * 交给页面自己的未保存确认框处理；确认后再以 router.push 完成跳转。
 * 捕获阶段 preventDefault：Next Link 检测到 defaultPrevented 会放弃本次导航。
 */
export default function UnsavedNavigationGate() {
  const router = useRouter();

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target instanceof Element ? event.target : null;
      const anchor = target?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash === window.location.hash
      ) {
        return;
      }

      const guard = getNavigationGuards().find((entry) => entry.isBlocked());
      if (!guard) return;

      event.preventDefault();
      event.stopPropagation();
      guard.confirmNavigation(href, () => {
        router.push(`${url.pathname}${url.search}${url.hash}`);
      });
    };

    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [router]);

  return null;
}
