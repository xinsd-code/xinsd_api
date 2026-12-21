/**
 * 指标图表（QPS 峰值趋势 / 调用量趋势）共用的时间维度规格。
 * 每个维度：默认区间（切换维度时自动套用）+ 最大跨度（自定义窗口校验上限）。
 */
export type MetricGranularity = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface MetricDimSpec {
  key: MetricGranularity;
  label: string;
  /** 默认区间展示文案（如「近 10 分钟」） */
  defaultLabel: string;
  /** 最大跨度文案（校验提示用） */
  maxLabel: string;
  /** 默认展示跨度（毫秒） */
  defaultSpanMillis: number;
  /** 最大查询跨度（毫秒），自定义窗口超出即拒绝 */
  maxSpanMillis: number;
}

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export const METRIC_DIMENSIONS: Record<MetricGranularity, MetricDimSpec> = {
  second: { key: 'second', label: '秒', defaultLabel: '近 10 分钟', maxLabel: '10 分钟', defaultSpanMillis: 10 * MIN, maxSpanMillis: 10 * MIN },
  minute: { key: 'minute', label: '分', defaultLabel: '近 5 小时', maxLabel: '5 小时', defaultSpanMillis: 5 * HOUR, maxSpanMillis: 5 * HOUR },
  hour: { key: 'hour', label: '时', defaultLabel: '近 5 天', maxLabel: '5 天', defaultSpanMillis: 5 * DAY, maxSpanMillis: 5 * DAY },
  day: { key: 'day', label: '天', defaultLabel: '近 100 天', maxLabel: '100 天', defaultSpanMillis: 100 * DAY, maxSpanMillis: 100 * DAY },
  week: { key: 'week', label: '周', defaultLabel: '近 50 周', maxLabel: '50 周', defaultSpanMillis: 50 * WEEK, maxSpanMillis: 50 * WEEK },
  month: { key: 'month', label: '月', defaultLabel: '近 24 个月', maxLabel: '24 个月', defaultSpanMillis: 24 * MONTH, maxSpanMillis: 24 * 31 * DAY },
  year: { key: 'year', label: '年', defaultLabel: '近 10 年', maxLabel: '10 年', defaultSpanMillis: 10 * YEAR, maxSpanMillis: 10 * 366 * DAY },
};

/** datetime-local 值（YYYY-MM-DDTHH:mm）→ 毫秒；非法返回 null */
export function localInputToMillis(value: string): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** 毫秒 → datetime-local 值（本地时区，分钟粒度） */
export function millisToLocalInput(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 校验自定义窗口：返回错误文案；通过返回 null */
export function validateRange(dim: MetricDimSpec, fromMs: number, toMs: number): string | null {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return '请选择开始与结束时间';
  if (toMs <= fromMs) return '结束时间需晚于开始时间';
  if (toMs - fromMs > dim.maxSpanMillis) return `${dim.label}维度最大支持 ${dim.maxLabel}，请缩小时间范围`;
  return null;
}
