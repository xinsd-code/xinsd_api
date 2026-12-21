'use client';

import { useCallback, useEffect, useState } from 'react';
import FormSelect from '@/components/FormSelect';
import styles from './page.module.css';

interface AuditLogItem {
  id: string;
  actor: string | null;
  agentTokenId?: string | null;
  workspaceId: string | null;
  module: string;
  action: string;
  target: string;
  status: number;
  createdAt: string;
}

const MODULE_OPTIONS = [
  { value: '', label: '全部模块' },
  { value: 'mocks', label: 'Mock 接口' },
  { value: 'db-apis', label: 'DB API' },
  { value: 'forwards', label: 'API 编排' },
  { value: 'api-clients', label: 'API 接入' },
  { value: 'official-apis', label: '正式接口' },
  { value: 'project-apps', label: '项目应用' },
  { value: 'runtime-keys', label: '临时密钥' },
  { value: 'database-instances', label: '数据库实例' },
  { value: 'webhooks', label: 'Webhook' },
];

const ACTION_LABELS: Record<string, string> = {
  create: '创建',
  update: '更新',
  delete: '删除',
  toggle: '启停',
  'rotate-key': '重置密钥',
  publish: '发布',
  revoke: '撤销',
  import: '导入',
  test: '测试',
};

const PAGE_SIZE = 20;

export default function AuditLogPage() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [module, setModule] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPage: number, nextModule: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(nextPage), size: String(PAGE_SIZE) });
      if (nextModule) params.set('module', nextModule);
      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : '加载审计日志失败');
      setItems(Array.isArray(body.items) ? body.items : []);
      setTotal(Number(body.total) || 0);
      setPage(nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载审计日志失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1, '');
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const statusLabel = (status: number) => (status >= 200 && status < 300 ? '成功' : status >= 400 && status < 500 ? '拒绝' : '异常');

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <strong>审计日志</strong>
          <span>管理台全部变更操作的追溯记录（不记录请求内容，密钥类载荷永不落库）</span>
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.filterBar}>
          <FormSelect
            className="form-select"
            value={module}
            onChange={(event) => {
              setModule(event.target.value);
              void load(1, event.target.value);
            }}
            style={{ width: 180 }}
            searchable
          >
            {MODULE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </FormSelect>
          <span className={styles.totalHint}>共 {total} 条</span>
        </div>

        {loading ? (
          <div className={styles.empty}>正在加载…</div>
        ) : error ? (
          <div className={styles.empty}>{error}</div>
        ) : items.length === 0 ? (
          <div className={styles.empty}>还没有审计记录</div>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" style={{ width: 170 }}>时间</th>
                <th scope="col" style={{ width: 110 }}>操作人</th>
                <th scope="col" style={{ width: 110 }}>模块</th>
                <th scope="col" style={{ width: 90 }}>动作</th>
                <th scope="col">目标</th>
                <th scope="col" style={{ width: 70 }}>结果</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className={styles.mono}>{item.createdAt}</td>
                  <td>{item.actor || '-'}{item.agentTokenId && <div>Agent 令牌 {item.agentTokenId}</div>}</td>
                  <td>{MODULE_OPTIONS.find((option) => option.value === item.module)?.label || item.module}</td>
                  <td>{ACTION_LABELS[item.action] || item.action}</td>
                  <td className={`${styles.mono} ${styles.targetCell}`} title={item.target}>{item.target}</td>
                  <td>
                    <span className={statusLabel(item.status) === '成功' ? styles.statusOk : styles.statusBad}>
                      {statusLabel(item.status)} {item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {totalPages > 1 && (
          <div className={styles.pager}>
            <button className="btn btn-secondary btn-sm" type="button" disabled={page <= 1 || loading} onClick={() => void load(page - 1, module)}>
              上一页
            </button>
            <span className={styles.pageInfo}>第 {page} / {totalPages} 页</span>
            <button className="btn btn-secondary btn-sm" type="button" disabled={page >= totalPages || loading} onClick={() => void load(page + 1, module)}>
              下一页
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
