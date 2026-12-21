'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icons } from '@/components/Icons';
import { OfficialCallStats } from '@/lib/types';
import QpsChart from '../official-api/[id]/QpsChart';
import CallTrendChart from '../official-api/[id]/CallTrendChart';
import drawer from '../official-api/[id]/detail.module.css';
import styles from './page.module.css';

interface LiveCounts {
  counts: Record<string, number>;
  qpsPeaks: Record<string, number>;
  sources: Record<string, string>;
}

interface ProjectApiWindow extends LiveCounts {
  officialApiId: string;
  name: string;
  method: string;
  externalPath: string;
  enabled: boolean;
}

interface ProjectWindows {
  projectId: string;
  projectName: string;
  total: LiveCounts;
  apis: ProjectApiWindow[];
}

const WINDOW_ROWS: Array<[string, string]> = [
  ['minute', '近 1 分钟'],
  ['hour', '近 1 小时'],
  ['day', '近 24 小时'],
  ['week', '近 7 天'],
  ['month', '近 30 天'],
  ['year', '近 365 天'],
];

function WindowTable({ live }: { live: LiveCounts | null }) {
  return (
    <table className={drawer.windowTable}>
      <thead>
        <tr>
          <th>时间窗</th>
          <th>调用量</th>
          <th>峰值 QPS</th>
        </tr>
      </thead>
      <tbody>
        {WINDOW_ROWS.map(([key, label]) => (
          <tr key={key}>
            <td>
              {label}
              {live?.sources?.[key] === 'live' && (
                <span className={drawer.liveChip} title="来自进程内实时计数，不受日志写入延迟影响">实时</span>
              )}
            </td>
            <td><b>{live ? (live.counts[key] ?? 0).toLocaleString() : '—'}</b></td>
            <td><b>{live ? (live.qpsPeaks[key] ?? 0).toLocaleString() : '—'}</b></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 调用统计面板：滚动窗口概览 + QPS 峰值趋势 + 调用量趋势 + 质量指标。
 * officialApiId 为空表示全部接口合计；选了项目应用时改为该项目合计，并列出每个接口。
 * 时间维度筛选在各图表内部（维度切换 + 自定义起止），与滚动窗口的六个时间窗一致。
 */
export default function StatsPanel({ officialApiId, projectAppId }: { officialApiId: string; projectAppId: string }) {
  const [live, setLive] = useState<LiveCounts | null>(null);
  const [projectWindows, setProjectWindows] = useState<ProjectWindows | null>(null);
  const [stats, setStats] = useState<OfficialCallStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const reqSeqRef = useRef(0);

  const loadStats = useCallback(async () => {
    const requestId = ++reqSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const statsQuery = new URLSearchParams({ from: new Date(Date.now() - 7 * 86_400_000).toISOString() });
      if (officialApiId) statsQuery.set('officialApiId', officialApiId);
      if (projectAppId) statsQuery.set('projectAppId', projectAppId);
      const requests: Promise<Response>[] = [
        fetch(`/api/official-call-logs/stats?${statsQuery.toString()}`),
      ];
      if (projectAppId && !officialApiId) {
        requests.unshift(fetch(`/api/official-call-logs/project-windows?projectAppId=${encodeURIComponent(projectAppId)}`));
      } else {
        const liveQuery = new URLSearchParams();
        if (officialApiId) liveQuery.set('officialApiId', officialApiId);
        if (projectAppId) liveQuery.set('projectAppId', projectAppId);
        requests.unshift(fetch(`/api/official-call-logs/live-counts?${liveQuery.toString()}`));
      }
      if (projectAppId && officialApiId) {
        requests.push(fetch(`/api/official-call-logs/project-windows?projectAppId=${encodeURIComponent(projectAppId)}`));
      }
      const responses = await Promise.all(requests);
      const bodies = await Promise.all(responses.map((res) => res.json().catch(() => null)));
      if (requestId !== reqSeqRef.current) return;
      const failed = responses.findIndex((res) => !res.ok);
      if (failed >= 0) {
        const body = bodies[failed];
        const message = body && typeof body === 'object' && 'error' in body && String(body.error);
        throw new Error(message || '获取调用统计失败');
      }
      if (projectAppId && !officialApiId) {
        const projectBody = bodies[0] as ProjectWindows;
        setProjectWindows(projectBody);
        setLive(projectBody.total);
        setStats(bodies[1] as OfficialCallStats);
      } else if (projectAppId && officialApiId) {
        setLive(bodies[0] as LiveCounts);
        setStats(bodies[1] as OfficialCallStats);
        setProjectWindows(bodies[2] as ProjectWindows);
      } else {
        setProjectWindows(null);
        setLive(bodies[0] as LiveCounts);
        setStats(bodies[1] as OfficialCallStats);
      }
    } catch (err) {
      if (requestId !== reqSeqRef.current) return;
      setError(err instanceof Error ? err.message : '获取调用统计失败');
    } finally {
      if (requestId === reqSeqRef.current) setLoading(false);
    }
  }, [officialApiId, projectAppId]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const projectName = projectWindows?.projectName || '当前项目';
  const scopeLabel = projectAppId
    ? `使用项目「${projectName}」的密钥${officialApiId ? '调用所选接口' : '发起的调用'}`
    : officialApiId ? '所选接口的全部调用' : '全部接口合计';

  const refreshAll = useCallback(() => {
    void loadStats();
    setRefreshKey((key) => key + 1);
  }, [loadStats]);

  return (
    // officialDetailRoot 只承载 mc-* 图表变量注入（见 detail.module.css），追踪页复用以免图表变量缺失
    <div className={drawer.officialDetailRoot} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 错误说明由页面顶部的 ES 状态横幅统一承担，这里只渲染友好空态，避免同一错误重复出现 */}
      {error && (
        <div className={styles.statsUnavailable}>
          <Icons.Monitor size={40} strokeWidth={1.2} />
          <p className={styles.statsUnavailableTitle}>调用统计数据暂不可用</p>
          <p className={styles.statsUnavailableHint}>{error}；调用日志存储恢复后，统计数据将自动恢复。</p>
        </div>
      )}

      {!error && (
      <>
      <section className={drawer.panel}>
        <div className={drawer.panelHead}>
          <div>
            <div className={drawer.panelTitle}>滚动窗口概览</div>
            <div className={drawer.panelHint}>
              调用量为窗口内总请求数；峰值 QPS 为窗口内最大每秒请求数（当前统计口径：{scopeLabel}）
            </div>
          </div>
          <button className={drawer.ghostBtn} disabled={loading} onClick={refreshAll}>
            <Icons.Refresh size={13} />
            刷新
          </button>
        </div>
        <WindowTable live={live} />
      </section>

      {projectAppId && officialApiId && projectWindows && (
        <section className={drawer.panel}>
          <div className={drawer.panelHead}>
            <div>
              <div className={drawer.panelTitle}>项目合计</div>
              <div className={drawer.panelHint}>使用「{projectWindows.projectName}」的 api-forge-key 发起的全部调用，时间窗与上面一致</div>
            </div>
          </div>
          <WindowTable live={projectWindows.total} />
        </section>
      )}

      {projectAppId && (
        <section className={drawer.panel}>
          <div className={drawer.panelHead}>
            <div>
              <div className={drawer.panelTitle}>项目内各接口</div>
              <div className={drawer.panelHint}>每个正式接口只统计使用该项目密钥的调用，时间窗与合计相同</div>
            </div>
          </div>
          {!projectWindows ? (
            <div className={drawer.chartState}>正在加载…</div>
          ) : projectWindows.apis.length === 0 ? (
            <div className={drawer.chartState}>该项目还没有绑定正式接口</div>
          ) : (
            <div className={styles.apiWindows}>
              {projectWindows.apis.map((api) => (
                <div key={api.officialApiId}>
                  <div className={styles.apiWindowHead}>
                    <span className={`method-badge method-${api.method.toLowerCase()}`}>{api.method}</span>
                    <strong>{api.name}</strong>
                    {!api.enabled && <span className={styles.apiWindowMeta}>已下架</span>}
                    <span className={styles.apiWindowMeta}>{api.externalPath}</span>
                  </div>
                  <WindowTable live={api} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <QpsChart officialApiId={officialApiId || undefined} projectAppId={projectAppId || undefined} refreshKey={refreshKey} />

      <CallTrendChart officialApiId={officialApiId || undefined} projectAppId={projectAppId || undefined} refreshKey={refreshKey} />

      <section className={drawer.panel}>
        <div className={drawer.panelHead}>
          <div>
            <div className={drawer.panelTitle}>质量指标</div>
            <div className={drawer.panelHint}>近 7 天 · {scopeLabel}</div>
          </div>
        </div>
        {!stats ? (
          <div className={drawer.chartState}>正在加载…</div>
        ) : (
          <div className={drawer.metricGrid}>
            <div><span>调用量</span><strong>{Number(stats.total).toLocaleString()}</strong></div>
            <div>
              <span>失败数</span>
              <strong className={Number(stats.failures) > 0 ? drawer.textDanger : ''}>
                {String(stats.failures)}<small>（{String(stats.failureRate)}%）</small>
              </strong>
            </div>
            <div><span>每分钟峰值</span><strong>{String(stats.peakPerMinute)}</strong></div>
            <div><span>平均耗时</span><strong>{stats.avgMs == null ? '-' : <>{String(stats.avgMs)}<small> ms</small></>}</strong></div>
            <div><span>P95 耗时</span><strong>{stats.p95Ms == null ? '-' : <>{String(stats.p95Ms)}<small> ms</small></>}</strong></div>
            <div><span>P99 耗时</span><strong>{stats.p99Ms == null ? '-' : <>{String(stats.p99Ms)}<small> ms</small></>}</strong></div>
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
