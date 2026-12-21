'use client';

import { useEffect, useMemo, useState } from 'react';
import { copyTextToClipboard } from '@/lib/clipboard';
import { buildTraceSteps, TraceStep } from './trace';
import { OrchestrationNode, OrchestrationNodeType } from '@/lib/types';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

interface TraceTimelineProps {
  inputData: unknown;
  nodes: OrchestrationNode[];
  nodeResults: Record<string, unknown>;
  /** 需要定位并展开的节点 id（调试到此）；每次变化都重新定位 */
  focusNodeId?: string | null;
  focusToken?: number;
}

const NODE_TYPE_TAG_NAMES: Record<OrchestrationNodeType, string> = {
  filter: '筛选',
  map: '映射',
  compute: '计算',
  sort: '排序',
  join: '关联', output: '组装',
  fetch: '转发',
};

function CopyTextButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = (e: React.MouseEvent) => {
    e.stopPropagation();
    copyTextToClipboard(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  };
  return (
    <button type="button" className={styles.traceCopyBtn} onClick={copy} title="复制内容">
      {copied ? <Icons.Check size={12} /> : <Icons.Copy size={12} />}
      <span>{copied ? '已复制' : '复制'}</span>
    </button>
  );
}

function JsonBlock({ value, title }: { value: unknown; title?: string }) {
  const [full, setFull] = useState(false);
  const text = value === undefined ? '未执行' : JSON.stringify(value, null, 2);
  const lines = text.split('\n');
  const clipped = !full && lines.length > 180;
  return (
    <div className={styles.traceJsonWrapper}>
      <div className={styles.traceJsonHeader}>
        <span className={styles.traceJsonTitle}>{title || '数据'}</span>
        <div className={styles.traceJsonActions}>
          <span className={styles.traceJsonLines}>{lines.length} 行</span>
          <CopyTextButton text={text} />
        </div>
      </div>
      <pre className={styles.traceJson}>{clipped ? lines.slice(0, 180).join('\n') : text}</pre>
      {lines.length > 180 && (
        <button type="button" className={styles.traceMore} onClick={() => setFull((current) => !current)}>
          {full ? '收起折叠' : `展开全部 ${lines.length} 行`}
        </button>
      )}
    </div>
  );
}

