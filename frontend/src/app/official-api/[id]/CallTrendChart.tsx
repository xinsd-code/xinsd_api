'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import DateTimeInput from '@/components/DateTimeInput';
import { METRIC_DIMENSIONS, MetricGranularity, localInputToMillis, millisToLocalInput, validateRange } from './metric-dims';

interface TrendBucket {
  start: number;
  total: number;
  failures: number;
  avgMs: number | null;
}

/** 调用量图支持的维度（默认/最大区间见 METRIC_DIMENSIONS） */
const DIMS: MetricGranularity[] = ['day', 'month', 'year'];

const PLOT_HEIGHT = 200;


function bucketLabel(start: number, dim: MetricGranularity): string {
  const d = new Date(start);
  const p = (n: number) => String(n).padStart(2, '0');
  if (dim === 'day') return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  if (dim === 'month') return `${d.getFullYear()}-${p(d.getMonth() + 1)}`;
  return `${d.getFullYear()}`;
}

function labelStep(count: number): number {
  return Math.max(1, Math.ceil(count / 8));
}

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(value));
  const n = value / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

/** 月/年按日历回退 */
function shiftBack(endMs: number, dim: MetricGranularity, spanMillis: number): number {
  const d = new Date(endMs);
  if (dim === 'month') {
    d.setMonth(d.getMonth() - Math.round(spanMillis / (30 * 86_400_000)));
  } else if (dim === 'year') {
    d.setFullYear(d.getFullYear() - Math.round(spanMillis / (365 * 86_400_000)));
  } else {
    d.setTime(d.getTime() - spanMillis);
  }
  return d.getTime();
}

/**
 * 调用量趋势：维度切换（天/月/年），每维度有各自的默认区间与最大跨度；
 * 支持自定义时间范围。双栏：上栏柱（总量，柱帽=失败率越阈），下栏失败率条带。
 * officialApiId 缺省时为全部接口合计；projectAppId 表示该项目已绑定接口的合计。
 */
