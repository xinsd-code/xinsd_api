'use client';

import { useRouter } from 'next/navigation';
import { copyTextToClipboard } from '@/lib/clipboard';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import CopyCurlButton from '@/components/CopyCurlButton';
import FormSelect from '@/components/FormSelect';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import { officialCurlSpecFromDetail } from '@/lib/curl';
import { JsonObject, contractApi, object, operation, schemaExample, schemaToRows } from '@/lib/api-contracts';
import { apiSourceRoute } from '@/lib/utils';
import { useEscClose } from '@/hooks/use-esc-close';
import { OfficialApiSummary, OfficialApiSourceType, OfficialCallLogStatus } from '@/lib/types';
import PublishDialog from './PublishDialog';
import RepublishDialog from './RepublishDialog';
import styles from './page.module.css';

const SOURCE_LABELS: Record<OfficialApiSourceType, string> = {
  mock: 'Mock',
  'db-api': 'DB API',
  forward: '转发',
  'api-client': 'API 接入',
};

const SOURCE_TAG_STYLES: Record<OfficialApiSourceType, React.CSSProperties> = {
  mock: { background: '#eff6ff', color: '#1d4ed8' },
  'db-api': { background: '#f0fdf4', color: '#15803d' },
  forward: { background: '#fdf4ff', color: '#a21caf' },
  'api-client': { background: '#fff7ed', color: '#c2410c' },
};

type SourceFilter = 'ALL' | OfficialApiSourceType;

const SOURCE_FILTERS: Array<[SourceFilter, string]> = [
  ['ALL', '全部来源'],
  ['mock', 'Mock'],
  ['db-api', 'DB API'],
  ['forward', 'API 转发'],
  ['api-client', 'API 接入'],
];

const PAGE_SIZES = [10, 20, 50];

const groupOf = (item: OfficialApiSummary) => item.apiGroup || '未分组';

/** 来源接口所在页面：mock / db-api / api-forward 均支持 ?edit=<id> 深链定位 */
function sourcePath(item: OfficialApiSummary): string {
  return apiSourceRoute(item.sourceType, item.sourceId);
}

/** 页码列表：首尾页 + 当前页前后各一页，其余以省略号折叠 */
function pageNumbers(current: number, total: number): Array<number | '…'> {
  const pages = [1, total, current - 1, current, current + 1]
    .filter((p, i, arr) => p >= 1 && p <= total && arr.indexOf(p) === i)
    .sort((a, b) => a - b);
  const result: Array<number | '…'> = [];
  pages.forEach((p, i) => {
    if (i > 0 && p - pages[i - 1] > 1) result.push('…');
    result.push(p);
  });
  return result;
}

