'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import styles from './import-openapi-dialog.module.css';

interface ImportResultItem {
  id?: string;
  name?: string;
  method?: string;
  path?: string;
  reason?: string;
}

interface ImportOpenApiDialogProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
  onImported: () => void;
}

/** 从 OpenAPI 3 文档（JSON/YAML）批量创建 Mock 草稿：响应样例取 example，其次按 schema 合成 */
export default function ImportOpenApiDialog({ open, onClose, onToast, onImported }: ImportOpenApiDialogProps) {
  const [content, setContent] = useState('');
  const [apiGroup, setApiGroup] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{ created: ImportResultItem[]; skipped: ImportResultItem[] } | null>(null);

  useEffect(() => {
    if (open) {
      setContent('');
      setApiGroup('');
      setResult(null);
      setImporting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !importing) onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [importing, onClose, open]);

  const submit = useCallback(async () => {
    if (!content.trim()) {
      onToast('请粘贴 OpenAPI 文档内容', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await fetch('/api/mocks/import-openapi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, apiGroup: apiGroup.trim() || undefined }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : '导入失败');
      }
      const created = Array.isArray(body?.created) ? body.created : [];
      const skipped = Array.isArray(body?.skipped) ? body.skipped : [];
      setResult({ created, skipped });
      if (created.length > 0) {
        onImported();
        onToast(`已导入 ${created.length} 个 Mock 草稿${skipped.length > 0 ? `，跳过 ${skipped.length} 条` : ''}`);
      } else if (skipped.length > 0) {
        onToast(`全部 ${skipped.length} 条被跳过（路径冲突或解析失败）`, 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      setImporting(false);
    }
  }, [apiGroup, content, onImported, onToast]);

  if (!open) return null;

  return (
    <div className={styles.overlay} onClick={importing ? undefined : onClose} role="dialog" aria-modal="true" aria-label="导入 OpenAPI">
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()}>
        <div className={styles.head}>
          <div>
            <strong>导入 OpenAPI</strong>
            <span>解析 OpenAPI 3 文档（JSON / YAML），按每个 operation 创建 Mock 草稿</span>
          </div>
          <button className={styles.closeBtn} type="button" aria-label="关闭" onClick={onClose} disabled={importing}>
            <Icons.X size={15} />
          </button>
        </div>
        <div className={styles.body}>
          <div className={styles.field}>
            <label className={styles.label}>分组（可选，默认「导入 OpenAPI」）</label>
            <input
              type="text"
              className="form-input"
              placeholder="例如：订单服务"
              value={apiGroup}
              disabled={importing}
              onChange={(event) => setApiGroup(event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label}>OpenAPI 文档</label>
            <textarea
              className={styles.textarea}
              placeholder={'粘贴 OpenAPI 3 JSON 或 YAML，例如：\nopenapi: 3.0.3\npaths:\n  /users/{id}:\n    get:\n      summary: 查询用户\n      responses:\n        "200":\n          content:\n            application/json:\n              schema: ...'}
              value={content}
              disabled={importing}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
            />
          </div>
          {result && (
            <div className={styles.result}>
              {result.created.length > 0 && (
                <div className={styles.resultSection}>
                  <div className={styles.resultTitle}>已创建 {result.created.length}</div>
                  {result.created.map((item, index) => (
                    <div key={index} className={styles.resultRow}>
                      <span className={`${styles.methodTag} method-${String(item.method).toLowerCase()}`}>{item.method}</span>
                      <span className={styles.resultPath}>{item.path}</span>
                    </div>
                  ))}
                </div>
              )}
              {result.skipped.length > 0 && (
                <div className={styles.resultSection}>
                  <div className={styles.resultTitle}>已跳过 {result.skipped.length}</div>
                  {result.skipped.map((item, index) => (
                    <div key={index} className={styles.resultRow}>
                      <span className={`${styles.methodTag} method-${String(item.method).toLowerCase()}`}>{item.method}</span>
                      <span className={styles.resultPath}>{item.path}</span>
                      <span className={styles.resultReason}>{item.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <div className={styles.footer}>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={importing}>
            {result ? '完成' : '取消'}
          </button>
          <button className="btn btn-primary" type="button" disabled={importing || !content.trim()} onClick={() => void submit()}>
            {importing ? '导入中…' : '开始导入'}
          </button>
        </div>
      </div>
    </div>
  );
}
