'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icons } from '@/components/Icons';
import FormSelect from '@/components/FormSelect';
import { OfficialApiSummary, OfficialCallLog, OfficialCallLogStatus, OfficialCallStats } from '@/lib/types';
import AiDiagnoseDialog from './AiDiagnoseDialog';
import CallDetailDrawer from './CallDetailDrawer';
import StatsPanel from './StatsPanel';
import drawer from '../official-api/[id]/detail.module.css';
import styles from './page.module.css';

type StatusFilter = 'all' | 'success' | 'failure';
type RangeKey = '1h' | '24h' | '7d' | 'all';
type TraceView = 'calls' | 'apis' | 'stats';

/** /api/official-call-logs/stats/by-api 的单接口统计条目 */
interface ApiCallStat {
  officialApiId: string;
  total: number;
  failures: number;
  failureRate: number;
  avgMs: number | null;
  p95Ms: number | null;
}

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'success', label: '成功' },
  { key: 'failure', label: '失败' },
];

const RANGE_TABS: { key: RangeKey; label: string; millis: number | null }[] = [
  { key: '1h', label: '近 1 小时', millis: 3_600_000 },
  { key: '24h', label: '近 24 小时', millis: 86_400_000 },
  { key: '7d', label: '近 7 天', millis: 604_800_000 },
  { key: 'all', label: '全部时间', millis: null },
];

const RANGE_MINUTES: Record<RangeKey, number> = {
  '1h': 60,
  '24h': 1440,
  '7d': 10080,
  // 「全部时间」的 ES 全量聚合代价过高，AI 诊断按近 30 天窗口执行
  all: 43200,
};

const PAGE_SIZE = 25;

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function statusCodeClass(code: number): string {
  if (code < 300) return styles.codeOk;
  if (code < 400) return styles.codeRedirect;
  return styles.codeError;
}

/** URL 参数白名单校验，非法值回落 all（P2-5） */
function normalizeStatus(value: string | null): StatusFilter {
  return value === 'success' || value === 'failure' ? value : 'all';
}

