'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Icons } from './Icons';

const navGroups = [
  {
    id: 'development',
    name: '接口开发',
    items: [
      { name: 'Mock 接口', path: '/', icon: Icons.Server },
      { name: 'API 接入', path: '/api-client', icon: Icons.Zap },
      { name: 'DB API', path: '/db-api', icon: Icons.Database },
      { name: 'API 编排', path: '/api-forward', icon: Icons.Refresh },
    ],
  },
  {
    id: 'data',
    name: '数据服务',
    items: [
      { name: '自然语言取数', path: '/nl2data', icon: Icons.MessageSquare },
      { name: '查询模板与指标', path: '/query-library', icon: Icons.Layers },
    ],
  },
  {
    id: 'publishing',
    name: '发布管理',
    items: [
      { name: '正式接口', path: '/official-api', icon: Icons.Globe },
      { name: '项目应用', path: '/project-apps', icon: Icons.Box },
    ],
  },
  {
    id: 'operations',
    name: '运行与质量',
    items: [
      { name: '自动化测试', path: '/test-center', icon: Icons.Check },
      { name: '调用追踪', path: '/official-trace', icon: Icons.Activity },
      { name: '定时任务', path: '/scheduled-tasks', icon: Icons.Clock },
      { name: '审计日志', path: '/audit-log', icon: Icons.Shield },
      { name: 'Webhook 通知', path: '/webhooks', icon: Icons.Bell },
    ],
  },
  {
    id: 'resources',
    name: '资源配置',
    items: [
      { name: '数据库实例', path: '/database-instances', icon: Icons.Database },
      { name: 'Agent 接入', path: '/agent-access', icon: Icons.Box },
      { name: '模型管理', path: '/model-management', icon: Icons.Layers },
    ],
  },
];

export function navigationLabel(pathname: string) {
  if (pathname.startsWith('/db-api-editor/')) return 'DB API 编辑器';
  if (pathname === '/database-instances/metrics') return '数据库实例 · 语义配置';
  if (pathname.startsWith('/official-api/')) return '正式接口详情';
  return navGroups.flatMap(group => group.items).find(item => pathname === item.path || pathname.startsWith(item.path + '/'))?.name || pathname;
}

export default function Sidebar() {
  const pathname = usePathname();
  const activeLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    activeLink.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  const renderGroup = (group: typeof navGroups[number]) => (
    <section className="sidebar-group" key={group.id} aria-labelledby={`nav-${group.id}`}>
      <h2 className="sidebar-label" id={`nav-${group.id}`}>{group.name}</h2>
      <div className="sidebar-nav">
        {group.items.map((item) => {
          const isActive = pathname === item.path || pathname.startsWith(item.path + '/')
            || (item.path === '/db-api' && pathname.startsWith('/db-api-editor/'));
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              ref={isActive ? activeLink : undefined}
              href={item.path}
              className={`sidebar-link ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="sidebar-link-icon" aria-hidden="true"><Icon size={18} /></span>
              <span className="sidebar-link-text">{item.name}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );

  return (
    <nav className="app-sidebar" aria-label="工作台导航">
      <div className="sidebar-groups">
        {navGroups.filter((group) => group.id !== 'resources').map(renderGroup)}
      </div>
      <div className="sidebar-bottom">
        {navGroups.filter((group) => group.id === 'resources').map(renderGroup)}
      </div>
    </nav>
  );
}
