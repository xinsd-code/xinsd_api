'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { OrchestrationNode, OrchestrationNodeType } from '@/lib/types';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

/** 节点类型对应的链路色点（与画布节点标签同色系） */
const CHAIN_DOT_COLOR: Record<OrchestrationNodeType, string> = {
  filter: styles.chainDotFilter,
  map: styles.chainDotMap,
  compute: styles.chainDotCompute,
  sort: styles.chainDotSort,
  join: styles.chainDotMap, output: styles.chainDotCompute,
  fetch: styles.chainDotFetch,
};

/**
 * 一键美化下方的缩略节点链路：紧凑列表（参考侧边栏样式）。
 * 每行左侧类型色点 + 节点名，hover 时行底色变浅并显示删除按钮；
 * 上下拖动排序（带插入位置指示线）；拖出列表视为删除，与 × 一样统一走删除确认。
 */
export default function ChainBreadcrumb({
  nodes,
  labelOf,
  onReorder,
  onRemove,
}: {
  nodes: OrchestrationNode[];
  labelOf: (node: OrchestrationNode) => string;
  onReorder: (from: number, to: number) => void;
  onRemove: (id: string) => void;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ index: number; node: OrchestrationNode } | null>(null);

  const pointerInsideList = (x: number, y: number) => {
    const rect = listRef.current?.getBoundingClientRect();
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  };

  const insertionIndexFrom = (clientY: number) => {
    const list = listRef.current;
    if (!list) return nodes.length;
    const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-chain-chip]'));
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return i;
    }
    return rows.length;
  };

  // 拖动期间跟踪指针，只负责插入位置指示线；drop/dragend 用事件自带的坐标判定，
  // 不依赖这里的状态，避免最后一次 dragover 还没触发渲染时拿到旧位置
  useEffect(() => {
    if (dragIndex == null) return;
    const onDragOver = (event: DragEvent) => {
      setDropIndex(pointerInsideList(event.clientX, event.clientY)
        ? insertionIndexFrom(event.clientY)
        : null);
    };
    window.addEventListener('dragover', onDragOver);
    return () => window.removeEventListener('dragover', onDragOver);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragIndex, nodes.length]);

  const handleContainerDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const dragged = dragStateRef.current;
    setDragIndex(null);
    setDropIndex(null);
    dragStateRef.current = null;
    if (!dragged) return;
    const target = insertionIndexFrom(event.clientY);
    if (target === dragged.index || target === dragged.index + 1) return;
    onReorder(dragged.index, target > dragged.index ? target - 1 : target);
  };

  const handleDragEnd = (event: React.DragEvent) => {
    const dragged = dragStateRef.current;
    setDragIndex(null);
    setDropIndex(null);
    dragStateRef.current = null;
    if (!dragged) return;
    if (!pointerInsideList(event.clientX, event.clientY)) onRemove(dragged.node.id);
  };

  const dropLine = dropIndex != null && dragIndex != null
    ? <span className={styles.chainDropLine} />
    : null;

  return (
    <div
      className={styles.chainBreadcrumb}
      data-chain-breadcrumb=""
      title="节点链路：上下拖动排序，拖出列表或悬停点 × 删除节点"
    >
      <button
        type="button"
        className={styles.chainHeader}
        onClick={() => setExpanded((current) => !current)}
        title={expanded ? '收拢节点链路' : '展开节点链路'}
      >
        <span className={styles.chainHeaderTitle}>节点链路 · {nodes.length}</span>
        <span className={`${styles.chainHeaderChevron}${expanded ? ` ${styles.chainHeaderChevronOpen}` : ''}`}>
          <Icons.ChevronRight size={14} />
        </span>
      </button>
      {expanded && (
        <div
          ref={listRef}
          className={styles.chainList}
          onDragOver={handleContainerDragOver}
          onDrop={handleDrop}
        >
          <div className={styles.chainEndpointRow}>
            <span className={styles.chainEndpointDot} />
            <span className={styles.chainEndpointText}>INPUT</span>
          </div>
          {nodes.map((node, index) => (
            <Fragment key={node.id}>
              {dropIndex === index && dropLine}
              <div
                data-chain-chip=""
                draggable
                onDragStart={(event) => {
                  event.stopPropagation();
                  event.dataTransfer.effectAllowed = 'move';
                  dragStateRef.current = { index, node };
                  setDragIndex(index);
                }}
                onDragEnd={handleDragEnd}
                className={`${styles.chainRow}${dragIndex === index ? ` ${styles.chainChipDragging}` : ''}`}
                title={labelOf(node)}
              >
                <span className={`${styles.chainDot} ${CHAIN_DOT_COLOR[node.type] || ''}`} />
                <span className={styles.chainRowLabel}>{labelOf(node)}</span>
                <button
                  type="button"
                  className={styles.chainChipDelete}
                  title="删除该节点"
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => { event.stopPropagation(); onRemove(node.id); }}
                >
                  <Icons.X size={11} />
                </button>
              </div>
            </Fragment>
          ))}
          {dropIndex === nodes.length && dropLine}
          <div className={styles.chainEndpointRow}>
            <span className={`${styles.chainEndpointDot} ${styles.chainEndpointDotOutput}`} />
            <span className={styles.chainEndpointText}>OUTPUT</span>
          </div>
        </div>
      )}
    </div>
  );
}
