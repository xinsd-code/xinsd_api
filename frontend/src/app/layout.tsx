import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import PageHelpButton from '@/components/PageHelpButton';
import { PageHelpProvider } from '@/components/PageHelpContext';
import Sidebar from "@/components/Sidebar";
import AuthInit from "@/components/AuthInit";
import UnsavedNavigationGate from "@/components/UnsavedNavigationGate";

export const metadata: Metadata = {
  title: "API Forge · 研发工作台",
  description: "接口配置、数据查询、编排与调度工作台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        <a href="#main-content" className="skip-link">跳至主要内容</a>
        <AuthInit>
          <PageHelpProvider>
            <UnsavedNavigationGate />
            <div className="app-layout">
              <header className="app-header">
                <Link href="/" className="app-brand" aria-label="API Forge 首页">
                  <span className="app-brand-mark" aria-hidden="true">/</span>
                  <span className="app-title">API Forge</span>
                </Link>
                <span className="app-context">研发工作台</span>
                <PageHelpButton />
              </header>
              <div className="app-body">
                <Sidebar />
                <main id="main-content" tabIndex={-1} className="app-main">
                  {children}
                </main>
              </div>
            </div>
          </PageHelpProvider>
        </AuthInit>
      </body>
    </html>
  );
}