function TraceWorkbench() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [officialApis, setOfficialApis] = useState<OfficialApiSummary[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [projectApis, setProjectApis] = useState<Array<{ officialApiId: string; name: string; method: string; path: string; externalPath?: string; enabled?: boolean }>>([]);
  // 列表状态（视图/筛选/页码）全部落在 URL 查询参数：视图切换、按接口钻取、翻页用 push 留历史记录，
  // 筛选微调用 replace；这样浏览器返回能回到上一步的视图和页码，而不是退出整个页面
  const view: TraceView =
    searchParams.get('view') === 'apis' ? 'apis' : searchParams.get('view') === 'stats' ? 'stats' : 'calls';
  const apiId = searchParams.get('apiId') ?? '';
  const projectId = searchParams.get('projectId') ?? '';
  const status: StatusFilter = normalizeStatus(searchParams.get('status'));
  const rangeParam = searchParams.get('range');
  const range: RangeKey = (RANGE_TABS.some((item) => item.key === rangeParam) ? rangeParam : '24h') as RangeKey;
  const committedKeyword = searchParams.get('q') ?? '';
  const apiSearchParam = searchParams.get('apiQ') ?? '';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const [keyword, setKeyword] = useState(committedKeyword);
  /** 按接口视图：接口名称/路径模糊搜索（前端过滤） */
  const [apiSearch, setApiSearch] = useState(apiSearchParam);
  const [data, setData] = useState<OfficialCallLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [esStatus, setEsStatus] = useState<OfficialCallLogStatus | null>(null);
  const [stats, setStats] = useState<OfficialCallStats | null>(null);
  const [detailCall, setDetailCall] = useState<OfficialCallLog | null>(null);
  /** 按接口视图：每个正式接口的调用统计（id → stats，null 表示无调用或查询失败） */
  const [apiStats, setApiStats] = useState<Record<string, ApiCallStat | null>>({});
  const [apiStatsLoading, setApiStatsLoading] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<'aggregate' | 'single'>('aggregate');
  const [aiCallId, setAiCallId] = useState<string | null>(null);
  const [aiCallLabel, setAiCallLabel] = useState<string | null>(null);
  /** 请求序号守卫：快速切换筛选时丢弃过期响应，避免旧数据覆盖新数据 */
  const fetchSeqRef = useRef(0);

  /** 更新 URL 查询参数；push=true 产生历史记录（返回可回退），否则替换当前记录 */
  const applyParams = useCallback(
    (mutate: (params: URLSearchParams) => void, options?: { push?: boolean }) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const query = params.toString();
      const url = query ? `${pathname}?${query}` : pathname;
      const currentQuery = searchParams.toString();
      const currentUrl = currentQuery ? `${pathname}?${currentQuery}` : pathname;
      if (url === currentUrl) return;
      if (options?.push) router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  /** 筛选变化（时间/状态/接口/关键词）：替换当前历史记录，并回到第 1 页 */
  const patchFilters = useCallback(
    (patch: Record<string, string | null>) => {
      applyParams((params) => {
        for (const [key, value] of Object.entries(patch)) {
          if (value) params.set(key, value);
          else params.delete(key);
        }
        params.delete('page');
      });
    },
    [applyParams]
  );

  /** 视图切换（按时间/按接口）：push 留历史记录，返回可回到上一个视图 */
  const changeView = useCallback(
    (next: TraceView) => {
      applyParams((params) => {
        params.set('view', next);
      }, { push: true });
    },
    [applyParams]
  );

  /** 翻页：push 留历史记录，返回可回到上一页 */
  const goPage = useCallback(
    (next: number) => {
      applyParams((params) => {
        params.set('page', String(next));
      }, { push: true });
    },
    [applyParams]
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/official-apis');
        if (res.ok) setOfficialApis(await res.json());
      } catch {
        // 接口列表加载失败时筛选器退化为"全部接口"
      }
    })();
    void (async () => {
      try {
        const res = await fetch('/api/project-apps');
        if (res.ok) setProjects(await res.json());
      } catch {
        // 项目列表加载失败时不提供项目筛选
      }
    })();
    void (async () => {
      try {
        const res = await fetch('/api/official-call-logs/status');
        if (res.ok) setEsStatus(await res.json());
      } catch {
        // 忽略，页面会以查询错误呈现
      }
    })();
  }, []);

  useEffect(() => {
    if (!projectId) {
      setProjectApis([]);
      return;
    }
    setProjectApis([]);
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/project-apps/${projectId}`);
        if (!res.ok) return;
        const detail = await res.json();
        if (!cancelled) setProjectApis(Array.isArray(detail.apis) ? detail.apis : []);
      } catch {
        if (!cancelled) setProjectApis([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (!projectId || projectApis.length === 0 || !apiId) return;
    if (!projectApis.some((item) => item.officialApiId === apiId)) {
      patchFilters({ apiId: null });
    }
  }, [apiId, patchFilters, projectApis, projectId]);

  const fetchLogs = useCallback(async (targetPage: number) => {
    const requestId = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (apiId) params.set('officialApiId', apiId);
      if (projectId) params.set('projectAppId', projectId);
      if (status !== 'all') params.set('status', status);
      if (committedKeyword.trim()) params.set('keyword', committedKeyword.trim());
      const rangeDef = RANGE_TABS.find((item) => item.key === range);
      if (rangeDef?.millis) {
        params.set('from', new Date(Date.now() - rangeDef.millis).toISOString());
      }
      params.set('page', String(targetPage));
      params.set('size', String(PAGE_SIZE));
      const res = await fetch(`/api/official-call-logs?${params.toString()}`);
      const body = await res.json().catch(() => null);
      if (requestId !== fetchSeqRef.current) return; // 已有更新的查询发出，丢弃过期响应
      if (!res.ok) {
        throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : '查询调用记录失败');
      }
      setData(Array.isArray(body.items) ? body.items : []);
      setTotal(Number(body.total) || 0);
    } catch (err) {
      if (requestId !== fetchSeqRef.current) return;
      setError(err instanceof Error ? err.message : '查询调用记录失败');
      setData([]);
      setTotal(0);
    } finally {
      if (requestId === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [apiId, committedKeyword, projectId, range, status]);

  const fetchStats = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (apiId) params.set('officialApiId', apiId);
      if (projectId) params.set('projectAppId', projectId);
      if (status !== 'all') params.set('status', status);
      const rangeDef = RANGE_TABS.find((item) => item.key === range);
      if (rangeDef?.millis) {
        params.set('from', new Date(Date.now() - rangeDef.millis).toISOString());
      }
      const res = await fetch(`/api/official-call-logs/stats?${params.toString()}`);
      if (!res.ok) return;
      setStats(await res.json());
    } catch {
      // 概览统计失败不阻断列表；ES 故障会在查询错误与状态灯中呈现
    }
  }, [apiId, projectId, range, status]);

  useEffect(() => {
    void fetchLogs(page);
  }, [fetchLogs, page]);

  // 返回/前进恢复 URL 状态时，输入框草稿跟随已提交的关键词
  useEffect(() => {
    setKeyword(committedKeyword);
  }, [committedKeyword]);

  useEffect(() => {
    setApiSearch(apiSearchParam);
  }, [apiSearchParam]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  /** 按接口视图要展示的接口：选了项目就只列该项目当前绑定的正式接口 */
  const traceApis = useMemo(() => {
    if (!projectId) {
      return officialApis.map((item) => ({
        id: item.id,
        name: item.name,
        method: item.method,
        path: item.path,
        enabled: item.enabled,
      }));
    }
    return projectApis.map((item) => ({
      id: item.officialApiId,
      name: item.name,
      method: item.method,
      path: item.path,
      enabled: item.enabled !== false,
    }));
  }, [officialApis, projectApis, projectId]);

  /** 按接口视图：单次批量聚合拉取接口统计，随时间范围、成功/失败和项目筛选联动 */
  const apiStatsSeqRef = useRef(0);
  const fetchApiStats = useCallback(async () => {
    const requestId = ++apiStatsSeqRef.current;
    setApiStatsLoading(true);
    const emptyMap = () => {
      const map: Record<string, ApiCallStat | null> = {};
      traceApis.forEach((item) => {
        map[item.id] = null;
      });
      return map;
    };
    try {
      const params = new URLSearchParams();
      if (projectId) params.set('projectAppId', projectId);
      if (status !== 'all') params.set('status', status);
      const rangeDef = RANGE_TABS.find((entry) => entry.key === range);
      if (rangeDef?.millis) {
        params.set('from', new Date(Date.now() - rangeDef.millis).toISOString());
      }
      const res = await fetch(`/api/official-call-logs/stats/by-api?${params.toString()}`);
      if (requestId !== apiStatsSeqRef.current) return;
      if (!res.ok) throw new Error('批量统计查询失败');
      const payload = (await res.json()) as ApiCallStat[];
      const map = emptyMap();
      (Array.isArray(payload) ? payload : []).forEach((stat) => {
        map[stat.officialApiId] = stat;
      });
      setApiStats(map);
    } catch {
      if (requestId !== apiStatsSeqRef.current) return;
      setApiStats(emptyMap());
    } finally {
      if (requestId === apiStatsSeqRef.current) {
        setApiStatsLoading(false);
      }
    }
  }, [projectId, range, status, traceApis]);

  useEffect(() => {
    if (view === 'apis' && traceApis.length > 0) void fetchApiStats();
  }, [view, traceApis.length, fetchApiStats]);

  /** 从按接口视图钻取：查看该接口的全部调用（清掉状态/关键词，全时间倒序展示）；push 留历史，返回回到按接口视图 */
  const handleOpenApiCalls = useCallback(
    (item: { id: string }) => {
      applyParams((params) => {
        params.set('view', 'calls');
        params.set('apiId', item.id);
        params.set('range', 'all');
        params.delete('status');
        params.delete('q');
        params.delete('page');
      }, { push: true });
      window.scrollTo({ top: 0 });
    },
    [applyParams]
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  /** 按接口视图的名称/路径模糊过滤（前端过滤，无需请求） */
  const filteredApiCards = useMemo(() => {
    const query = apiSearch.trim().toLowerCase();
    if (!query) return traceApis;
    return traceApis.filter(
      (item) => item.name.toLowerCase().includes(query) || item.path.toLowerCase().includes(query)
    );
  }, [apiSearch, traceApis]);

  return (
    <>
      <div className={styles.pageHead}>
        <h1>调用追踪</h1>
        <p>
          查看正式接口的调用量、链路与错误，定位缓存、SQL、外呼和编排问题。
        </p>
      </div>

      {esStatus && !esStatus.connected && (
        <p className={styles.errorBanner}>调用日志存储（Elasticsearch）不可用：{esStatus.error ?? '连接失败'}。链路数据可能缺失。</p>
      )}

      {/* 两大功能 tab：调用统计 / 链路追踪（链路追踪内再分按时间、按接口） */}
      <nav
        className={drawer.tabBar}
        role="tablist"
        aria-label="调用追踪功能"
        style={{ borderBottom: '1px solid var(--color-border)', marginBottom: 22 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === 'stats'}
          className={`${drawer.tabBtn} ${view === 'stats' ? drawer.tabBtnActive : ''}`}
          onClick={() => {
            if (view !== 'stats') changeView('stats');
          }}
        >
          调用统计
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view !== 'stats'}
          className={`${drawer.tabBtn} ${view !== 'stats' ? drawer.tabBtnActive : ''}`}
          onClick={() => {
            if (view === 'stats') changeView('calls');
          }}
        >
          链路追踪
        </button>
      </nav>

      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <div className="toolbar-left" style={{ flexWrap: 'wrap', gap: 10 }}>
          {view !== 'stats' && (
            <div className={styles.timeGroup}>
              <button
                type="button"
                className={styles.timeChip}
                data-active={view === 'calls'}
                onClick={() => changeView('calls')}
              >
                按时间
              </button>
              <button
                type="button"
                className={styles.timeChip}
                data-active={view === 'apis'}
                onClick={() => changeView('apis')}
              >
                按接口
              </button>
            </div>
          )}
          {view !== 'stats' && (
            <div className={styles.timeGroup}>
              {RANGE_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={styles.timeChip}
                  data-active={range === item.key}
                  onClick={() => patchFilters({ range: item.key })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          {view !== 'stats' && (
            <div className={styles.timeGroup}>
              {STATUS_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={styles.timeChip}
                  data-active={status === item.key}
                  onClick={() => patchFilters({ status: item.key === 'all' ? null : item.key })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          <FormSelect
            className="form-select"
            style={{ height: 38, width: 200 }}
            searchable
            value={projectId}
            onChange={(event) => {
              const next = event.target.value || null;
              patchFilters(next ? { projectId: next, apiId: null } : { projectId: null });
            }}
          >
            <option value="">全部项目</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </FormSelect>
          {view === 'apis' ? (
            <div className="search-bar">
              <Icons.Search className="search-bar-icon" size={15} />
              <input
                className="search-bar-input"
                style={{ height: 38 }}
                placeholder="搜索接口名称或路径"
                value={apiSearch}
                onChange={(event) => {
                  setApiSearch(event.target.value);
                  patchFilters({ apiQ: event.target.value.trim() || null });
                }}
              />
            </div>
          ) : (
            <>
              <FormSelect className="form-select" style={{ height: 38, width: 220 }} searchable value={apiId} onChange={(event) => patchFilters({ apiId: event.target.value || null })}>
                <option value="">{view === 'stats' && projectId ? '项目合计' : '全部接口'}</option>
                {(projectId ? projectApis : officialApis).map((item) => {
                  const id = 'officialApiId' in item ? item.officialApiId : item.id;
                  const path = 'officialApiId' in item ? (item.externalPath || item.path) : item.path;
                  return (
                    <option key={id} value={id}>
                      {item.name}（{item.method} {path}）
                    </option>
                  );
                })}
              </FormSelect>
              {view === 'calls' && (
                <div className="search-bar">
                  <Icons.Search className="search-bar-icon" size={15} />
                  <input
                    className="search-bar-input"
                    style={{ height: 38 }}
                    placeholder="搜索路径、接口名或错误信息"
                    value={keyword}
                    onChange={(event) => setKeyword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') patchFilters({ q: keyword.trim() || null });
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
        <div className="toolbar-right">
          {view === 'calls' && (
            <button
              className="btn btn-secondary"
              onClick={() => {
                // 重置为聚合模式：避免上一次单调用诊断的 callId 残留导致诊断错误目标
                setAiMode('aggregate');
                setAiCallId(null);
                setAiCallLabel(null);
                setAiOpen(true);
              }}
            >
              <Icons.Sparkles size={15} />
              AI 诊断
            </button>
          )}
          {view !== 'stats' && (
            <button
              className="btn btn-secondary"
              onClick={() => (view === 'apis' ? void fetchApiStats() : void fetchLogs(page))}
            >
              <Icons.Refresh size={15} />
              刷新
            </button>
          )}
        </div>
      </div>

      {view !== 'stats' && projectId && (
        <p style={{ color: 'var(--color-text-muted)', fontSize: 13, margin: '-6px 0 16px' }}>
          只显示使用项目「{projects.find((item) => item.id === projectId)?.name || '当前项目'}」的 api-forge-key 发起的调用。
        </p>
      )}

      {view === 'apis' && (
          <div className={styles.listCard}>
            {traceApis.length === 0 ? (
              <div className={styles.empty}>
                <Icons.Globe size={28} strokeWidth={1.4} />
                <p>{projectId ? '这个项目还没有绑定正式接口。' : '还没有正式接口。先到「正式接口」页面上架接口，再回到这里按接口查看调用情况。'}</p>
              </div>
            ) : filteredApiCards.length === 0 ? (
              <div className={styles.empty}>
                <Icons.Search size={28} strokeWidth={1.4} />
                <p>没有匹配「{apiSearch.trim()}」的接口，换个关键词试试。</p>
              </div>
            ) : (
              filteredApiCards.map((item) => {
                const itemStats = apiStats[item.id];
                return (
                  <div key={item.id} className={styles.apiListRow} onClick={() => handleOpenApiCalls(item)} title="查看该接口的全部调用">
                    <div className={styles.apiListInfo}>
                      <div className={styles.apiListTitle}>
                        <span className={`method-badge method-${item.method.toLowerCase()}`}>{item.method}</span>
                        <span className={styles.apiListName}>{item.name}</span>
                        <span className={`${styles.statChip} ${item.enabled ? '' : styles.statChipBad}`}>
                          {item.enabled ? '开放中' : '已下架'}
                        </span>
                      </div>
                      <div className={styles.apiListPath}>/open{item.path}</div>
                    </div>
                    <div className={styles.apiListStats}>
                      <span className={styles.statChip}>
                        调用 <strong>{itemStats ? itemStats.total : apiStatsLoading ? '…' : '-'}</strong>
                      </span>
                      {itemStats && status === 'all' && (
                        <span className={`${styles.statChip} ${itemStats.failures > 0 ? styles.statChipBad : ''}`}>
                          失败 <strong>{itemStats.failures}</strong> · {itemStats.failureRate}%
                        </span>
                      )}
                      {itemStats && itemStats.avgMs != null && (
                        <span className={styles.statChip}>
                          平均 <strong>{itemStats.avgMs}ms</strong>
                        </span>
                      )}
                      {itemStats && itemStats.p95Ms != null && (
                        <span className={styles.statChip}>
                          P95 <strong>{itemStats.p95Ms}ms</strong>
                        </span>
                      )}
                      <Icons.ChevronRight size={16} style={{ color: 'var(--color-text-muted)' }} />
                    </div>
                  </div>
                );
              })
            )}
        </div>
      )}

      {view === 'calls' && stats && (
        <div className={styles.statsStrip}>
          <span className={styles.statChip}>
            调用 <strong>{stats.total}</strong>
          </span>
          <span className={`${styles.statChip} ${stats.failures > 0 ? styles.statChipBad : ''}`}>
            {status === 'all' ? (
              <>
                失败 <strong>{stats.failures}</strong> · {stats.failureRate}%
              </>
            ) : (
              // 非「全部」口径下 total 本身就是成功/失败单边数量，不再重复展示失败占比
              <>
                {status === 'failure' ? '失败调用' : '成功调用'} <strong>{stats.total}</strong>
              </>
            )}
          </span>
          {stats.avgMs != null && (
            <span className={styles.statChip}>
              平均 <strong>{stats.avgMs}ms</strong>
            </span>
          )}
          {stats.p95Ms != null && (
            <span className={styles.statChip}>
              P95 <strong>{stats.p95Ms}ms</strong>
            </span>
          )}
          {stats.p99Ms != null && (
            <span className={styles.statChip}>
              P99 <strong>{stats.p99Ms}ms</strong>
            </span>
          )}
          <span className={styles.statChip}>
            峰值 <strong>{stats.peakPerMinute}</strong> 次/分
          </span>
          {stats.topErrors.slice(0, 1).map((item) => (
            <span key={item.error} className={`${styles.statChip} ${styles.statChipBad}`} title={item.error}>
              Top 错误：<strong>{item.error.length > 26 ? `${item.error.slice(0, 26)}…` : item.error}</strong> ×{item.count}
            </span>
          ))}
        </div>
      )}

      {view === 'calls' && error && !loading && (
        <div className={styles.empty}>
          <Icons.Activity size={28} strokeWidth={1.4} />
          <p>调用记录暂不可用：{error}。调用日志存储恢复后，记录将自动恢复展示。</p>
        </div>
      )}

      {view === 'calls' && (
      <div className={styles.listCard}>
        <div className={styles.headRow}>
          <span>时间</span>
          <span>调用</span>
          <span>状态</span>
          <span>耗时</span>
          <span>链路</span>
          <span>错误信息</span>
          <span>来源 IP</span>
        </div>
        {loading && <p style={{ padding: '32px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>正在查询调用记录…</p>}
        {!loading && !error && data.length === 0 && (
          <div className={styles.empty}>
            <Icons.Activity size={28} strokeWidth={1.4} />
            <p>当前筛选条件下没有调用记录。调整时间范围或筛选条件，或先对外调用一次 /open 接口。</p>
          </div>
        )}
        {data.map((item) => (
          <div
            key={item.id ?? item.calledAt}
            className={styles.traceRow}
            data-failed={!item.success}
            onClick={() => setDetailCall(item)}
          >
            <span className={styles.cellTime}>{formatTime(item.calledAt)}</span>
            <span className={styles.cellPath}>
              <span className={`method-badge method-${(item.method || 'get').toLowerCase()}`}>{item.method}</span>
              <span style={{ minWidth: 0 }}>
                <code>/open{item.requestPath || ''}</code>
                <span className={styles.cellApi}>
                  {item.officialApiName || '未匹配接口'}
                  {!item.matched && ' · 未匹配'}
                  {` · v${item.version ?? '?'}`}
                </span>
              </span>
            </span>
            <span className={`${styles.statusCode} ${statusCodeClass(item.statusCode)}`}>{item.statusCode}</span>
            <span className={styles.cellDuration}>{item.durationMs}ms</span>
            <span className={styles.cellSpans}>{item.spanCount ?? '-'}</span>
            {!item.success && item.errorMessage ? (
              <span className={styles.cellError} title={item.errorMessage}>{item.errorMessage}</span>
            ) : (
              <span className={styles.cellOk}>{item.hasSpanErrors ? '链路中有异常 span' : '—'}</span>
            )}
            <span className={styles.cellIp}>{item.clientIp || '-'}</span>
          </div>
        ))}
        <div className={styles.footer}>
          <span>共 {total} 条记录{total > PAGE_SIZE ? ` · 第 ${page} / ${totalPages} 页` : ''}</span>
          <div className={styles.pager}>
            <button type="button" className={styles.pageBtn} disabled={page <= 1 || loading} onClick={() => goPage(page - 1)}>
              上一页
            </button>
            <button type="button" className={styles.pageBtn} disabled={loading || page >= totalPages || data.length === 0} onClick={() => goPage(page + 1)}>
              下一页
            </button>
          </div>
        </div>
      </div>
      )}
      {view === 'stats' && <StatsPanel officialApiId={apiId} projectAppId={projectId} />}

      <CallDetailDrawer
        open={detailCall !== null}
        call={detailCall}
        officialApis={officialApis}
        onClose={() => setDetailCall(null)}
        onAiDiagnose={(call) => {
          setAiMode('single');
          setAiCallId(call.id ?? null);
          setAiCallLabel(`${call.method} /open${call.requestPath || ''} · ${call.statusCode} · ${call.durationMs}ms`);
          setAiOpen(true);
        }}
      />
      <AiDiagnoseDialog
        open={aiOpen}
        mode={aiMode}
        callId={aiCallId}
        callLabel={aiCallLabel}
        officialApiId={apiId}
        projectAppId={projectId}
        defaultWindowMinutes={RANGE_MINUTES[range]}
        onClose={() => setAiOpen(false)}
      />
    </>
  );
}

export default function OfficialTracePage() {
  return (
    <Suspense fallback={<p style={{ padding: 32, color: 'var(--color-text-muted)', fontSize: 13 }}>正在加载调用追踪…</p>}>
      <TraceWorkbench />
    </Suspense>
  );
}
