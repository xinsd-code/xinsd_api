'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import DateTimeInput from '@/components/DateTimeInput';
import { METRIC_DIMENSIONS, MetricGranularity, localInputToMillis, millisToLocalInput, validateRange } from './metric-dims';

interface PeakBucket {
  start: number;
  peak: number;
}

/** QPS 图支持的维度（每维度的默认/最大区间见 METRIC_DIMENSIONS） */
const DIMS: MetricGranularity[] = ['second', 'minute', 'hour', 'week', 'month', 'year'];

const PLOT_HEIGHT = 200;

function bucketLabel(start: number, dim: MetricGranularity): string {
  const d = new Date(start);
  const p = (n: number) => String(n).padStart(2, '0');
  if (dim === 'second') return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  if (dim === 'minute') return `${p(d.getDate())}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
  if (dim === 'hour') return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}时`;
  if (dim === 'week') return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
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

/**
 * QPS 峰值趋势：维度切换（秒/分/时/周/月/年），每维度有各自的默认区间与最大跨度；
 * 支持自定义时间范围（DateTimeInput 起止），每桶展示桶内峰值 QPS。
 * officialApiId 缺省时为全部接口合计；projectAppId 表示该项目已绑定接口的合计。
 */
export default function QpsChart({ officialApiId, projectAppId, refreshKey }: { officialApiId?: string; projectAppId?: string; refreshKey: number }) {
  const [dim, setDim] = useState<MetricGranularity>('second');
  const [fromLocal, setFromLocal] = useState('');
  const [toLocal, setToLocal] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [buckets, setBuckets] = useState<PeakBucket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hover, setHover] = useState<number | null>(null);
  const reqIdRef = useRef(0);

  const spec = METRIC_DIMENSIONS[dim];

  const load = useCallback(async (win: { fromMs: number; toMs: number }) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({
        granularity: dim,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        from: new Date(win.fromMs).toISOString(),
        to: new Date(win.toMs).toISOString(),
      });
      if (officialApiId) query.set('officialApiId', officialApiId);
      if (projectAppId) query.set('projectAppId', projectAppId);
      const res = await fetch(`/api/official-call-logs/qps-peak-trend?${query.toString()}`);
      const payload = await res.json().catch(() => null);
      if (reqId !== reqIdRef.current) return;
      if (!res.ok) {
        const raw = payload && typeof payload === 'object' ? String(payload.error || payload.message || '') : '';
        throw new Error(raw || '获取 QPS 峰值趋势失败');
      }
      setBuckets((payload.buckets as PeakBucket[]) ?? []);
    } catch (err) {
      if (reqId === reqIdRef.current) setError(err instanceof Error ? err.message : '获取 QPS 峰值趋势失败');
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [officialApiId, projectAppId, dim]);

  // 维度或刷新变化：套用该维度默认区间并加载
  useEffect(() => {
    setUseCustom(false);
    setFromLocal(millisToLocalInput(Date.now() - spec.defaultSpanMillis));
    setToLocal(millisToLocalInput(Date.now()));
    setHover(null);
    void load({ fromMs: Date.now() - spec.defaultSpanMillis, toMs: Date.now() });
  }, [dim, refreshKey, spec, load]);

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
    void load({ fromMs, toMs });
  };

  const resetDefault = () => {
    setUseCustom(false);
    setFromLocal(millisToLocalInput(Date.now() - spec.defaultSpanMillis));
    setToLocal(millisToLocalInput(Date.now()));
    void load({ fromMs: Date.now() - spec.defaultSpanMillis, toMs: Date.now() });
  };

  const peak = buckets?.reduce((max, b) => Math.max(max, b.peak), 0) ?? 0;
  const yMax = niceMax(Math.max(1, peak));
  const ticks = [yMax, (yMax * 3) / 4, yMax / 2, yMax / 4, 0];
  const n = buckets?.length ?? 1;

  // SVG 用固定 1000 宽的 viewBox + preserveAspectRatio=none 拉伸填满容器；点位 x 均分
  const coords = (buckets ?? []).map((b, i) => ({
    x: ((i + 0.5) / n) * 1000,
    y: PLOT_HEIGHT - (b.peak / yMax) * PLOT_HEIGHT,
    ratio: (i + 0.5) / n,
  }));
  const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ');
  const hovered = hover !== null ? buckets?.[hover] : null;

  return (
    <section className="mc-panel">
      <div className="mc-head">
        <div>
          <div className="mc-title">QPS 峰值趋势</div>
          <div className="mc-sub">每{spec.label}展示该时段内的峰值 QPS（最大每秒请求数）</div>
        </div>
        <div className="mc-head-right">
          <div className="mc-seg" role="group" aria-label="QPS 时间维度">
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
          <span className="mc-stat-label">区间峰值 QPS</span>
          <span className="mc-stat-value">{buckets ? peak.toLocaleString() : '…'}</span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">当前范围</span>
          <span className="mc-stat-value">{useCustom ? '自定义' : spec.defaultLabel}</span>
        </div>
        <div className="mc-stat">
          <span className="mc-stat-label">最大跨度</span>
          <span className="mc-stat-value">{spec.maxLabel}</span>
        </div>
      </div>

      {error ? (
        <div className="mc-state is-error"><div className="mc-state-title">{error}</div></div>
      ) : loading ? (
        <div className="mc-state"><div className="mc-state-title">正在加载 QPS 峰值趋势…</div></div>
      ) : !buckets ? (
        <div className="mc-state"><div className="mc-state-title">正在加载 QPS 峰值趋势…</div></div>
      ) : buckets.length === 0 ? (
        <div className="mc-state"><div className="mc-state-title">该时间段暂无调用（峰值 QPS 0）</div></div>
      ) : (
        <>
          <div className="mc-chart">
            <div className="mc-yaxis">
              {ticks.map((t) => <span key={t}>{t.toLocaleString()}</span>)}
            </div>
            <div className="mc-scroll">
              <div className="mc-inner">
                <div
                  className="mc-plot"
                  style={{ height: PLOT_HEIGHT }}
                  onMouseLeave={() => setHover(null)}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const idx = Math.floor(((e.clientX - rect.left) / rect.width) * n);
                    setHover(idx >= 0 && idx < n ? idx : null);
                  }}
                >
                  {ticks.filter((t) => t > 0).map((t) => (
                    <div key={t} className="mc-grid" style={{ bottom: `${(t / yMax) * 100}%` }} />
                  ))}
                  <svg className="mc-svg" viewBox={`0 0 1000 ${PLOT_HEIGHT}`} preserveAspectRatio="none" aria-hidden>
                    <defs>
                      <linearGradient id="qps-area-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--mc-brand)" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="var(--mc-brand)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {coords.length > 1 && (
                      <>
                        <path className="mc-area" d={`M 0,${PLOT_HEIGHT} ${lineD.replace(/^M/, 'L')} L 1000,${PLOT_HEIGHT} Z`} />
                        <path className="mc-line" d={lineD} />
                      </>
                    )}
                    {coords.length === 1 && (
                      <circle className="mc-dot" cx={coords[0].x} cy={coords[0].y} r="4.5" />
                    )}
                  </svg>
                  {hovered && hover !== null && coords[hover] && (
                    <>
                      <div className="mc-crosshair" style={{ left: `${coords[hover].ratio * 100}%` }} />
                      <div
                        className="mc-tip"
                        style={{
                          left: `${coords[hover].ratio * 100}%`,
                          transform: `translateX(${coords[hover].ratio > 0.5 ? 'calc(-100% - 10px)' : '10px'})`,
                          top: Math.max(6, coords[hover].y - 44),
                        }}
                      >
                        <div className="mc-tip-head"><b>{bucketLabel(hovered.start, dim)}</b></div>
                        <div className="mc-tip-row"><span>峰值 QPS</span><b>{hovered.peak.toLocaleString()}</b></div>
                      </div>
                    </>
                  )}
                </div>
                {/* 标签抽稀 + 按真实刻度比例绝对定位：内容宽即容器宽，秒/分维度不再撑出横向滚动 */}
                <div className="mc-xaxis mc-xaxis--fit">
                  {(buckets ?? []).map((b, i) =>
                    i % labelStep(n) === 0 || i === n - 1 ? (
                      <span key={b.start} className="mc-xlabel" style={{ left: `${((i + 0.5) / n) * 100}%` }}>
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
              <span className="mc-legend-item"><i className="mc-swatch mc-swatch--line" />峰值 QPS</span>
            </div>
            <span className="mc-scroll-hint">{useCustom ? '自定义时间范围' : spec.defaultLabel} · {spec.label}维度</span>
          </div>
        </>
      )}
    </section>
  );
}
