'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icons } from '@/components/Icons';
import type { OfficialApiSummary, OfficialCallLog, OfficialTraceSpan } from '@/lib/types';
import content from './page.module.css';
import shell from './call-detail-drawer.module.css';

const SPAN_COLORS: Record<string, string> = {
  'open-api': '#2563eb',
  route: '#94a3b8',
  'mock-render': '#0ea5e9',
  cache: '#d97706',
  sql: '#16a34a',
  http: '#9333ea',
  orchestration: '#0d9488',
  fetch: '#db2777',
};

const SPAN_TYPE_LABELS: Record<string, string> = {
  'open-api': '对外调用',
  route: '路由匹配',
  'mock-render': 'Mock 渲染',
  cache: '缓存读取',
  sql: 'SQL 执行',
  http: 'HTTP 外呼',
  orchestration: '结果编排',
  fetch: '编排取数',
};

const DETAIL_LABELS: Record<string, string> = {
  targetType: '目标类型',
  targetId: '目标 ID',
  sql: 'SQL',
  url: '请求地址',
  method: '方法',
  result: '缓存结果',
  status: '上游状态码',
  nodes: '编排节点数',
  stream: '流式响应',
  delayMs: '延迟',
  instanceId: '数据源实例',
  sourceType: '来源类型',
  nodeId: '节点 ID',
  cache: '缓存命中',
  version: '生效版本',
  officialApiId: '接口 ID',
  path: '接口路径',
};

function detailLabel(key: string): string {
  return DETAIL_LABELS[key] ?? key;
}

