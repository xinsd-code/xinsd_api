'use client';

import { useEffect, useMemo, useState } from 'react';
import styles from '../orchestration.module.css';

function ScalarValue({ value }: { value: unknown }) {
  if (value === null) return <span className={styles.jsonTreeNull}>null</span>;
  switch (typeof value) {
    case 'string':
      return <span className={styles.jsonTreeString}>&quot;{value}&quot;</span>;
    case 'number':
      return <span className={styles.jsonTreeNumber}>{String(value)}</span>;
    case 'boolean':
      return <span className={styles.jsonTreeBoolean}>{String(value)}</span>;
    default:
      return <span className={styles.jsonTreeNull}>{String(value)}</span>;
  }
}

function containerEntries(value: object): [string, unknown][] {
  return Array.isArray(value)
    ? value.map((item, index) => [String(index), item] as [string, unknown])
    : Object.entries(value as Record<string, unknown>);
}

/** 递归收集容器路径：depth ≥ minDepth 的对象/数组路径加入 out（含 root 的空路径） */
function collectContainerPaths(value: unknown, path: string, depth: number, minDepth: number, out: string[]) {
  if (value === null || typeof value !== 'object' || out.length > 1000) return;
  if (depth >= minDepth) {
    out.push(path);
  }
  for (const [key, item] of containerEntries(value)) {
    if (item !== null && typeof item === 'object') {
      collectContainerPaths(item, path ? `${path}.${key}` : key, depth + 1, minDepth, out);
    }
  }
}

function TreeNode({
  label,
  path,
  value,
  collapsedSet,
  onToggle,
}: {
  label: string;
  path: string;
  value: unknown;
  collapsedSet: Set<string>;
  onToggle: (path: string) => void;
}) {
  const isContainer = value !== null && typeof value === 'object';
  const entries = isContainer ? containerEntries(value as object) : [];
  const summary = Array.isArray(value) ? `Array(${entries.length})` : `Object{${entries.length}}`;

  if (!isContainer) {
    return (
      <div className={styles.jsonTreeRow}>
        <span className={styles.jsonTreeKey}>{label}:</span>{' '}
        <ScalarValue value={value} />
      </div>
    );
  }

  const open = !collapsedSet.has(path);
  return (
    <div>
      <button type="button" className={styles.jsonTreeToggle} onClick={() => onToggle(path)}>
        <span className={styles.jsonTreeArrow}>{open ? '▾' : '▸'}</span>
        <span className={styles.jsonTreeKey}>{label}:</span>
        <span className={styles.jsonTreeSummary}>{open ? summary : `${summary} …`}</span>
      </button>
      {open && (
        <div className={styles.jsonTreeIndent}>
          {entries.length === 0 ? (
            <div className={styles.jsonTreeRow}>
              <span className={styles.jsonTreeSummary}>{Array.isArray(value) ? '[] 空数组' : '{} 空对象'}</span>
            </div>
          ) : (
            entries.map(([key, item]) => (
              <TreeNode
                key={key}
                label={key}
                path={path ? `${path}.${key}` : key}
                value={item}
                collapsedSet={collapsedSet}
                onToggle={onToggle}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** 调试结果 JSON 树：节点可点击收拢展开，顶部工具条支持一键全部展开/收拢，默认展开前 defaultOpenDepth 层 */
export default function JsonTree({
  data,
  defaultOpenDepth = 2,
}: {
  data: unknown;
  defaultOpenDepth?: number;
}) {
  const defaultCollapsed = useMemo(() => {
    const out: string[] = [];
    collectContainerPaths(data, '', 0, defaultOpenDepth, out);
    return new Set(out);
  }, [data, defaultOpenDepth]);

  const [collapsedSet, setCollapsedSet] = useState<Set<string>>(defaultCollapsed);
  useEffect(() => {
    setCollapsedSet(defaultCollapsed);
  }, [defaultCollapsed]);

  const allContainerPaths = useMemo(() => {
    const out: string[] = [];
    collectContainerPaths(data, '', 0, 0, out);
    return out;
  }, [data]);

  const onToggle = (path: string) => {
    setCollapsedSet((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  return (
    <div className={styles.jsonTree}>
      {allContainerPaths.length > 1 && (
        <div className={styles.jsonTreeToolbar}>
          <button type="button" className={styles.jsonTreeToolbarBtn} onClick={() => setCollapsedSet(new Set())}>
            展开全部
          </button>
          <button type="button" className={styles.jsonTreeToolbarBtn} onClick={() => setCollapsedSet(new Set(allContainerPaths))}>
            收拢全部
          </button>
        </div>
      )}
      <TreeNode label="root" path="" value={data} collapsedSet={collapsedSet} onToggle={onToggle} />
    </div>
  );
}
