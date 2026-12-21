'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icons } from './Icons';
import { apiSourceRoute } from '@/lib/utils';

export interface DependencyRef {
  kind: string;
  id: string;
  name: string;
  detail: string;
  /** kind=api 时的目标接口类型（mock/api-client/db-api/forward） */
  apiType?: string | null;
}

interface DependencyReport {
  referencedBy: DependencyRef[];
  references: DependencyRef[];
}

const KIND_LABEL: Record<string, string> = {
  forward: 'API 编排',
  'scheduled-task': '定时任务',
  official: '正式接口',
  'db-api': 'DB API',
  'database-instance': '数据库实例',
  'redis-instance': 'Redis 实例',
  api: '接口',
};

function refLabel(kind: string): string {
  return KIND_LABEL[kind] || kind;
}

/** 把「来源 · 引用位置 · 固定 v3 · 最新 v4」拆成标签；最新版本号不展示 */
function detailTags(detail: string): Array<{ text: string; version: boolean }> {
  return detail
    .split('·')
    .map((part) => part.trim())
    .filter((part) => part && part !== '未发布版本' && !part.startsWith('最新'))
    .map((text) => ({ text, version: text.startsWith('固定 v') || /^v\d+$/.test(text) }));
}

/** 引用方跳转路由：各功能深链直达对应详情；official 无单条详情页，落到列表 */
function kindRoute(kind: string, id: string, apiType?: string | null): string {
  if (kind === 'api') {
    return apiSourceRoute(apiType || '', id);
  }
  switch (kind) {
    case 'forward':
      return `/api-forward?edit=${encodeURIComponent(id)}`;
    case 'scheduled-task':
      return `/scheduled-tasks?task=${encodeURIComponent(id)}`;
    case 'official':
      return `/official-api/${encodeURIComponent(id)}`;
    case 'db-api':
      return `/db-api?edit=${encodeURIComponent(id)}`;
    case 'database-instance':
    case 'redis-instance':
      return `/database-instances?detail=${encodeURIComponent(id)}`;
    default:
      return '';
  }
}

function RefList({
  refs,
  emptyText,
  onRequestNav,
}: {
  refs: DependencyRef[];
  emptyText: string;
  onRequestNav: (ref: DependencyRef) => void;
}) {
  if (refs.length === 0) {
    return <p className="dep-empty">{emptyText}</p>;
  }
  return (
    <div className="dep-list">
      {refs.map((ref, index) => {
        const route = kindRoute(ref.kind, ref.id, ref.apiType);
        const tags = detailTags(ref.detail);
        const content = (
          <>
            <span className={`dep-kind dep-kind-${ref.kind}`}>{refLabel(ref.kind)}</span>
            <span className="dep-name" title={ref.name}>{ref.name}</span>
            {tags.length > 0 && (
              <span className="dep-tags">
                {tags.map((tag) => (
                  <span key={tag.text} className={tag.version ? 'dep-tag dep-tag-version' : 'dep-tag'}>{tag.text}</span>
                ))}
              </span>
            )}
          </>
        );
        return route ? (
          <button
            key={`${ref.kind}-${ref.id}-${index}`}
            className="dep-item dep-item-link"
            title={`前往${refLabel(ref.kind)}查看`}
            onClick={() => onRequestNav(ref)}
          >
            {content}
          </button>
        ) : (
          <div key={`${ref.kind}-${ref.id}-${index}`} className="dep-item">{content}</div>
        );
      })}
    </div>
  );
}

export default function DependencyPanel({ apiType, apiId }: { apiType: string; apiId: string }) {
  const router = useRouter();
  const [report, setReport] = useState<DependencyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingNav, setPendingNav] = useState<{ route: string; label: string } | null>(null);

  const load = useCallback(async () => {
    if (!apiId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/dependency/${apiType}/${apiId}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data && typeof data === 'object' && 'error' in data ? String(data.error) : '获取依赖关系失败');
      }
      setReport({
        referencedBy: Array.isArray(data.referencedBy) ? data.referencedBy : [],
        references: Array.isArray(data.references) ? data.references : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取依赖关系失败');
    } finally {
      setLoading(false);
    }
  }, [apiType, apiId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRequestNav = (ref: DependencyRef) => {
    const route = kindRoute(ref.kind, ref.id, ref.apiType);
    if (!route) return;
    setPendingNav({ route, label: `${refLabel(ref.kind)}「${ref.name}」` });
  };

  const navigate = (newPage: boolean) => {
    if (!pendingNav) return;
    const { route } = pendingNav;
    setPendingNav(null);
    if (newPage) {
      window.open(route, '_blank', 'noopener');
    } else {
      router.push(route);
    }
  };

  if (!apiId) {
    return <div className="dep-panel"><p className="dep-empty">请先选择接口。</p></div>;
  }

  return (
    <div className="dep-panel">
      <div className="dep-head">
        <div className="dep-headText">
          <strong>依赖关系</strong>
          <span>展示该接口被哪些功能引用，以及它引用了哪些资源。被引用的接口无法删除。</span>
        </div>
        <button className="btn btn-secondary btn-sm" type="button" disabled={loading} onClick={() => void load()}>
          <Icons.Refresh size={13} className={loading ? 'dep-icon-spin' : undefined} />
          刷新
        </button>
      </div>
      {error && <p className="dep-error">{error}</p>}
      {!error && loading && !report && <p className="dep-empty">正在加载依赖关系…</p>}
      {report && (
        <>
          <section className="dep-section">
            <div className="dep-sectionHead">
              <span>被引用（{report.referencedBy.length}）</span>
              <em>以下功能正在使用该接口，删除接口前需先解除这些引用</em>
            </div>
            <RefList refs={report.referencedBy} emptyText="暂无引用方，可以安全删除。" onRequestNav={handleRequestNav} />
          </section>
          <section className="dep-section">
            <div className="dep-sectionHead">
              <span>引用了（{report.references.length}）</span>
              <em>该接口运行时依赖的资源</em>
            </div>
            <RefList refs={report.references} emptyText="该接口没有引用其他资源。" onRequestNav={handleRequestNav} />
          </section>
        </>
      )}

      {pendingNav && (
        <div className="dep-nav-overlay" onClick={() => setPendingNav(null)}>
          <div className="dep-nav-dialog" onClick={(event) => event.stopPropagation()}>
            <strong>是否在新页面打开？</strong>
            <p>即将前往 {pendingNav.label}</p>
            <div className="dep-nav-actions">
              <button className="btn btn-ghost" type="button" onClick={() => setPendingNav(null)}>
                取消
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => navigate(false)}>
                当前页打开
              </button>
              <button className="btn btn-primary" type="button" onClick={() => navigate(true)}>
                新页面打开
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