function StepCard({ step, open, onToggle }: { step: TraceStep; open: boolean; onToggle: () => void }) {
  const [view, setView] = useState<'diff' | 'json'>('diff');
  const title = step.kind === 'source'
    ? '原始接口'
    : step.kind === 'final'
      ? '最终编排输出'
      : `${step.index}. ${step.node?.label || '未命名节点'}`;

  const typeName = step.node ? NODE_TYPE_TAG_NAMES[step.node.type] : null;

  return (
    <div className={`${styles.traceStep} ${styles[step.status]}`} data-trace-node={step.node?.id || ''}>
      <div className={styles.traceRail}>
        <span className={styles.traceDot} />
      </div>

      <div className={styles.traceCardOuter}>
        <button type="button" className={styles.traceCard} onClick={onToggle}>
          <div className={styles.traceCardTop}>
            <div className={styles.traceCardTitleWrap}>
              {typeName && <span className={`${styles.traceTypeTag} ${styles[step.node!.type]}`}>{typeName}</span>}
              <span className={styles.traceCardTitle}>{title}</span>
            </div>
            <span className={`${styles.traceStatusBadge} ${styles[step.status]}`}>
              {step.status === 'changed' && '数据产生变更'}
              {step.status === 'unchanged' && '无数据变更'}
              {step.status === 'empty' && '输出为空'}
              {step.status === 'pending' && '等待执行'}
            </span>
          </div>

          <div className={styles.traceSummary}>{step.summary}</div>

          {step.kind === 'node' && step.status !== 'pending' && (
            <div className={styles.traceMetrics}>
              <span className={styles.traceMetricChip}>{step.shapeBefore} → {step.shapeAfter}</span>
              <span className={styles.traceMetricChip}>字段 {step.fieldCountBefore} → {step.fieldCountAfter}</span>
              {step.rowCountBefore != null && (
                <span className={styles.traceMetricChip}>条数 {step.rowCountBefore} → {step.rowCountAfter ?? 0}</span>
              )}
            </div>
          )}

          {step.kind !== 'node' && (
            <div className={styles.traceMetrics}>
              <span className={styles.traceMetricChip}>{step.shapeAfter}</span>
              <span className={styles.traceMetricChip}>{step.fieldCountAfter} 个字段</span>
            </div>
          )}

          <div className={styles.traceCardArrow}>
            <Icons.ChevronRight
              size={14}
              style={{
                transform: open ? 'rotate(90deg)' : 'rotate(0deg)',
                transition: 'transform 0.2s ease',
              }}
            />
          </div>
        </button>

        {open && step.status !== 'pending' && (
          <div className={styles.traceDetail}>
            <div className={styles.traceDetailTabs}>
              <button
                type="button"
                className={`${styles.traceDetailTab} ${view === 'diff' ? styles.active : ''}`}
                onClick={() => setView('diff')}
              >
                字段差异分析 ({step.added.length + step.removed.length + step.changed.length})
              </button>
              <button
                type="button"
                className={`${styles.traceDetailTab} ${view === 'json' ? styles.active : ''}`}
                onClick={() => setView('json')}
              >
                前后数据快照对比
              </button>
            </div>

            {view === 'diff' ? (
              <div className={styles.traceDiff}>
                {step.added.length === 0 && step.removed.length === 0 && step.changed.length === 0 ? (
                  <div className={styles.traceDiffEmpty}>本节点执行前后，字段与数据值完全一致。</div>
                ) : (
                  <div className={styles.traceDiffList}>
                    {step.added.map((path) => (
                      <div key={`a-${path}`} className={styles.traceAdded}>
                        <span className={styles.diffPrefix}>+</span>
                        <span className={styles.diffTag}>新增</span>
                        <code>{path}</code>
                      </div>
                    ))}
                    {step.removed.map((path) => (
                      <div key={`r-${path}`} className={styles.traceRemoved}>
                        <span className={styles.diffPrefix}>-</span>
                        <span className={styles.diffTag}>移除</span>
                        <code>{path}</code>
                      </div>
                    ))}
                    {step.changed.map((item) => (
                      <div key={`c-${item.path}`} className={styles.traceChanged}>
                        <span className={styles.diffPrefix}>~</span>
                        <span className={styles.diffTag}>修改</span>
                        <code>{item.path}</code>
                        <span className={styles.diffVals}>
                          <span className={styles.diffValBefore}>{item.before}</span>
                          <span className={styles.diffArrow}>→</span>
                          <span className={styles.diffValAfter}>{item.after}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className={styles.traceJsonPair}>
                <JsonBlock value={step.before} title="本节点处理前" />
                <JsonBlock value={step.after} title="本节点处理后" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TraceTimeline({ inputData, nodes, nodeResults, focusNodeId, focusToken }: TraceTimelineProps) {
  const steps = useMemo(() => buildTraceSteps(inputData, nodes, nodeResults), [inputData, nodes, nodeResults]);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const changed = steps.filter((step) => step.kind === 'node' && step.status === 'changed').length;

  // 调试到此：展开对应节点的轨迹卡片并滚动到它
  useEffect(() => {
    if (!focusNodeId) return;
    const step = steps.find((item) => item.node?.id === focusNodeId);
    if (!step) return;
    const timer = window.setTimeout(() => {
      setOpenIds((current) => ({ ...current, [step.id]: true }));
      document.querySelector(`[data-trace-node="${focusNodeId}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusNodeId, focusToken, steps]);
  const finalStep = steps[steps.length - 1];
  const allOpen = steps.every((step) => openIds[step.id]);

  const toggleAll = () => {
    if (allOpen) {
      setOpenIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    steps.forEach((step) => { next[step.id] = true; });
    setOpenIds(next);
  };

  return (
    <div className={styles.traceTimeline}>
      <div className={styles.traceSummaryBar}>
        <div className={styles.traceSummaryLeft}>
          <span className={styles.traceSummaryChip}>管线节点 <strong>{nodes.length}</strong></span>
          <span className={`${styles.traceSummaryChip} ${styles.traceSummaryChipAccent}`}>
            生效变更 <strong>{changed}</strong>
          </span>
          <span className={styles.traceSummaryText}>
            {finalStep?.summary.replace('最终输出 · ', '')}
          </span>
        </div>
        <button type="button" className={styles.traceToggleAllBtn} onClick={toggleAll}>
          {allOpen ? '全部收起' : '全部展开'}
        </button>
      </div>

      <div className={styles.traceStepList}>
        {steps.map((step) => (
          <StepCard
            key={step.id}
            step={step}
            open={!!openIds[step.id]}
            onToggle={() => setOpenIds((current) => ({ ...current, [step.id]: !current[step.id] }))}
          />
        ))}
      </div>
    </div>
  );
}