function detailValue(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

function spanDepthMap(spans: OfficialTraceSpan[]): Map<number, number> {
  const bySeq = new Map(spans.map((span) => [span.seq, span]));
  const depths = new Map<number, number>();
  for (const span of spans) {
    let depth = 0;
    let cursor = span.parent;
    while (cursor != null && cursor >= 0 && bySeq.has(cursor) && depth < 10) {
      cursor = bySeq.get(cursor)!.parent;
      depth += 1;
    }
    depths.set(span.seq, depth);
  }
  return depths;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function DetailRow({ label, value, pre, error }: { label: string; value?: string; pre?: string; error?: boolean }) {
  return (
    <div className={content.kvRow}>
      <span className={content.kvLabel}>{label}</span>
      {pre ? (
        <pre className={content.kvPre} data-error={error || undefined}>{pre}</pre>
      ) : (
        <code className={content.kvValue}>{value}</code>
      )}
    </div>
  );
}

function TraceWaterfall({ log, openSpanSeq, onToggleSpan }: { log: OfficialCallLog; openSpanSeq: number | null; onToggleSpan: (seq: number | null) => void }) {
  const spans = log.spans ?? [];
  if (spans.length === 0) {
    return <p style={{ fontSize: 12, color: 'var(--color-text-muted)', padding: '12px 0' }}>该记录没有链路数据（可能是旧版日志或采集未启用）。</p>;
  }
  const depths = spanDepthMap(spans);
  const totalMs = Math.max(log.durationMs, ...spans.map((span) => span.startOffsetMs + (span.durationMs ?? 0)), 1);
  return (
    <div className={content.waterfall}>
      {spans.map((span) => {
        const duration = span.durationMs ?? 0;
        const leftPct = Math.min(100, (span.startOffsetMs / totalMs) * 100);
        const widthPct = Math.max(1.2, (duration / totalMs) * 100);
        const totalPct = Math.round((duration / totalMs) * 100);
        const depth = depths.get(span.seq) ?? 0;
        const color = SPAN_COLORS[span.type] ?? '#64748b';
        const isOpen = openSpanSeq === span.seq;
        return (
          <div key={span.seq}>
            <div
              className={content.spanRow}
              data-error={span.status === 'error'}
              onClick={() => onToggleSpan(isOpen ? null : span.seq)}
            >
              <span className={content.spanLabel} style={{ paddingLeft: 8 + depth * 14 }}>
                <span className={content.spanTypeDot} style={{ background: color }} />
                <span className={content.spanName} title={span.name}>{span.name}</span>
              </span>
              <span className={content.spanTrack}>
                <span
                  className={content.spanBar}
                  data-error={span.status === 'error'}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%`, background: color }}
                  title={`${span.startOffsetMs}ms 开始 · 耗时 ${duration}ms`}
                />
              </span>
              <span className={content.spanTiming} data-error={span.status === 'error'}>
                <strong>{duration}ms</strong>
                {` · ${totalPct}%`}
              </span>
            </div>
            {isOpen && (
              <div className={content.spanCard}>
                <div className={content.spanCardRow}>
                  <span className={content.spanCardKey}>阶段类型</span>
                  <span className={content.spanCardVal}>{SPAN_TYPE_LABELS[span.type] ?? span.type}</span>
                </div>
                <div className={content.spanCardRow}>
                  <span className={content.spanCardKey}>开始时间</span>
                  <span className={content.spanCardVal}>调用开始后 {span.startOffsetMs}ms</span>
                </div>
                <div className={content.spanCardRow}>
                  <span className={content.spanCardKey}>耗时</span>
                  <span className={content.spanCardVal}>
                    {duration}ms（占整次调用 {totalPct}%）
                  </span>
                </div>
                <div className={content.spanCardRow}>
                  <span className={content.spanCardKey}>状态</span>
                  <span className={content.spanCardVal} data-error={span.status === 'error'}>
                    {span.status === 'error' ? '失败' : '成功'}
                    {span.error ? ` · ${span.error}` : ''}
                  </span>
                </div>
                {span.detail && Object.entries(span.detail).map(([key, value]) => (
                  <div key={key} className={content.spanCardRow}>
                    <span className={content.spanCardKey}>{detailLabel(key)}</span>
                    <span className={content.spanCardVal}>{detailValue(value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface CallDetailDrawerProps {
  open: boolean;
  call: OfficialCallLog | null;
  officialApis: OfficialApiSummary[];
  onClose: () => void;
  onAiDiagnose: (call: OfficialCallLog) => void;
}

export default function CallDetailDrawer(props: CallDetailDrawerProps) {
  if (!props.open || !props.call) return null;
  return <CallDetailContent key={props.call.id || props.call.calledAt} {...props} call={props.call} />;
}

function CallDetailContent({ call, officialApis, onClose, onAiDiagnose }: Omit<CallDetailDrawerProps, 'call'> & { call: OfficialCallLog }) {
  const [openSpanSeq, setOpenSpanSeq] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);


  const sourceJump = (() => {
    const official = officialApis.find((item) => item.id === call.officialApiId);
    if (!official) return null;
    if (official.sourceType === 'db-api' && official.sourceId) return { href: `/db-api?edit=${official.sourceId}`, label: '查看 DB API 配置 →' };
    if (official.sourceType === 'mock') return { href: '/', label: '查看 Mock 接口 →' };
    return null;
  })();

  return (
    <div className={shell.overlay} onClick={onClose}>
      <div className={shell.panel} onClick={(event) => event.stopPropagation()}>
        <div className={shell.head}>
          <div className={shell.headText}>
            <strong className={shell.headTitle}>
              <span className={`method-badge method-${(call.method || 'get').toLowerCase()}`}>{call.method}</span>
              <code>/open{call.requestPath || ''}</code>
              <span className={`${content.statusCode} ${call.statusCode < 300 ? content.codeOk : call.statusCode < 400 ? content.codeRedirect : content.codeError}`}>
                {call.statusCode}
              </span>
              <span className={shell.headDuration}>{call.durationMs}ms</span>
            </strong>
            <span className={shell.headMeta}>
              {call.officialApiName || '未匹配接口'}
              {!call.matched && ' · 未匹配'}
              {` · v${call.version ?? '?'}`}
              {` · ${formatTime(call.calledAt)}`}
              {call.clientIp ? ` · ${call.clientIp}` : ''}
            </span>
          </div>
          <button className={shell.closeBtn} type="button" aria-label="关闭" onClick={onClose}>
            <Icons.X size={15} />
          </button>
        </div>
        <div className={shell.body}>
          <section>
            <p className={content.panelTitle}>调用链路（{call.spans?.length ?? 0} 个节点，总耗时 {call.durationMs}ms）</p>
            <TraceWaterfall log={call} openSpanSeq={openSpanSeq} onToggleSpan={setOpenSpanSeq} />
          </section>
          <section className={content.kvSection}>
            <p className={content.panelTitle}>请求与响应</p>
            <DetailRow label="请求路径" value={`/open${call.requestPath || ''}`} />
            {call.requestQuery && <DetailRow label="Query" pre={call.requestQuery} />}
            {call.requestBody && <DetailRow label="请求体" pre={call.requestBody} />}
            {call.errorMessage && <DetailRow label="错误信息" pre={call.errorMessage} error />}
            {call.responseSnippet && <DetailRow label="响应快照" pre={call.responseSnippet} />}
            {!call.errorMessage && !call.responseSnippet && <DetailRow label="响应" value="（无快照内容）" />}
            <div className={content.actionRow}>
              <button type="button" className={content.aiBtn} onClick={() => onAiDiagnose(call)}>
                <Icons.Sparkles size={13} />
                AI 排查此调用
              </button>
              {sourceJump && (
                <Link className={content.jumpLink} href={sourceJump.href}>
                  {sourceJump.label}
                </Link>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
