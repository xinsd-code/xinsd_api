'use client';

import { useState } from 'react';
import { OrchestrationNodeType } from '@/lib/types';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

const STORAGE_KEY = 'orchestration.nodeDrawer';

export interface NodeTypeMeta {
  icon: React.ReactNode;
  label: string;
  color: string;
}

const NODE_TYPE_DESC: Record<OrchestrationNodeType, { desc: string; tag: string }> = {
  filter: { desc: '按规则保留或排除指定字段', tag: 'Filter' },
  map: { desc: '重命名/搬移字段，或并入 $source 数据', tag: 'Map' },
  compute: { desc: '计算派生新值或注入常量', tag: 'Compute' },
  sort: { desc: '数组多字段排序与截取限制', tag: 'Sort' },
  join: { desc: '按键关联两个数组', tag: 'Join' }, output: { desc: '选择结果字段', tag: 'Output' },
  fetch: { desc: '请求其他数据源并写入 $source 变量', tag: 'Fetch' },
};

interface NodeDrawerProps {
  types: [OrchestrationNodeType, NodeTypeMeta][];
  onAdd: (type: OrchestrationNodeType) => void;
}

export default function NodeDrawer({ types, onAdd }: NodeDrawerProps) {
  const [expanded, setExpanded] = useState(() => (
    typeof window === 'undefined' || window.localStorage.getItem(STORAGE_KEY) !== 'closed'
  ));

  const toggle = () => {
    setExpanded((current) => {
      const next = !current;
      window.localStorage.setItem(STORAGE_KEY, next ? 'open' : 'closed');
      return next;
    });
  };

  return (
    <aside className={`${styles.nodeDrawer} ${expanded ? styles.nodeDrawerOpen : styles.nodeDrawerClosed}`}>
      <div className={styles.nodeDrawerHeader}>
        {expanded ? (
          <div className={styles.nodeDrawerHeaderLeft}>
            <div className={styles.nodeDrawerHeaderIcon}>
              <Icons.Layers size={15} />
            </div>
            <div className={styles.nodeDrawerHeaderTexts}>
              <span className={styles.nodeDrawerTitle}>节点组件</span>
              <span className={styles.nodeDrawerSubtitle}>组件库</span>
            </div>
          </div>
        ) : (
          <div className={styles.nodeDrawerHeaderIconMini} title="节点组件库">
            <Icons.Layers size={16} />
          </div>
        )}
        <button
          type="button"
          className={styles.nodeDrawerToggle}
          onClick={toggle}
          title={expanded ? '收起组件栏' : '展开组件栏'}
        >
          <Icons.ChevronRight
            size={15}
            style={{
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
          />
        </button>
      </div>

      <div className={styles.nodeDrawerBody}>
        {expanded && (
          <div className={styles.nodeDrawerSectionLabel}>
            <span>可用处理节点</span>
            <span className={styles.nodeCountChip}>{types.length}</span>
          </div>
        )}

        <div className={expanded ? styles.nodeTypeList : styles.nodeTypeRail}>
          {types.map(([type, meta]) => {
            const extra = NODE_TYPE_DESC[type];
            return (
              <button
                key={type}
                type="button"
                className={styles.nodeTypeCard}
                title={meta.label}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData('application/x-orch-type', type);
                  event.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onAdd(type)}
              >
                <div className={`${styles.nodeTypeIconBox} ${styles[meta.color]}`}>
                  {meta.icon}
                </div>
                {expanded && (
                  <div className={styles.nodeTypeCardContent}>
                    <div className={styles.nodeTypeCardHeader}>
                      <span className={styles.nodeTypeCardTitle}>{meta.label}</span>
                      <span className={styles.nodeTypeCardTag}>{extra.tag}</span>
                    </div>
                    <span className={styles.nodeTypeCardDesc}>{extra.desc}</span>
                  </div>
                )}
                {expanded && (
                  <span className={styles.nodeTypeAddIcon} title="添加节点">
                    <Icons.Plus size={13} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {expanded && (
          <div className={styles.nodeDrawerTip}>
            <div className={styles.nodeDrawerTipIcon}>
              <Icons.Info size={13} />
            </div>
            <div className={styles.nodeDrawerTipText}>
              点击或拖入节点，会追加到 OUTPUT 之前。
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
