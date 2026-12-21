'use client';

import { useState } from 'react';
import { copyTextToClipboard } from '@/lib/clipboard';
import { CustomParamDef, ParamBinding } from '@/lib/types';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

export default function ParamsPanel({
  customParams,
  previewParams,
  paramBindings,
  onValueChange,
}: {
  customParams: CustomParamDef[];
  previewParams: Record<string, string>;
  paramBindings: ParamBinding[];
  /** 展开后填入本次试运行使用的入参值；留空表示使用该入参的默认值 */
  onValueChange?: (key: string, value: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const copyRef = (key: string) => {
    const text = `{{$param.${key}}}`;
    copyTextToClipboard(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((current) => current === key ? null : current), 1500);
  };

  const toggleExpand = (param: CustomParamDef) => {
    setExpandedKey((current) => {
      const next = current === param.key ? null : param.key;
      if (next) {
        setDrafts((currentDrafts) => ({ ...currentDrafts, [param.key]: previewParams[param.key] ?? '' }));
      }
      return next;
    });
  };

  const handleValueInput = (param: CustomParamDef, raw: string) => {
    setDrafts((current) => ({ ...current, [param.key]: raw }));
    // 留空视为使用默认入参值
    onValueChange?.(param.key, raw === '' ? (param.defaultValue || '') : raw);
  };

  return (
    <div className={styles.paramsPanel}>
      <button type="button" className={styles.paramsPanelHeader} onClick={() => setOpen((current) => !current)}>
        <span className={styles.paramsPanelTitle}>
          <Icons.Info size={14} />
          接口入参
          <span className={styles.paramsPanelCount}>{customParams.length}</span>
        </span>
        <span className={styles.paramsPanelToggle}>{open ? '收起' : '展开'}</span>
      </button>
      {open && (
        customParams.length === 0 ? (
          <div className={styles.paramsPanelEmpty}>当前转发未定义入参。可在“输入参数定义”里添加后，在节点中用 <code>{'{{$param.key}}'}</code> 引用。</div>
        ) : (
          <div className={styles.paramsPanelList}>
            {customParams.map((param) => {
              const bound = paramBindings.filter((binding) => binding.customParamKey === param.key).map((binding) => binding.targetParamKey);
              const current = previewParams[param.key];
              const expanded = expandedKey === param.key;
              return (
                <div key={param.key} className={styles.paramsPanelItem}>
                  <button
                    type="button"
                    className={styles.paramsPanelItemHead}
                    onClick={() => toggleExpand(param)}
                    title={expanded ? '收起入参值填写' : '填写本次试运行使用的入参值'}
                  >
                    <span className={styles.paramsPanelItemMain}>
                      <span className={styles.paramsPanelKey}>{param.key}</span>
                      <span className={styles.paramsPanelType}>{param.type}</span>
                      {param.description && <span className={styles.paramsPanelDesc}>{param.description}</span>}
                    </span>
                    <Icons.ChevronRight size={14} className={`${styles.paramsPanelChevron} ${expanded ? styles.paramsPanelChevronOpen : ''}`} />
                  </button>
                  {expanded && onValueChange && (
                    <div className={styles.paramsPanelValueRow}>
                      <input
                        type="text"
                        className="form-input"
                        value={drafts[param.key] ?? ''}
                        placeholder={param.defaultValue ? `留空使用默认值 ${param.defaultValue}` : '留空表示不传值'}
                        onChange={(event) => handleValueInput(param, event.target.value)}
                      />
                    </div>
                  )}
                  <div className={styles.paramsPanelItemMeta}>
                    <span>当前值：{current === undefined || current === '' ? (param.defaultValue ? `默认 ${param.defaultValue}` : '未填写') : current}</span>
                    {bound.length > 0 && <span>已绑定到目标参数 {bound.join('、')}</span>}
                  </div>
                  <button type="button" className={styles.paramsPanelCopy} onClick={() => copyRef(param.key)} title="复制引用表达式">
                    {copiedKey === param.key ? <Icons.Check size={12} /> : <Icons.Copy size={12} />}
                    <span>{copiedKey === param.key ? '已复制' : `{{$param.${param.key}}}`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
