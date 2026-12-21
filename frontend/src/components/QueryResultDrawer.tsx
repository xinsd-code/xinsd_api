'use client';

import { useId, useState, type RefObject } from 'react';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import { Icons } from '@/components/Icons';
import styles from './QueryResultDrawer.module.css';

export type QueryResult = {
  status?: number;
  error?: string;
  summary?: string;
  columns?: string[];
  rows?: Array<Record<string, unknown>>;
  _meta?: Record<string, unknown>;
};

/** 抽屉内可编辑的变量绑定项（来自本次执行的解析结果） */
export interface DrawerVariable {
  key: string;
  /** 变量说明（来自自定义入参描述），可选 */
  label?: string;
  /** 当前生效值（上一次执行解析值或入参默认值） */
  value: string;
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export default function QueryResultDrawer({
  result,
  title,
  runTime = null,
  emptyText,
  closeLabel,
  onClose,
  variables = [],
  onTrialRun,
  trialRunning = false,
  returnFocusRef,
}: {
  result: QueryResult;
  title: string;
  runTime?: number | null;
  emptyText: string;
  closeLabel: string;
  onClose: () => void;
  /** 可编辑变量绑定（提供后在顶部展示编辑区与「试运行」按钮） */
  variables?: DrawerVariable[];
  /** 用抽屉内修改后的参数重新执行（键值对为变量全集） */
  onTrialRun?: (values: Record<string, string>) => void;
  trialRunning?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useDialogFocus(true, onClose, false, returnFocusRef);
  const titleId = useId();
  const columns = result.columns || [];
  const rows = result.rows || [];
  const meta = result._meta || {};
  const resolvedBindings = Array.isArray(meta.resolvedBindings)
    ? (meta.resolvedBindings as Array<{ variableKey: string; source: string; value: unknown }>)
    : [];
  const responsePreview = result.error
    ? {
        status: result.status || 500,
        error: result.error,
      }
    : {
        status: result.status || 200,
        data: rows,
        columns,
        summary: result.summary || `共返回 ${rows.length} 行`,
      };

  // 抽屉内编辑中的变量值（覆盖显示值）；变量集合变化（切换接口/配置）时渲染期重置
  const [draft, setDraft] = useState<Record<string, string>>({});
  const variableKeySet = variables.map((item) => item.key).join('\u0000');
  const [lastKeySet, setLastKeySet] = useState(variableKeySet);
  if (lastKeySet !== variableKeySet) {
    setLastKeySet(variableKeySet);
    setDraft({});
  }

  const draftValues = (): Record<string, string> => {
    const values: Record<string, string> = {};
    for (const item of variables) {
      values[item.key] = draft[item.key] ?? item.value;
    }
    return values;
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div ref={dialogRef} className={styles.panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(event) => event.stopPropagation()}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <strong id={titleId} className={styles.title}>
              <Icons.Activity size={16} />
              {title}
            </strong>
            <div className={styles.chips}>
              <span className={`${styles.statusChip} ${result.error ? styles.statusError : styles.statusOk}`}>
                {result.error ? '执行失败' : '执行成功'}
              </span>
              <span className={styles.metaChip}>HTTP {result.status || (result.error ? 500 : 200)}</span>
              {runTime !== null && <span className={styles.metaChip}>{runTime}ms</span>}
              {!result.error && (
                <span className={styles.metaChip}>{result.summary || `共返回 ${rows.length} 行`}</span>
              )}
            </div>
          </div>
          <button className={styles.closeBtn} type="button" aria-label={closeLabel} data-dialog-autofocus onClick={onClose}>
            <Icons.X size={16} />
          </button>
        </div>

        <div className={styles.body}>
          {/* 变量绑定：置于数据预览之前，支持就地修改并试运行 */}
          {variables.length > 0 && onTrialRun && (
            <section className={styles.section}>
              <div className={styles.varsHead}>
                <p className={styles.sectionTitle}>变量绑定</p>
                <button
                  className={styles.trialBtn}
                  type="button"
                  disabled={trialRunning}
                  onClick={() => onTrialRun(draftValues())}
                >
                  <Icons.Activity size={14} />
                  {trialRunning ? '运行中…' : '试运行'}
                </button>
              </div>
              <div className={styles.bindingRows}>
                {variables.map((item) => (
                  <div key={item.key} className={styles.bindingRow}>
                    <code>{item.key}</code>
                    <span>{item.label || resolvedBindings.find((b) => b.variableKey === item.key)?.source || '入参'}</span>
                    <input
                      className={styles.varInput}
                      type="text"
                      value={draft[item.key] ?? item.value}
                      placeholder="变量值"
                      aria-label={`${item.key} 的值`}
                      disabled={trialRunning}
                      onChange={(event) => setDraft((prev) => ({ ...prev, [item.key]: event.target.value }))}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {result.error ? (
            <section className={styles.section}>
              <pre className={styles.errorBlock}>{result.error}</pre>
            </section>
          ) : (
            <div className={styles.splitGrid}>
              {/* 左：原生返回（数据表格 + 执行命令/缓存详情） */}
              <section className={styles.splitCol}>
                <p className={styles.colHead}>原生返回</p>
                {rows.length === 0 ? (
                  <div className={styles.emptyBlock}>{emptyText}</div>
                ) : (
                  <>
                    <p className={styles.sectionTitle}>数据预览</p>
                    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="数据预览">
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            {columns.map((column) => (
                              <th key={column}>{column}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, rowIndex) => (
                            <tr key={rowIndex}>
                              {columns.map((column) => (
                                <td key={`${rowIndex}-${column}`}>{formatCell(row[column])}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
                {Boolean(meta.previewSql) && (
                  <div className={styles.nativeMeta}>
                    <p className={styles.detailLabel}>执行命令</p>
                    <pre className={styles.codeBlock}>{String(meta.previewSql)}</pre>
                  </div>
                )}
              </section>

              {/* 右：实际接口返回的 JSON */}
              <section className={styles.splitCol}>
                <p className={styles.colHead}>接口返回 JSON</p>
                <pre className={styles.jsonBlock}>{JSON.stringify(responsePreview, null, 2)}</pre>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
