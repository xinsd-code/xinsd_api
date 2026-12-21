'use client';

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type PageSnapshot = {
  page: string;
  subject: string;
  error: string;
  datasourceId?: string;
  fields: Record<string, string>;
};
export type PageEditor = {
  snapshot: PageSnapshot;
  revision: string;
  apply: (changes: Record<string, string>) => void;
};
const HelpContext = createContext<{
  getEditor: () => PageEditor | null;
  registerEditor: (current: PageEditor | null) => () => void;
  getDiagnosis: () => string;
  setDiagnosis: (message: string) => void;
  open: () => void;
  close: () => void;
  visible: boolean;
} | null>(null);

export function PageHelpProvider({ children }: { children: ReactNode }) {
  const editor = useRef<PageEditor | null>(null);
  const diagnosis = useRef('');
  const [visible, setVisible] = useState(false);
  const registerEditor = useCallback((current: PageEditor | null) => {
    editor.current = current;
    return () => { if (editor.current === current) editor.current = null; };
  }, []);
  const setDiagnosis = useCallback((message: string) => { diagnosis.current = message; }, []);
  return <HelpContext.Provider value={{
    getEditor: () => editor.current, registerEditor,
    getDiagnosis: () => diagnosis.current, setDiagnosis,
    visible, open: () => setVisible(true), close: () => setVisible(false),
  }}>{children}</HelpContext.Provider>;
}

export function usePageHelp() { return useContext(HelpContext); }

// 在页面完成渲染后登记草稿。迟到的回复只能应用到登记时的版本。
export function usePageEditor(current: PageEditor | null) {
  const register = usePageHelp()?.registerEditor;
  useLayoutEffect(() => register?.(current), [register, current]);
}