export default function CallTrendChart({ officialApiId, projectAppId, refreshKey }: { officialApiId?: string; projectAppId?: string; refreshKey: number }) {
  const [dim, setDim] = useState<MetricGranularity>('day');
  const [fromLocal, setFromLocal] = useState('');
  const [toLocal, setToLocal] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [buckets, setBuckets] = useState<TrendBucket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const reqIdRef = useRef(0);

  const spec = METRIC_DIMENSIONS[dim];

  const load = useCallback(async (fromMs: number, toMs: number) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        granularity: dim,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        from: new Date(fromMs).toISOString(),
        to: new Date(toMs).toISOString(),
      });
      if (officialApiId) query.set('officialApiId', officialApiId);
      if (projectAppId) query.set('projectAppId', projectAppId);
      const res = await fetch(`/api/official-call-logs/trend?${query.toString()}`);
      const payload = await res.json().catch(() => null);
      if (reqId !== reqIdRef.current) return;
      if (!res.ok) {
        const raw = payload && typeof payload === 'object' ? String(payload.error || payload.message || '') : '';
        throw new Error(raw || '获取调用量趋势失败');
      }
      setBuckets((payload.buckets as TrendBucket[]) ?? []);
    } catch (err) {
      if (reqId === reqIdRef.current) setError(err instanceof Error ? err.message : '获取调用量趋势失败');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [officialApiId, projectAppId, dim]);

  const loadDefault = useCallback(() => {
    const now = Date.now();
    void load(shiftBack(now, dim, spec.defaultSpanMillis), now);
  }, [load, dim, spec]);

  // 维度或刷新变化：套用该维度默认区间
  useEffect(() => {
    setUseCustom(false);
    const now = Date.now();
    setFromLocal(millisToLocalInput(shiftBack(now, dim, spec.defaultSpanMillis)));
    setToLocal(millisToLocalInput(now));
    setHover(null);
    loadDefault();
  }, [dim, refreshKey, spec, loadDefault]);

  const switchDim = (next: MetricGranularity) => {
    if (next !== dim) setDim(next);
  };

  const applyCustom = () => {
    const fromMs = localInputToMillis(fromLocal);
    const toMs = localInputToMillis(toLocal);
    if (fromMs == null || toMs == null) return;
    const err = validateRange(spec, fromMs, toMs);
    if (err) {
      setError(err);
      return;
    }
    setUseCustom(true);
    void load(fromMs, toMs);
  };

  const resetDefault = () => {
    setUseCustom(false);
    const now = Date.now();
    setFromLocal(millisToLocalInput(shiftBack(now, dim, spec.defaultSpanMillis)));
    setToLocal(millisToLocalInput(now));
    loadDefault();
  };

  const total = buckets?.reduce((s, b) => s + b.total, 0) ?? 0;
  const failures = buckets?.reduce((s, b) => s + b.failures, 0) ?? 0;
  const peak = buckets?.reduce((m, b) => Math.max(m, b.total), 0) ?? 0;
  const yMax = niceMax(peak);
  const ticks = [yMax, (yMax * 3) / 4, yMax / 2, yMax / 4, 0];
  const hovered = hover !== null ? buckets?.[hover] : null;

  return (
    <section className="mc-panel">
      <div className="mc-head">
        <div>
          <div className="mc-title">调用量趋势</div>
          <div className="mc-sub">按{spec.label}统计 · 双柱展示调用量与失败数</div>
        </div>
        <div className="mc-head-right">
          <div className="mc-seg" role="group" aria-label="调用量统计维度">
            {DIMS.map((key) => (
              <button
                key={key}
                type="button"
                className={`mc-seg-btn ${dim === key ? 'is-active' : ''}`}
                aria-pressed={dim === key}
                onClick={() => switchDim(key)}
              >
                {METRIC_DIMENSIONS[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 时间控制行：该维度的默认区间（高亮）+ 自定义起止 + 应用/重置 */}
      <div className="mc-controls">
        <span className="mc-controls-label">时间范围</span>
        <div className="mc-range">
          <button
            type="button"
            className={`mc-range-btn ${!useCustom ? 'is-active' : ''}`}
            onClick={resetDefault}
            title={`按${spec.label}维度展示${spec.defaultLabel}的数据`}
          >
            {spec.defaultLabel}
          </button>
        </div>
        <div className="mc-range-tail">
          <DateTimeInput label="开始" value={fromLocal} onChange={setFromLocal} />
          <span className="mc-range-sep">至</span>
          <DateTimeInput label="结束" value={toLocal} onChange={setToLocal} />
          <button className="mc-range-btn is-primary" type="button" disabled={loading} onClick={applyCustom}>应用</button>
          <button className="mc-range-btn" type="button" disabled={loading || !useCustom} onClick={resetDefault}>重置</button>
        </div>
      </div>

      <div className="mc-stats">
        <div className="mc-stat">
          <span className="mc-stat-label">区间调用</span>
          <span className="mc-stat-value">{buckets ? total.toLocaleString() : '…'}</span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">失败</span>
          <span className={`mc-stat-value ${failures > 0 ? 'is-danger' : ''}`}>{buckets ? failures.toLocaleString() : '…'}</span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">失败率</span>
          <span className={`mc-stat-value ${failures > 0 ? 'is-danger' : ''}`}>
            {buckets && total > 0 ? `${Math.round((failures * 1000) / total) / 10}%` : '0%'}
          </span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">单{spec.label}峰值</span>
          <span className="mc-stat-value">{buckets ? peak.toLocaleString() : '…'}</span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">最大跨度</span>
          <span className="mc-stat-value">{spec.maxLabel}</span>
        </div>
      </div>

      {error ? (
        <div className="mc-state is-error"><div className="mc-state-title">{error}</div></div>
      ) : loading ? (
        <div className="mc-state"><div className="mc-state-title">正在加载调用量趋势…</div></div>
      ) : !buckets ? (
        <div className="mc-state"><div className="mc-state-title">正在加载调用量趋势…</div></div>
      ) : buckets.length === 0 ? (
        <div className="mc-state"><div className="mc-state-title">该时间段暂无调用（0）</div></div>
      ) : (
        <>
          <div className="mc-chart">
            <div className="mc-yaxis">
              {ticks.map((t) => <span key={t}>{t.toLocaleString()}</span>)}
            </div>
            <div className="mc-scroll">
              <div className="mc-inner">
                <div className="mc-plot" style={{ height: PLOT_HEIGHT }} onMouseLeave={() => setHover(null)}>
                  {ticks.filter((t) => t > 0).map((t) => (
                    <div key={t} className="mc-grid" style={{ bottom: `${(t / yMax) * 100}%` }} />
                  ))}
                  <div className="mc-bars">
                    {(buckets ?? []).map((b, i) => (
                      <div
                        key={b.start}
                        className={`mc-col ${hover === i ? 'is-hover' : ''}`}
                        onMouseEnter={() => setHover(i)}
                      >
                        <div className="mc-bar" style={{ height: `${(b.total / yMax) * 100}%` }} title={`调用 ${b.total}`} />
                        <div className="mc-bar mc-bar--fail" style={{ height: `${(b.failures / yMax) * 100}%` }} title={`失败 ${b.failures}`} />
                      </div>
                    ))}
                  </div>
                  {hovered && hover !== null && (
                    <>
                      <div className="mc-crosshair" style={{ left: `${((hover + 0.5) / (buckets?.length ?? 1)) * 100}%` }} />
                      <div
                        className="mc-tip"
                        style={{
                          left: `${((hover + 0.5) / (buckets?.length ?? 1)) * 100}%`,
                          transform: `translateX(${hover > (buckets?.length ?? 1) / 2 ? 'calc(-100% - 10px)' : '10px'})`,
                          // 低位/零值柱时信息块会伸出绘图区底部，被 mc-scroll 的 overflow-y:hidden 裁掉，故钳在绘图区内（tip 约 100px 高）
                          top: Math.max(6, Math.min(PLOT_HEIGHT - (hovered.total / yMax) * PLOT_HEIGHT - 30, PLOT_HEIGHT - 100)),
                        }}
                      >
                        <div className="mc-tip-head"><b>{bucketLabel(hovered.start, dim)}</b></div>
                        <div className="mc-tip-row"><span>调用</span><b>{hovered.total.toLocaleString()}</b></div>
                        <div className="mc-tip-row"><span>失败</span><b className={hovered.failures > 0 ? 'is-danger' : ''}>{hovered.failures.toLocaleString()}</b></div>
                        <div className="mc-tip-row"><span>平均耗时</span><b>{hovered.avgMs == null ? '-' : `${hovered.avgMs} ms`}</b></div>
                      </div>
                    </>
                  )}
                </div>
                {/* 标签抽稀 + 按真实刻度比例绝对定位：内容宽即容器宽，不再撑出横向滚动 */}
                <div className="mc-xaxis mc-xaxis--fit">
                  {(buckets ?? []).map((b, i) =>
                    i % labelStep(buckets?.length ?? 1) === 0 || i === (buckets?.length ?? 1) - 1 ? (
                      <span key={b.start} className="mc-xlabel" style={{ left: `${((i + 0.5) / (buckets?.length ?? 1)) * 100}%` }}>
                        {bucketLabel(b.start, dim)}
                      </span>
                    ) : null,
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="mc-foot">
            <div className="mc-legend">
              <span className="mc-legend-item"><i className="mc-swatch" />调用量</span>
              <span className="mc-legend-item"><i className="mc-swatch mc-swatch--fail" />失败数</span>
            </div>
            <span className="mc-scroll-hint">{useCustom ? '自定义时间范围' : spec.defaultLabel} · {spec.label}维度</span>
          </div>
        </>
      )}
    </section>
  );
}
