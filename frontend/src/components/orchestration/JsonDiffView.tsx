'use client';

import { useMemo } from 'react';
import styles from '../orchestration.module.css';

interface DiffRow {
  left: string | null;
  right: string | null;
  /** removed: 编排前有、编排后没有（红）；added: 编排后新增或改动（绿） */
  kind: 'same' | 'removed' | 'added';
}

/**
 * 行级 LCS 对齐：相同行并排，仅左侧存在的行标 removed，仅右侧存在的行标 added。
 * 超过上限时退化为逐行 zip，避免超大 JSON 的 O(n*m) 开销。
 */
function alignLines(leftLines: string[], rightLines: string[]): DiffRow[] {
  const n = leftLines.length;
  const m = rightLines.length;
  if (n * m > 250_000) {
    const rows: DiffRow[] = [];
    for (let i = 0; i < Math.max(n, m); i += 1) {
      const left = i < n ? leftLines[i] : null;
      const right = i < m ? rightLines[i] : null;
      rows.push({ left, right, kind: left === right ? 'same' : left == null ? 'added' : 'removed' });
    }
    return rows;
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = leftLines[i] === rightLines[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (leftLines[i] === rightLines[j]) {
      rows.push({ left: leftLines[i], right: rightLines[j], kind: 'same' });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ left: leftLines[i], right: null, kind: 'removed' });
      i += 1;
    } else {
      rows.push({ left: null, right: rightLines[j], kind: 'added' });
      j += 1;
    }
  }
  while (i < n) {
    rows.push({ left: leftLines[i], right: null, kind: 'removed' });
    i += 1;
  }
  while (j < m) {
    rows.push({ left: null, right: rightLines[j], kind: 'added' });
    j += 1;
  }
  return rows;
}

function lineClass(row: DiffRow, side: 'left' | 'right', highlight: boolean): string {
  if (!highlight || row.kind === 'same') return styles.jsonDiffLine;
  if (row.kind === 'removed') return side === 'left' ? `${styles.jsonDiffLine} ${styles.jsonDiffRemoved}` : styles.jsonDiffLine;
  return side === 'right' ? `${styles.jsonDiffLine} ${styles.jsonDiffAdded}` : styles.jsonDiffLine;
}

/** 原始输出与编排后输出的并排对照；highlight 为 true 时编排后新增/改动标绿、编排前有而编排后没有的标红，否则只平铺展示 JSON。 */
export default function JsonDiffView({ before, after, highlight = true }: { before: unknown; after: unknown; highlight?: boolean }) {
  const rows = useMemo(() => {
    const left = JSON.stringify(before ?? null, null, 2).split('\n');
    const right = JSON.stringify(after ?? null, null, 2).split('\n');
    return alignLines(left, right);
  }, [before, after]);

  const removedCount = rows.filter((row) => row.kind === 'removed').length;
  const addedCount = rows.filter((row) => row.kind === 'added').length;

  return (
    <div className={styles.jsonDiff}>
      {highlight && (
        <div className={styles.jsonDiffLegend}>
          <span className={`${styles.jsonDiffLegendItem} ${styles.jsonDiffRemoved}`}>编排前有、编排后移除 {removedCount} 行</span>
          <span className={`${styles.jsonDiffLegendItem} ${styles.jsonDiffAdded}`}>编排后新增或改动 {addedCount} 行</span>
        </div>
      )}
      <div className={styles.jsonDiffColumns}>
        <div className={styles.jsonDiffColumn}>
          {rows.map((row, index) => (
            <div key={index} className={lineClass(row, 'left', highlight)}>
              {highlight && <span className={styles.jsonDiffMark}>{row.kind === 'removed' ? '-' : ''}</span>}
              <span>{row.left ?? ''}</span>
            </div>
          ))}
        </div>
        <div className={styles.jsonDiffColumn}>
          {rows.map((row, index) => (
            <div key={index} className={lineClass(row, 'right', highlight)}>
              {highlight && <span className={styles.jsonDiffMark}>{row.kind === 'added' ? '+' : ''}</span>}
              <span>{row.right ?? ''}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
