'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { usePageHelp } from './PageHelpContext';
import { navigationLabel } from './Sidebar';
import PlatformHelpChat from './PlatformHelpChat';
import styles from '@/app/platform-help/page.module.css';

export default function PageHelpButton() {
  const state = usePageHelp();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (state?.visible && !dialog.current?.open) dialog.current?.showModal();
    else if (!state?.visible && dialog.current?.open) dialog.current.close();
  }, [state?.visible]);
  if (pathname === '/platform-help') return null;
  return <>
    <button className="platform-help-link" onClick={() => state?.open()}>平台问答</button>
    <dialog className={styles.dialog} ref={dialog} aria-label="当前页面问答" onClose={() => state?.close()}>
      <PlatformHelpChat key={pathname} page={navigationLabel(pathname)} close={state?.close} />
    </dialog>
  </>;
}