export default function OfficialApiPage() {
  const router = useRouter();
  const [officialApis, setOfficialApis] = useState<OfficialApiSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showPublish, setShowPublish] = useState(false);
  const [republishTarget, setRepublishTarget] = useState<OfficialApiSummary | null>(null);
  const [esStatus, setEsStatus] = useState<OfficialCallLogStatus | null>(null);
  const [jumpTarget, setJumpTarget] = useState<OfficialApiSummary | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { confirm, confirmDialog } = useConfirm();


  const closeJump = useCallback(() => setJumpTarget(null), []);
  useEscClose(jumpTarget !== null, false, closeJump);
  /** 批量导出接口文档：OpenAPI(JSON) / Markdown，按当前筛选结果导出 */
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  /** 导出清单勾选：打开弹框时默认全选当前筛选结果 */
  const [exportSelected, setExportSelected] = useState<Set<string>>(new Set());
  const closeExport = useCallback(() => setExportOpen(false), []);
  useEscClose(exportOpen, false, closeExport);
  /** 弹框内独立筛选：按名称与分组过滤可见清单（已勾选集合不受筛选影响） */
  const [exportSearch, setExportSearch] = useState('');
  const [exportGroup, setExportGroup] = useState('ALL');
  const openExportDialog = () => {
    setExportSelected(new Set(filteredApis.map((item) => item.id)));
    setExportSearch('');
    setExportGroup('ALL');
    setExportOpen(true);
  };
  const toggleExportVisible = (checked: boolean) => {
    setExportSelected((prev) => {
      const next = new Set(prev);
      for (const item of exportVisible) {
        if (checked) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  };
  const toggleExportItem = (id: string, checked: boolean) => {
    setExportSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  /** 未知 sourceType 时 sourcePath 为空串，两个跳转按钮需禁用 */
  const jumpPath = jumpTarget ? sourcePath(jumpTarget) : '';

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const saveFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const mdCell = (text: string) => String(text || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const fieldTable = (rows: ReturnType<typeof schemaToRows>, indent = '') => {
    if (!rows.length) return `${indent}> 无字段。\n`;
    const lines = [
      `${indent}| 字段 | 类型 | 必填 | 说明 | 示例 |`,
      `${indent}| --- | --- | --- | --- | --- |`,
      ...rows.map((row) => `| ${indent}\`${mdCell(row.path)}\` | ${mdCell(row.type)} | ${row.required ? '必需' : '可选'} | ${mdCell(row.description)} | ${mdCell(row.example)} |`),
    ];
    return lines.join('\n') + '\n';
  };

  const exportDocs = async (format: 'openapi' | 'markdown') => {
    const targets = filteredApis.filter((item) => exportSelected.has(item.id));
    if (!targets.length) return;
    setExportOpen(false);
    setExportBusy(true);
    try {
      const specs: Array<{ item: OfficialApiSummary; spec: JsonObject }> = [];
      let failed = 0;
      for (const item of targets) {
        try {
          const generated = await contractApi<{ specification: JsonObject }>(`/api/api-contracts/generate/${item.id}`);
          specs.push({ item, spec: generated.specification });
        } catch {
          failed += 1;
        }
      }
      if (!specs.length) throw new Error('没有可导出的接口文档（自动生成失败）');
      const today = new Date().toISOString().slice(0, 10);
      if (format === 'openapi') {
        const paths: JsonObject = {};
        for (const { spec } of specs) Object.assign(paths, object(spec.paths));
        const merged: JsonObject = {
          openapi: '3.0.3',
          info: { title: `接口文档导出（${specs.length} 个接口）`, version: today, description: failed ? `${failed} 个接口生成失败已跳过` : '' },
          servers: [{ url: '/' }],
          security: [{ ApiForgeKey: [] }],
          components: { securitySchemes: { ApiForgeKey: { type: 'apiKey', in: 'header', name: 'api-forge-key' } } },
          paths,
        };
        saveFile(JSON.stringify(merged, null, 2), `openapi-apis-${today}.json`, 'application/json');
      } else {
        const sections: string[] = [`# 接口文档导出`, '', `- 导出时间：${today}`, `- 接口数量：${specs.length}${failed ? `（另有 ${failed} 个生成失败已跳过）` : ''}`, ''];
        for (const { item, spec } of specs) {
          const op = operation(spec);
          if (!op) continue;
          const queryRows = op.parameters.filter((param) => param.in === 'query');
          const headerRows = op.parameters.filter((param) => param.in === 'header');
          const bodySchema = object(object(object(op.body.content)['application/json']).schema);
          const primary = Object.entries(op.responses).find(([code]) => !['401', '429', 'default'].includes(code));
          const mediaType = Object.keys(object(object(primary?.[1]).content))[0] || 'application/json';
          const respSchema = object(object(object(primary?.[1]).content)[mediaType]).schema;
          sections.push(`## ${op.method} ${op.path}`, '', `**${String(object(spec.info).title || item.name)}**${item.apiGroup ? `（${item.apiGroup}）` : ''}`, '');
          if (op.config.description) sections.push(String(op.config.description), '');
          sections.push('### 请求参数', '');
          if (queryRows.length) {
            sections.push('#### Query 参数', '');
            sections.push('| 名称 | 类型 | 必填 | 说明 | 示例 |', '| --- | --- | --- | --- | --- |');
            queryRows.forEach((param) => sections.push(`| \`${mdCell(param.name)}\` | ${mdCell(String(object(param.schema).type || 'string'))} | ${param.required ? '必需' : '可选'} | ${mdCell(param.description || '')} | ${mdCell(param.example === undefined ? '' : String(param.example))} |`));
            sections.push('');
          } else sections.push('无 Query 参数。', '');
          if (headerRows.length) {
            sections.push('#### Header 参数', '');
            sections.push('| 名称 | 类型 | 必填 | 说明 | 示例 |', '| --- | --- | --- | --- | --- |');
            headerRows.forEach((param) => sections.push(`| \`${mdCell(param.name)}\` | ${mdCell(String(object(param.schema).type || 'string'))} | ${param.required ? '必需' : '可选'} | ${mdCell(param.description || '')} | ${mdCell(param.example === undefined ? '' : String(param.example))} |`));
            sections.push('');
          } else sections.push('无 Header 参数。', '');
          sections.push('#### Body 参数（application/json）', '');
          if (['GET', 'HEAD'].includes(op.method)) sections.push('当前请求方法不发送请求体。', '');
          else {
            sections.push(fieldTable(schemaToRows(bodySchema)));
            const bodyExample = schemaExample(bodySchema);
            if (bodyExample) sections.push('```json', JSON.stringify(bodyExample, null, 2), '```', '');
          }
          sections.push(`### 返回响应（${primary ? primary[0] : '200'} · ${mediaType}）`, '');
          if (mediaType.includes('event-stream')) sections.push('流式接口响应为文本流，不提供字段表。', '');
          else {
            sections.push(fieldTable(schemaToRows(respSchema, '', false)));
            const respExample = schemaExample(respSchema);
            if (respExample) sections.push('```json', JSON.stringify(respExample, null, 2), '```', '');
          }
          sections.push('---', '');
        }
        saveFile(sections.join('\n'), `api-docs-${today}.md`, 'text/markdown');
      }
      showToast(`已导出 ${specs.length} 份接口文档${failed ? `，${failed} 份生成失败已跳过` : ''}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '导出失败', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const fetchOfficialApis = useCallback(async () => {
    try {
      const res = await fetch('/api/official-apis');
      if (!res.ok) {
        throw new Error(`Failed to fetch official apis: ${res.status}`);
      }
      const data = await res.json();
      setOfficialApis(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch official apis:', error);
      showToast('获取正式接口列表失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const fetchEsStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/official-call-logs/status');
      if (!res.ok) return;
      setEsStatus(await res.json());
    } catch {
      // 状态展示失败不影响主功能
    }
  }, []);

  useEffect(() => {
    fetchOfficialApis();
    fetchEsStatus();
  }, [fetchOfficialApis, fetchEsStatus]);

  const handleToggle = useCallback(async (item: OfficialApiSummary) => {
    try {
      const res = await fetch(`/api/official-apis/${item.id}/toggle`, { method: 'POST' });
      if (!res.ok) throw new Error('Toggle failed');
      setOfficialApis((prev) => prev.map((entry) => (entry.id === item.id ? { ...entry, enabled: !entry.enabled } : entry)));
      showToast(item.enabled ? '接口已下架，对外调用将返回 404' : '接口已上架，对外调用恢复');
    } catch (error) {
      console.error('Toggle failed:', error);
      showToast('切换状态失败', 'error');
    }
  }, [showToast]);

  const handleDelete = useCallback(async (item: OfficialApiSummary) => {
    if (!(await confirm({ message: `确定要下架并删除正式接口「${item.name}」吗？其全部版本记录将一并删除，对外调用立即 404。`, danger: true, confirmText: '下架并删除' }))) return;
    try {
      const res = await fetch(`/api/official-apis/${item.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      showToast('正式接口已删除');
      fetchOfficialApis();
    } catch (error) {
      console.error('Delete failed:', error);
      showToast('删除失败', 'error');
    }
  }, [confirm, fetchOfficialApis, showToast]);

  const handleCopyPath = useCallback(async (item: OfficialApiSummary) => {
    const url = `${window.location.origin}${item.externalPath}`;
    try {
      await copyTextToClipboard(url);
      showToast('调用地址已复制');
    } catch {
      showToast('复制失败，请手动复制', 'error');
    }
  }, [showToast]);

  const searchMatched = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return officialApis;
    return officialApis.filter((item) =>
      item.name.toLowerCase().includes(query) ||
      item.path.toLowerCase().includes(query) ||
      (item.sourceName || '').toLowerCase().includes(query),
    );
  }, [officialApis, searchQuery]);

  const allGroups = useMemo(
    () => Array.from(new Set(officialApis.map(groupOf))).sort(),
    [officialApis],
  );

  /** 来源计数受分组筛选影响，分组计数受来源筛选影响，便于组合筛选时预判结果数 */
  const sourceCounts = useMemo(() => {
    const counts: Record<SourceFilter, number> = { ALL: 0, mock: 0, 'db-api': 0, forward: 0, 'api-client': 0 };
    searchMatched.forEach((item) => {
      if (groupFilter !== 'ALL' && groupOf(item) !== groupFilter) return;
      counts.ALL += 1;
      counts[item.sourceType] += 1;
    });
    return counts;
  }, [searchMatched, groupFilter]);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    searchMatched.forEach((item) => {
      if (sourceFilter !== 'ALL' && item.sourceType !== sourceFilter) return;
      counts[groupOf(item)] = (counts[groupOf(item)] ?? 0) + 1;
    });
    return counts;
  }, [searchMatched, sourceFilter]);

  /** 按分组排序后再分页，保证同组接口在页内连续 */
  const filteredApis = useMemo(() => {
    return searchMatched
      .filter((item) =>
        (groupFilter === 'ALL' || groupOf(item) === groupFilter) &&
        (sourceFilter === 'ALL' || item.sourceType === sourceFilter),
      )
      .sort((a, b) => (groupOf(a) < groupOf(b) ? -1 : groupOf(a) > groupOf(b) ? 1 : 0));
  }, [searchMatched, groupFilter, sourceFilter]);

  const hasActiveFilter = groupFilter !== 'ALL' || sourceFilter !== 'ALL' || Boolean(searchQuery);

  const exportVisible = useMemo(() => filteredApis.filter((item) => {
    const nameOk = !exportSearch.trim()
      || item.name.toLowerCase().includes(exportSearch.trim().toLowerCase())
      || item.path.toLowerCase().includes(exportSearch.trim().toLowerCase());
    const groupOk = exportGroup === 'ALL' || groupOf(item) === exportGroup;
    return nameOk && groupOk;
  }), [filteredApis, exportSearch, exportGroup]);
  const exportGroups = useMemo(() => [...new Set(filteredApis.map(groupOf))], [filteredApis]);
  const totalPages = Math.max(1, Math.ceil(filteredApis.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pageItems = filteredApis.slice(pageStart, pageStart + pageSize);

  const pageGroups: Array<{ name: string; items: OfficialApiSummary[] }> = [];
  pageItems.forEach((item) => {
    const last = pageGroups[pageGroups.length - 1];
    if (last && last.name === groupOf(item)) last.items.push(item);
    else pageGroups.push({ name: groupOf(item), items: [item] });
  });

  const stats = useMemo(() => ({
    total: officialApis.length,
    enabled: officialApis.filter((item) => item.enabled).length,
  }), [officialApis]);

  const resetFilters = () => {
    setSearchQuery('');
    setGroupFilter('ALL');
    setSourceFilter('ALL');
    setPage(1);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '16px' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid var(--color-bg-subtle)', borderTopColor: 'var(--color-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
        <style dangerouslySetInnerHTML={{ __html: `@keyframes spin { to { transform: rotate(360deg); } }` }} />
        <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text-muted)' }}>正在加载正式接口…</p>
      </div>
    );
  }

  return (
    <>
      <div className={styles.pageHead}>
        <div className={styles.pageHeadText}>
          <strong>正式接口</strong>
          <span>从 Mock、DB API、API 转发上架，按版本快照对外服务</span>
        </div>
        <div className={styles.pageHeadActions}>
          {esStatus && (
            <div
              className={styles.esChip}
              title={esStatus.connected ? `调用日志索引：${esStatus.index}` : `调用日志不可用：${esStatus.error ?? '未知原因'}`}
            >
              <span className={`${styles.esDot} ${esStatus.connected ? styles.esDotOk : styles.esDotDown}`} />
              {esStatus.connected ? '调用日志已连接' : '调用日志不可用'}
            </div>
          )}
          <button className="btn btn-primary btn-sm" onClick={() => setShowPublish(true)}>
            <Icons.Plus size={15} />
            上架接口
          </button>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button className="btn btn-secondary btn-sm" disabled={exportBusy || filteredApis.length === 0} title="选择接口清单，批量导出接口文档" onClick={openExportDialog}>
              <Icons.Download size={15} />
              {exportBusy ? '导出中…' : '导出文档'}
            </button>
          </div>
        </div>
      </div>

      <div className={styles.statGrid}>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>全部接口</span>
          <strong className={styles.statValue}>{stats.total}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}><span className={`${styles.statDot} ${styles.statDotOn}`} />开放中</span>
          <strong className={styles.statValue}>{stats.enabled}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}><span className={`${styles.statDot} ${styles.statDotOff}`} />已下架</span>
          <strong className={styles.statValue}>{stats.total - stats.enabled}</strong>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statLabel}>分组</span>
          <strong className={styles.statValue}>{allGroups.length}</strong>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.toolbarRow}>
          <div className={`search-bar ${styles.search}`}>
            <Icons.Search className="search-bar-icon" size={15} />
            <input
              className="search-bar-input"
              placeholder="搜索名称、路径或来源接口..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className={styles.segmented} role="group" aria-label="按来源筛选">
            {SOURCE_FILTERS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`${styles.segment} ${sourceFilter === value ? styles.segmentActive : ''}`}
                aria-pressed={sourceFilter === value}
                onClick={() => {
                  setSourceFilter(value);
                  setPage(1);
                }}
              >
                {label}
                <span className={styles.segmentCount}>{sourceCounts[value]}</span>
              </button>
            ))}
          </div>
          {hasActiveFilter && (
            <button type="button" className={styles.clearBtn} title="清除全部筛选" onClick={resetFilters}>
              <Icons.X size={13} />
              清除筛选
            </button>
          )}
        </div>
        <div className={styles.groupRow}>
          <span className={styles.groupLabel}>
            <Icons.Layers size={12} />
            分组
          </span>
          <div className={styles.groupChips} role="group" aria-label="按分组筛选">
            {[['ALL', '全部分组'] as const, ...allGroups.map((group) => [group, group] as const)].map(([value, label]) => {
              const count = value === 'ALL'
                ? Object.values(groupCounts).reduce((sum, n) => sum + n, 0)
                : groupCounts[value] ?? 0;
              return (
                <button
                  key={value}
                  type="button"
                  className={`${styles.groupChip} ${groupFilter === value ? styles.groupChipActive : ''} ${count === 0 ? styles.groupChipEmpty : ''}`}
                  aria-pressed={groupFilter === value}
                  onClick={() => {
                    setGroupFilter(value);
                    setPage(1);
                  }}
                >
                  {label}
                  <span className={styles.groupChipCount}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {officialApis.length === 0 ? (
        <div className="card" style={{ padding: '80px 40px', textAlign: 'center' }}>
          <div style={{
            width: '64px',
            height: '64px',
            background: 'var(--color-bg-subtle)',
            borderRadius: 'var(--radius-xl)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '24px',
            color: 'var(--color-text-muted)',
          }}>
            <Icons.Globe size={32} />
          </div>
          <h3 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>还没有正式接口</h3>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '24px' }}>
            从 Mock、DB API 或 API 转发上架第一个正式接口，开始对外提供服务。
          </p>
          <button className="btn btn-primary" onClick={() => setShowPublish(true)}>
            <Icons.Plus size={18} />
            上架第一个接口
          </button>
        </div>
      ) : (
        <div className={styles.listCard}>
          {filteredApis.length === 0 && (
            <div className={styles.emptyResult}>
              <Icons.Search size={22} />
              <span>没有符合条件的接口</span>
              <button type="button" className={styles.clearBtn} onClick={resetFilters}>清除筛选</button>
            </div>
          )}
          {pageGroups.map(({ name: group, items }) => (
            <div key={group}>
              {items.map((item) => (
                <div key={item.id} className={`${styles.row} ${item.enabled ? '' : styles.rowOff}`}>
                  <button
                    className={`status-toggle ${item.enabled ? 'active' : ''}`}
                    onClick={() => handleToggle(item)}
                    title={item.enabled ? '点击下架' : '点击上架'}
                  />
                  <div className={`method-badge method-${item.method.toLowerCase()}`}>
                    {item.method}
                  </div>
                  <div className={styles.rowInfo}>
                    <div className={styles.rowTitle}>
                      <button
                        type="button"
                        className={styles.rowName}
                        title="打开接口详情"
                        onClick={() => router.push(`/official-api/${item.id}`)}
                      >
                        {item.name}
                      </button>
                      <span className={styles.versionChip}>
                        <Icons.Layers size={10} />
                        v{item.currentVersion}
                      </span>
                      {!item.enabled && <span className={styles.offChip}>已下架</span>}
                    </div>
                    <div className={styles.rowSubtitle}>
                      <button
                        type="button"
                        className={styles.pathPill}
                        title="复制完整调用地址"
                        onClick={() => handleCopyPath(item)}
                      >
                        <span className={styles.pathPillPrefix}>/open</span>
                        <span className={styles.pathPillText}>{item.path}</span>
                        <span className={styles.copyBtn}>
                          <Icons.Copy size={12} />
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`${styles.sourceTag} ${styles.sourceTagLink}`}
                        style={SOURCE_TAG_STYLES[item.sourceType] ?? {}}
                        title="跳转到来源接口"
                        onClick={(event) => {
                          event.stopPropagation();
                          setJumpTarget(item);
                        }}
                      >
                        {SOURCE_LABELS[item.sourceType] ?? item.sourceType}
                        {item.sourceName ? ` · ${item.sourceName}` : ''}
                      </button>
                      {typeof item.sourceVersion === 'number' && (
                        <span
                          className={styles.sourceTag}
                          style={{ background: 'var(--color-bg-hover)', color: 'var(--color-text-secondary)' }}
                          title={`目前上架内容对应绑定接口的 v${item.sourceVersion}`}
                        >
                          源 v{item.sourceVersion}
                        </span>
                      )}
                      {typeof item.sourceLatestVersion === 'number' && item.sourceLatestVersion > (item.sourceVersion ?? 0) && (
                        <span
                          className={styles.sourceTag}
                          style={{ background: 'var(--color-warning-soft, #fffbeb)', color: '#b45309' }}
                          title={`绑定接口已发布 v${item.sourceLatestVersion}${item.sourceVersion != null ? `，当前上架内容对应 v${item.sourceVersion}` : ''}；可通过「上架新版本」选择新版本上架`}
                        >
                          有新版本 v{item.sourceLatestVersion}
                        </span>
                      )}
                      {item.apiGroup && item.apiGroup !== '未分组' && (
                        <span className={styles.sourceTag} style={{ background: 'var(--color-bg-hover)', color: 'var(--color-text-secondary)' }}>
                          <Icons.Layers size={10} />
                          {item.apiGroup}
                        </span>
                      )}
                      {item.description && <span className={styles.rowDesc}>{item.description}</span>}
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    <CopyCurlButton
                      loadSpec={async () => {
                        const res = await fetch(`/api/official-apis/${item.id}/detail`);
                        if (!res.ok) throw new Error('读取接口详情失败');
                        return officialCurlSpecFromDetail({ ...await res.json(), apiId: item.id });
                      }}
                      onToast={(tip) => showToast(tip)}
                      revokeApiId={item.id}
                    />
                    <button className={`${styles.linkBtn} ${styles.primaryBtn}`} onClick={() => router.push(`/official-api/${item.id}`)}>
                      <Icons.ExternalLink size={13} />
                      查看详情
                    </button>
                    <button
                      className={styles.linkBtn}
                      onClick={() => setRepublishTarget(item)}
                      title="选择绑定接口的版本号，上架为新版本"
                    >
                      上架新版本
                    </button>
                    <button
                      className={`${styles.linkBtn} ${styles.iconBtn}`}
                      onClick={() => handleDelete(item)}
                      title="下架并删除"
                    >
                      <Icons.Trash size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          {filteredApis.length > 0 && (
            <div className={styles.pager}>
              <span className={styles.pagerInfo}>
                第 {pageStart + 1}–{pageStart + pageItems.length} 条，共 {filteredApis.length} 条
              </span>
              <div className={styles.pagerControls}>
                <FormSelect
                  className="form-select"
                  value={String(pageSize)}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  style={{ width: 'auto', height: 30, padding: '0 28px 0 12px', fontSize: 12 }}
                  aria-label="每页条数"
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>{size} 条/页</option>
                  ))}
                </FormSelect>
                <button
                  type="button"
                  className={styles.pageBtn}
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                  aria-label="上一页"
                >
                  <Icons.ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
                </button>
                {pageNumbers(currentPage, totalPages).map((p, i) => (
                  p === '…' ? (
                    <span key={`gap-${i}`} className={styles.pageGap}>…</span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      className={`${styles.pageBtn} ${p === currentPage ? styles.pageBtnActive : ''}`}
                      aria-current={p === currentPage ? 'page' : undefined}
                      onClick={() => setPage(p)}
                    >
                      {p}
                    </button>
                  )
                ))}
                <button
                  type="button"
                  className={styles.pageBtn}
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                  aria-label="下一页"
                >
                  <Icons.ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <PublishDialog
        open={showPublish}
        onClose={() => setShowPublish(false)}
        onPublished={(message) => {
          setShowPublish(false);
          showToast(message);
          fetchOfficialApis();
        }}
      />

      <RepublishDialog
        open={republishTarget !== null}
        officialApi={republishTarget}
        onClose={() => setRepublishTarget(null)}
        onPublished={(message) => {
          setRepublishTarget(null);
          showToast(message);
          fetchOfficialApis();
        }}
      />

      {jumpTarget && (
        <div className="modal-overlay" onClick={closeJump} role="dialog" aria-modal="true" aria-label="跳转到来源接口">
          <div className="modal-content" style={{ maxWidth: 480 }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">跳转到来源接口</h3>
                <p style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>
                  {SOURCE_LABELS[jumpTarget.sourceType] ?? jumpTarget.sourceType} · {jumpTarget.sourceName || jumpTarget.name}
                </p>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={closeJump} aria-label="关闭">
                <Icons.X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {jumpPath
                ? '请选择打开方式：本页跳转会离开当前列表；新窗口打开会保留当前页面。'
                : '该来源类型暂不支持跳转。'}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={closeJump}>取消</button>
              <button
                className="btn btn-secondary"
                disabled={!jumpPath}
                onClick={() => {
                  closeJump();
                  void router.push(jumpPath);
                }}
              >
                本页跳转
              </button>
              <button
                className="btn btn-primary"
                disabled={!jumpPath}
                onClick={() => {
                  closeJump();
                  window.open(jumpPath, '_blank', 'noopener');
                }}
              >
                新窗口打开
              </button>
            </div>
          </div>
        </div>
      )}

      {exportOpen && (
        <div className="modal-overlay" onClick={closeExport} role="dialog" aria-modal="true" aria-label="批量导出接口文档">
          <div className="modal-content" style={{ width: 560, maxWidth: '92vw' }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">批量导出接口文档</h3>
                <p style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>
                  勾选要导出的接口清单（来自当前筛选结果），再选择导出格式。
                </p>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={closeExport} aria-label="关闭">
                <Icons.X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ padding: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 20px', borderBottom: '1px solid var(--color-border)' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                  <Icons.Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)', pointerEvents: 'none' }} />
                  <input
                    className="form-input"
                    placeholder="按名称或路径搜索接口..."
                    value={exportSearch}
                    onChange={(event) => setExportSearch(event.target.value)}
                    style={{ width: '100%', height: 36, paddingLeft: 34, paddingRight: 12 }}
                  />
                </div>
                <div style={{ width: 180, flexShrink: 0 }}>
                  <FormSelect aria-label="按分组筛选" value={exportGroup} onChange={(event) => setExportGroup(event.target.value)}>
                    <option value="ALL">全部分组</option>
                    {exportGroups.map((group) => <option key={group} value={group}>{group}</option>)}
                  </FormSelect>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 20px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)', fontSize: 12.5 }}>
                <span>已选 <strong>{exportSelected.size}</strong> 个接口 · 当前列表 {exportVisible.length} 个</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-ghost btn-sm" disabled={!exportVisible.length} onClick={() => toggleExportVisible(true)}>勾选当前列表</button>
                  <button className="btn btn-ghost btn-sm" disabled={!exportVisible.length} onClick={() => toggleExportVisible(false)}>取消勾选当前列表</button>
                </div>
              </div>
              <div style={{ maxHeight: 360, overflowY: 'auto', padding: '8px 20px', display: 'flex', flexDirection: 'column' }}>
                {exportVisible.length === 0 && (
                  <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>没有匹配的接口。</div>
                )}
                {exportVisible.map((item) => (
                  <label
                    key={item.id}
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 2px', borderBottom: '1px solid var(--color-border-light, var(--color-border))', cursor: 'pointer', fontSize: 13 }}
                  >
                    <input
                      type="checkbox"
                      checked={exportSelected.has(item.id)}
                      onChange={(event) => toggleExportItem(item.id, event.target.checked)}
                      style={{ width: 15, height: 15, accentColor: 'var(--color-primary)', flexShrink: 0 }}
                    />
                    <span className={`method-badge method-${item.method.toLowerCase()}`} style={{ fontSize: 10, flexShrink: 0 }}>{item.method}</span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                      <strong>{item.name}</strong>
                      <code style={{ marginLeft: 8, fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--color-text-secondary)' }}>/open{item.path}</code>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={closeExport}>取消</button>
              <button className="btn btn-secondary" disabled={exportBusy || exportSelected.size === 0} title={exportSelected.size === 0 ? '请先勾选接口' : undefined} onClick={() => void exportDocs('openapi')}>
                <Icons.Download size={14} />
                导出 OpenAPI（.json）
              </button>
              <button className="btn btn-primary" disabled={exportBusy || exportSelected.size === 0} title={exportSelected.size === 0 ? '请先勾选接口' : undefined} onClick={() => void exportDocs('markdown')}>
                <Icons.Download size={14} />
                导出 Markdown（.md）
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDialog}

      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}
    </>
  );
}
