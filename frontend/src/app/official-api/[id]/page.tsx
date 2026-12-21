'use client';

import FormSelect from '@/components/FormSelect';
import { copyTextToClipboard } from '@/lib/clipboard';
import { Icons } from '@/components/Icons';
import JsonBodyEditor from '@/components/JsonBodyEditor';
import CopyCurlButton from '@/components/CopyCurlButton';
import { useConfirm } from '@/components/ConfirmDialog';
import JsonDiffView from '@/components/orchestration/JsonDiffView';
import { useEscClose } from '@/hooks/use-esc-close';
import { officialCurlSpecFromDetail } from '@/lib/curl';
import { sanitizeRedisCacheConfig, validateRedisCacheConfig } from '@/lib/redis-cache-config';
import { DatabaseInstanceSummary, OfficialApiSummary, RedisCacheConfig } from '@/lib/types';
import { apiSourceRoute } from '@/lib/utils';
import DocTab from './DocTab';
import SourceConfigView from './SourceConfigView';
import drawer from './detail.module.css';
import redisStyles from '../../api-forward/page.module.css';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

interface OfficialDetail extends OfficialApiSummary {
  sourceConfig: Record<string, unknown>;
  sourceConfigVersion: number | null;
  sourceConfigComment: string;
  redisConfig?: RedisCacheConfig;
}

interface OfficialVersionInfo {
  id: number;
  version: number;
  comment: string;
  createdAt: string;
  active: boolean;
}

/** hero 跳转按钮的确认弹窗目标：原始接口/调用统计/链路追踪三个按钮共用，支持本页跳转或新窗口打开 */
interface JumpTarget {
  title: string;
  description: string;
  path: string;
}

type TabKey = 'overview' | 'run' | 'doc' | 'versions' | 'orchVersions';

/** 编排来源的正式接口额外展示「编排版本」tab */
function tabsFor(sourceType: string): Array<{ key: TabKey; label: string }> {
  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'overview', label: '接口配置' },
    { key: 'run', label: '运行调试' },
    { key: 'doc', label: '接口文档' },
    { key: 'versions', label: '历史版本' },
  ];
  if (sourceType === 'forward') tabs.push({ key: 'orchVersions', label: '编排版本' });
  return tabs;
}

const SOURCE_LABELS: Record<string, string> = { mock: 'Mock 接口', 'db-api': 'DB API', forward: 'API 编排', 'api-client': 'API 接入' };

function formatTime(value?: string): string {
  if (!value) return '-';
  return value.replace('T', ' ').replace(/\.\d+Z$/, '').replace(/Z$/, '');
}

function prettyJson(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? String((data as { error?: string }).error) : '';
    throw new Error(message || fallback);
  }
  return data as T;
}

interface OrchVersionRow {
  id: number;
  version: number;
  comment: string;
  createdAt: string;
  active: boolean;
}

/**
 * 编排来源的正式接口：查看来源编排接口的版本历史，并支持把编排生效版本回滚到任意历史版本。
 * 回滚只切换编排自身的生效指针（影响编排接口自身的运行时），不改变本正式接口已冻结的快照。
 */
function OrchSourceVersions({ sourceId, sourceName, confirm, showToast }: {
  sourceId: string;
  sourceName: string;
  confirm: (options: { title?: string; message: string; danger?: boolean; confirmText?: string }) => Promise<boolean>;
  showToast: (message: string, type?: 'success' | 'error') => void;
}) {
  const [versions, setVersions] = useState<OrchVersionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(() => {
    if (!sourceId) return;
    setError(null);
    fetch(`/api/forwards/${sourceId}/versions`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`加载编排版本失败（${res.status}）`))))
      .then((data) => setVersions(Array.isArray(data) ? data : []))
      .catch((e: Error) => setError(e.message));
  }, [sourceId]);

  useEffect(() => {
    load();
  }, [load]);

  const rollback = async (row: OrchVersionRow) => {
    if (!(await confirm({
      title: '回滚编排版本',
      message: `将把「${sourceName}」的生效版本切换到 v${row.version}，编排接口自身的运行时立即按该版本执行；本正式接口已冻结的快照不受影响。确认回滚？`,
      danger: true,
      confirmText: '回滚',
    }))) return;
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/forwards/${sourceId}/versions/${row.id}/activate`, { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || '回滚失败');
      showToast(`编排生效版本已回滚到 v${row.version}`);
      load();
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (error) {
    return <div className={drawer.chartState} style={{ color: 'var(--color-danger)' }}>{error}</div>;
  }
  if (versions === null) {
    return <div className={drawer.chartState}>正在加载编排版本…</div>;
  }
  if (versions.length === 0) {
    return <div className={drawer.chartState}>来源编排「{sourceName}」尚未发布任何版本</div>;
  }
  return (
    <section className={`${drawer.panel} ${drawer.panelFlush}`}>
      <div style={{ padding: '10px 16px', fontSize: 12.5, lineHeight: 1.6, color: 'var(--color-text-muted)', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)' }}>
        来源编排「{sourceName}」的版本历史。回滚切换编排自身的生效版本指针（影响编排接口自身的运行时），不影响本正式接口已冻结的快照内容。
      </div>
      {versions.map((row) => (
        <div key={row.id} className={`${drawer.versionRow} ${row.active ? drawer.versionRowActive : ''}`}>
          <span className={drawer.versionDot} />
          <strong className={drawer.versionNo}>v{row.version}</strong>
          {row.active && <span className={`${drawer.statusChip} ${drawer.statusOn}`}><i />生效中</span>}
          <span className={drawer.versionComment}>{row.comment || '（无说明）'}</span>
          <span className={drawer.versionTime}>{formatTime(row.createdAt)}</span>
          <div className={drawer.versionActions}>
            {!row.active && (
              <button className={drawer.ghostBtn} disabled={busyId === row.id} onClick={() => void rollback(row)} title="把编排的生效版本切换到该版本">
                {busyId === row.id ? '回滚中…' : '回滚到生效'}
              </button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export default function OfficialApiDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { confirm, confirmDialog } = useConfirm();

  const [detail, setDetail] = useState<OfficialDetail | null>(null);
  const [versions, setVersions] = useState<OfficialVersionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('overview');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // 运行调试
  const [runQuery, setRunQuery] = useState('');
  const [runBody, setRunBody] = useState('');
  const [sending, setSending] = useState(false);
  const [runResult, setRunResult] = useState<{ status: number; ms: number; body: string } | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  // 历史版本抽屉
  const [drawerVersion, setDrawerVersion] = useState<OfficialVersionInfo | null>(null);
  const [drawerConfig, setDrawerConfig] = useState<Record<string, unknown> | null>(null);
  const [diffVersion, setDiffVersion] = useState<OfficialVersionInfo | null>(null);
  /** 差异基线的实际版本号：中间版本被删除时取现存最大更小版本，可能 ≠ version-1；无更早版本时为 null */
  const [diffBaseline, setDiffBaseline] = useState<number | null>(null);
  const [diffData, setDiffData] = useState<{ before: unknown; after: unknown } | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  // 历史版本试运行：用该版本冻结快照执行（预览口径，不写线上缓存）
  const [trialRunning, setTrialRunning] = useState(false);
  const [trialResult, setTrialResult] = useState<{ status: number | string; time: number; text: string } | null>(null);

  const [jumpTarget, setJumpTarget] = useState<JumpTarget | null>(null);
  const closeJump = useCallback(() => setJumpTarget(null), []);
  useEscClose(jumpTarget !== null, false, closeJump);

  // Redis 结果缓存（正式接口自持配置，全部来源可用；流式响应跳过缓存）
  const [redisConfig, setRedisConfig] = useState<RedisCacheConfig>({ enabled: false });
  const [redisInstances, setRedisInstances] = useState<DatabaseInstanceSummary[]>([]);
  const [savingCache, setSavingCache] = useState(false);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [detail, versions] = await Promise.all([
        fetch(`/api/official-apis/${id}/detail`).then((res) => readJson<OfficialDetail>(res, '获取详情失败')),
        fetch(`/api/official-apis/${id}/versions`).then((res) => readJson<OfficialVersionInfo[]>(res, '获取版本失败')),
      ]);
      setDetail(detail);
      setVersions(versions);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!detail) return;
    setRedisConfig(sanitizeRedisCacheConfig(detail.redisConfig));
  }, [detail]);

  useEffect(() => {
    fetch('/api/database-instances')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('读取数据库实例列表失败'))))
      .then((data) => setRedisInstances((Array.isArray(data) ? data : []).filter((item) => item.type === 'redis')))
      .catch(() => setRedisInstances([]));
  }, []);

  // 运行调试入参预填：原始接口定义了 JSON 请求体（mock 匹配条件 / api-client 模板）时，表单与原始 JSON 直接展示该内容
  useEffect(() => {
    if (!detail) return;
    const raw = detail.sourceConfig?.requestBody;
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      // 空对象模板（含 mock 编辑器遗留的 "{ \n }" 默认值）视为未配置，不预填
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0) return;
    } catch {
      return; // 非法 JSON 不预填，避免调试面板一进来就显示格式错误
    }
    setRunBody(raw);
  }, [detail]);

  const canRun = useMemo(() => Boolean(detail?.externalPath), [detail?.externalPath]);

  // mock 源的流式接口：运行时跳过缓存，配置卡禁用开启
  const streamingSource = useMemo(
    () => detail?.sourceType === 'mock' && Boolean(detail.sourceConfig?.isStream),
    [detail?.sourceType, detail?.sourceConfig]
  );
  const hasRedisSources = redisInstances.length > 0;

  const saveCacheConfig = async () => {
    if (!detail || !id) return;
    const invalid = validateRedisCacheConfig(redisConfig, { hasRedisSource: hasRedisSources });
    if (invalid) {
      showToast(invalid, 'error');
      return;
    }
    setSavingCache(true);
    try {
      const res = await fetch(`/api/official-apis/${id}/cache-config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizeRedisCacheConfig(redisConfig)),
      });
      const data = await readJson<{ redisConfig?: RedisCacheConfig }>(res, '保存缓存配置失败');
      const saved = sanitizeRedisCacheConfig(data.redisConfig);
      setRedisConfig(saved);
      setDetail({ ...detail, redisConfig: saved });
      showToast(saved.enabled ? 'Redis 结果缓存已开启' : 'Redis 结果缓存已关闭');
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setSavingCache(false);
    }
  };

  const sendRequest = async () => {
    if (!detail) return;
    setSending(true);
    setRunError(null);
    const started = performance.now();
    try {
      const query = runQuery.trim().replace(/^\?/, '');
      // 平台内试运行走会话鉴权的管理端点，不需要 api-forge-key；后端按同一运行时执行
      const target = `/api/official-apis/${id}/debug-run${query ? `?${query}` : ''}`;
      const hasBody = !['GET', 'HEAD'].includes(detail.method.toUpperCase()) && runBody.trim();
      const res = await fetch(target, {
        method: detail.method.toUpperCase(),
        headers: hasBody ? { 'Content-Type': 'application/json' } : undefined,
        body: hasBody ? runBody : undefined,
      });
      const text = await res.text();
      setRunResult({ status: res.status, ms: Math.round(performance.now() - started), body: text });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : '请求失败');
      setRunResult(null);
    } finally {
      setSending(false);
    }
  };

  const rollback = async (versionId: number, version: number) => {
    if (!id) return;
    if (!(await confirm({ message: `确认回退到 v${version}？回退会立即切换对外行为。`, danger: true, confirmText: '回退' }))) return;
    try {
      await readJson(
        await fetch(`/api/official-apis/${id}/versions/${versionId}/rollback`, { method: 'POST' }),
        '回退失败',
      );
      showToast(`已回退到 v${version}`);
      void loadDetail();
      setVersions((prev) => prev.map((item) => ({ ...item, active: item.id === versionId })));
    } catch (err) {
      showToast(err instanceof Error ? err.message : '回退失败', 'error');
    }
  };

  const openVersionDrawer = async (version: OfficialVersionInfo) => {
    if (!id) return;
    setDrawerVersion(version);
    setDrawerConfig(null);
    setTrialResult(null);
    setDrawerLoading(true);
    try {
      const data = await readJson<{ config?: Record<string, unknown> }>(
        await fetch(`/api/official-apis/${id}/versions/${version.id}`),
        '获取版本配置失败',
      );
      setDrawerConfig(data.config || {});
    } catch (err) {      showToast(err instanceof Error ? err.message : '获取版本配置失败', 'error');
      setDrawerVersion(null);
    } finally {
      setDrawerLoading(false);
    }
  };

  /**
   * 历史版本试运行：用该版本冻结的快照真实执行一次（预览口径，不读写线上缓存、不计入调用统计）。
   * 按来源类型分发：db-api 走 execute 快照执行；forward/api-client 按后端运行时分发同构的 forwardConfig 执行；
   * mock 直接渲染冻结的响应配置。
   */
  const runVersionTrial = async () => {
    if (!drawerVersion || !drawerConfig || !detail) return;
    setTrialRunning(true);
    setTrialResult(null);
    const started = performance.now();
    try {
      const snapshot = drawerConfig;
      let status: number | string;
      let text: string;
      if (detail.sourceType === 'mock') {
        status = Number(snapshot.responseStatus ?? 200);
        text = String(snapshot.responseBody ?? '');
      } else if (detail.sourceType === 'db-api') {
        const config = { ...snapshot };
        for (const key of ['groupVarsSnapshot', 'targetSnapshot', 'sourceVersionResolved', 'id', 'createdAt', 'updatedAt']) {
          delete config[key];
        }
        const res = await fetch('/api/db-apis/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config, runParams: {} }),
        });
        status = res.status;
        text = JSON.stringify(await res.json().catch(() => null), null, 2);
      } else {
        // forward：官方快照即完整编排配置（含编排设置/targetSnapshot）；api-client：按运行时分发同构构造
        const forwardConfig = detail.sourceType === 'forward'
          ? { ...snapshot, id: `preview-official-${detail.id}-v${drawerVersion.version}` }
          : {
              id: `preview-official-${detail.id}-v${drawerVersion.version}`,
              targetType: 'api-client',
              targetId: detail.sourceId,
              targetSnapshot: snapshot,
              paramBindings: [],
              orchestration: { nodes: [] },
              redisConfig: {},
            };
        const res = await fetch('/api/forwards/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ forwardConfig, runParams: {} }),
        });
        status = res.status;
        text = JSON.stringify(await res.json().catch(() => null), null, 2);
      }
      setTrialResult({ status, time: Math.round(performance.now() - started), text });
    } catch (err) {
      setTrialResult({ status: '错误', time: Math.round(performance.now() - started), text: err instanceof Error ? err.message : '试运行失败' });
    } finally {
      setTrialRunning(false);
    }
  };

  /** 版本差异预览：与相邻的上一版本（中间版本可能已删除，取现存的最大更小版本）快照对比 */
  const openVersionDiff = async (version: OfficialVersionInfo) => {
    if (!id) return;
    setDiffVersion(version);
    setDiffData(null);
    try {
      const prev = versions
        .filter((item) => item.version < version.version)
        .sort((a, b) => b.version - a.version)[0];
      setDiffBaseline(prev?.version ?? null);
      const requests = [
        readJson<{ config?: Record<string, unknown> }>(await fetch(`/api/official-apis/${id}/versions/${version.id}`), '获取版本配置失败'),
      ];
      if (prev) {
        requests.push(readJson<{ config?: Record<string, unknown> }>(await fetch(`/api/official-apis/${id}/versions/${prev.id}`), '获取上一版本失败'));
      }
      const items = await Promise.all(requests);
      setDiffData({ before: items[1]?.config ?? {}, after: items[0]?.config ?? {} });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '获取版本差异失败', 'error');
      setDiffVersion(null);
    }
  };

  const restoreSource = async (version: OfficialVersionInfo) => {
    if (!id) return;
    if (!(await confirm({
      title: '还原来源接口配置',
      message: `将用 v${version.version} 的快照覆盖来源接口「${detail?.sourceName || detail?.sourceId}」的当前配置。来源接口上未同步到正式接口的修改会丢失，确认还原？`,
      danger: true,
      confirmText: '还原配置',
    }))) return;
    try {
      await readJson(
        await fetch(`/api/official-apis/${id}/versions/${version.id}/restore-source`, { method: 'POST' }),
        '还原失败',
      );
      showToast(`已将来源接口还原为 v${version.version} 的配置`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '还原失败', 'error');
    }
  };

  const cloneSource = async (version: OfficialVersionInfo) => {
    if (!id) return;
    if (!(await confirm({
      title: '创建接口备份',
      message: `将按 v${version.version} 的快照新建一个来源接口副本（名称追加「（v${version.version} 备份）」，路径自动加后缀），不会影响原接口。`,
      confirmText: '创建备份',
    }))) return;
    try {
      const result = await readJson<{ newName?: string }>(
        await fetch(`/api/official-apis/${id}/versions/${version.id}/clone-source`, { method: 'POST' }),
        '创建备份失败',
      );
      showToast(`已创建备份接口「${result.newName || '副本'}」，可在对应模块中查看`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建备份失败', 'error');
    }
  };

  const deleteVersion = async (version: OfficialVersionInfo) => {
    if (!id) return;
    if (!(await confirm({ message: `确认删除历史版本 v${version.version}？删除后不可恢复。`, danger: true, confirmText: '删除版本' }))) return;
    try {
      await readJson(
        await fetch(`/api/official-apis/${id}/versions/${version.id}`, { method: 'DELETE' }),
        '删除版本失败',
      );
      showToast(`已删除 v${version.version}`);
      setVersions((prev) => prev.filter((item) => item.id !== version.id));
      if (drawerVersion?.id === version.id) setDrawerVersion(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除版本失败', 'error');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--color-text-muted)', fontSize: 14 }}>
        正在加载正式接口详情…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <p style={{ color: 'var(--color-danger)', fontSize: 14 }}>{error || '接口不存在'}</p>
        <button className="btn btn-secondary" onClick={() => router.push('/official-api')}>返回列表</button>
      </div>
    );
  }

  const sourceJumpPath = apiSourceRoute(detail.sourceType, detail.sourceId);
  /** 绑定接口已发布比当前上架内容更新的版本：列表与详情展示警告 tag */
  const sourceHasNewer = typeof detail.sourceLatestVersion === 'number' && detail.sourceLatestVersion > (detail.sourceVersion ?? 0);
  const sourceNewerTip = `绑定接口已发布 v${detail.sourceLatestVersion}${detail.sourceVersion != null ? `，当前上架内容对应 v${detail.sourceVersion}` : ''}；可通过「上架新版本」选择新版本上架`;
  const sourceNewerTag = sourceHasNewer ? (
    <span
      title={sourceNewerTip}
      style={{ display: 'inline-flex', alignItems: 'center', padding: '1px 9px', borderRadius: 999, background: 'var(--color-warning-soft, #fffbeb)', color: '#b45309', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}
    >
      有新版本 v{detail.sourceLatestVersion}
    </span>
  ) : null;

  return (
    <div className={`${drawer.officialDetailRoot}`} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* 标题栏 */}
      <header className={drawer.hero}>
        <div className={drawer.heroMain}>
          <button className="btn btn-secondary btn-sm" onClick={() => router.push('/official-api')} title="返回列表">
            <Icons.ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
            返回
          </button>
          <div className={`method-badge method-${detail.method.toLowerCase()}`}>{detail.method}</div>
          <div className={drawer.heroText}>
            <div className={drawer.heroTitle}>
              <strong className={drawer.heroName}>{detail.name}</strong>
              <span className={drawer.versionChip}>v{detail.currentVersion}</span>
              <span className={`${drawer.statusChip} ${detail.enabled ? drawer.statusOn : drawer.statusOff}`}>
                {detail.enabled ? '已上架' : '已下架'}
              </span>
              <button
                type="button"
                className={drawer.sourceJumpBtn}
                disabled={!sourceJumpPath}
                title={sourceJumpPath ? '跳转到最新原始接口' : '该来源类型暂不支持跳转'}
                onClick={() =>
                  setJumpTarget({
                    title: '跳转到最新原始接口',
                    description: '将打开来源接口的最新配置（非上架时的版本快照）。本页跳转会离开当前详情；新窗口打开可保留本页。',
                    path: sourceJumpPath,
                  })
                }
              >
                <Icons.ExternalLink size={12} />
                原始接口
              </button>
              <button
                type="button"
                className={drawer.sourceJumpBtn}
                title="在调用追踪中查看该接口的调用量与 QPS 峰值"
                onClick={() =>
                  setJumpTarget({
                    title: '打开调用统计',
                    description: '将打开「调用追踪」的调用统计视图（已按本接口过滤调用量与 QPS 峰值）。本页跳转会离开当前详情；新窗口打开可保留本页。',
                    path: `/official-trace?view=stats&apiId=${id}`,
                  })
                }
              >
                <Icons.Activity size={12} />
                调用统计
              </button>
              <button
                type="button"
                className={drawer.sourceJumpBtn}
                title="在调用追踪中查看该接口的调用记录与链路"
                onClick={() =>
                  setJumpTarget({
                    title: '打开链路追踪',
                    description: '将打开「调用追踪」的链路追踪视图（已按本接口过滤调用记录）。本页跳转会离开当前详情；新窗口打开可保留本页。',
                    path: `/official-trace?view=calls&apiId=${id}`,
                  })
                }
              >
                <Icons.Zap size={12} />
                链路追踪
              </button>
            </div>
            <div className={drawer.heroMeta}>
              <span className={drawer.pathText}>{detail.externalPath}</span>
              <button
                className="btn btn-ghost btn-sm"
                style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                onClick={() => {
                  copyTextToClipboard(`${window.location.origin}${detail.externalPath}`)
                    .then(() => showToast('地址已复制'))
                    .catch(() => showToast('复制失败,请手动复制', 'error'));
                }}
              >
                <Icons.Copy size={11} />
                复制
              </button>
              <CopyCurlButton loadSpec={() => officialCurlSpecFromDetail({ ...detail, apiId: detail.id })} onToast={(tip) => showToast(tip)} />
              <span className={drawer.metaDot} />
              <span>
                {SOURCE_LABELS[detail.sourceType] || detail.sourceType} · {detail.sourceName || detail.sourceId}
                {typeof detail.sourceVersion === 'number' ? ` · 源 v${detail.sourceVersion}` : ''}
              </span>
              {sourceNewerTag}
              <span className={drawer.metaDot} />
              <span>{detail.apiGroup || '未分组'}</span>
              <span className={drawer.metaDot} />
              <span>更新于 {formatTime(detail.updatedAt)}</span>
            </div>
          </div>
        </div>
        <nav className={drawer.tabBar} role="tablist">
          {tabsFor(detail.sourceType).map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className={`${drawer.tabBtn} ${tab === item.key ? drawer.tabBtnActive : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* 内容区 */}
      <div className={drawer.content}>
        {tab === 'overview' && (
          <div className={drawer.tabPane}>
            <section className={drawer.panel}>
              <div className={drawer.panelHead}>
                <div className={drawer.panelTitle}>基础信息</div>
              </div>
              <dl className={drawer.infoGrid}>
                <div><dt>来源类型</dt><dd>{SOURCE_LABELS[detail.sourceType] || detail.sourceType}</dd></div>
                <div><dt>来源接口</dt><dd>{detail.sourceName || detail.sourceId}</dd></div>
                {typeof detail.sourceVersion === 'number' && (
                  <div>
                    <dt>源接口版本</dt>
                    <dd style={{ display: 'flex', alignItems: 'center', gap: 8 }} title="目前上架内容对应绑定接口历史版本中的该版本">
                      v{detail.sourceVersion}
                      {sourceNewerTag}
                    </dd>
                  </div>
                )}
                <div><dt>所属分组</dt><dd>{detail.apiGroup || '未分组'}</dd></div>
                <div><dt>对外路径</dt><dd><code className={drawer.cfgMono}>{detail.externalPath}</code></dd></div>
                <div><dt>创建时间</dt><dd>{formatTime(detail.createdAt)}</dd></div>
                <div><dt>更新时间</dt><dd>{formatTime(detail.updatedAt)}</dd></div>
                {detail.description && (
                  <div className={drawer.infoSpan}><dt>描述</dt><dd>{detail.description}</dd></div>
                )}
              </dl>
            </section>
            <section className={drawer.panel}>
              <div className={drawer.panelHead}>
                <div>
                  <div className={drawer.panelTitle}>生效版本配置</div>
                  <div className={drawer.panelHint}>
                    v{detail.sourceConfigVersion ?? '-'} · {SOURCE_LABELS[detail.sourceType] || detail.sourceType} 快照
                    {detail.sourceConfigComment ? ` · ${detail.sourceConfigComment}` : ''}
                    {typeof detail.sourceVersion === 'number' ? ` · 源接口 v${detail.sourceVersion}` : ''}
                  </div>
                </div>
              </div>
              <SourceConfigView sourceType={detail.sourceType} config={detail.sourceConfig} />
            </section>
            <section className={drawer.panel}>
              <div className={drawer.panelHead}>
                <div>
                  <div className={drawer.panelTitle}>Redis 结果缓存</div>
                  <div className={drawer.panelHint}>
                    按入参生成缓存 Key（<code>{`${detail.id}:${redisConfig.keyRule || '规则'}`}</code> + 参数指纹），命中直接返回缓存结果
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {streamingSource && <span className={drawer.panelHint}>流式响应跳过缓存</span>}
                  <label className={redisStyles.redisToggle}>
                    <span className={`${redisStyles.redisStatusBadge} ${redisConfig.enabled ? redisStyles.redisStatusEnabled : redisStyles.redisStatusDisabled}`}>
                      {redisConfig.enabled ? '缓存已开启' : hasRedisSources ? '默认关闭' : '未接入 Redis 数据源'}
                    </span>
                    <input
                      type="checkbox"
                      checked={redisConfig.enabled}
                      disabled={!hasRedisSources || streamingSource}
                      onChange={(event) => {
                        if (event.target.checked && !hasRedisSources) {
                          showToast('暂无 Redis 数据源，请先前往「数据库实例」配置', 'error');
                          return;
                        }
                        setRedisConfig(sanitizeRedisCacheConfig({ ...redisConfig, enabled: event.target.checked }));
                      }}
                      style={{ width: 16, height: 16 }}
                    />
                  </label>
                </div>
              </div>
              {!hasRedisSources ? (
                <div className={redisStyles.redisEmptyState}>
                  <div className={redisStyles.redisEmptyIcon}>
                    <Icons.Info size={16} />
                  </div>
                  <div className={redisStyles.redisEmptyContent}>
                    <strong>请先接入 Redis 数据源</strong>
                    <span>当前没有可用的 Redis 实例，因此暂时不能开启结果缓存。</span>
                  </div>
                </div>
              ) : redisConfig.enabled && (
                <div style={{ padding: 16 }}>
                  <div className={redisStyles.redisConfigGrid}>
                    <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="form-label">选择 Redis 数据源</label>
                      <FormSelect
                        className="form-select"
                        value={redisConfig.instanceId || ''}
                        onChange={(event) => setRedisConfig(sanitizeRedisCacheConfig({ ...redisConfig, instanceId: event.target.value }))}
                      >
                        <option value="">-- 请选择数据源 --</option>
                        {redisInstances.map((instance) => (
                          <option key={instance.id} value={instance.id}>
                            {instance.name} · {instance.connectionUriDisplay || instance.connectionUri}
                          </option>
                        ))}
                      </FormSelect>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Redis Key 规则</label>
                      <textarea
                        className={`${redisStyles.redisRuleEditor} form-input`}
                        placeholder={'如: profile:{{userId}}\n或: order:{{$.order.id}}:{{items[0].sku}}'}
                        value={redisConfig.keyRule || ''}
                        onChange={(event) => setRedisConfig(sanitizeRedisCacheConfig({ ...redisConfig, keyRule: event.target.value }))}
                      />
                      <div className={redisStyles.redisRuleHints}>
                        <span><code>{'{{userId}}'}</code> 读取普通参数</span>
                        <span><code>{'{{$.user.id}}'}</code> 读取 JSON 入参</span>
                        <span>缓存 Key：<code>{`${detail.id}:${redisConfig.keyRule || '...'}:参数指纹`}</code></span>
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">过期时间 (秒)</label>
                      <input
                        type="number"
                        className="form-input"
                        placeholder="如: 3600 (一小时)"
                        min={1}
                        value={redisConfig.expireSeconds || ''}
                        onChange={(event) => setRedisConfig(
                          sanitizeRedisCacheConfig({
                            ...redisConfig,
                            expireSeconds: event.target.value ? Number.parseInt(event.target.value, 10) : undefined,
                          })
                        )}
                      />
                      <div className={redisStyles.redisExpireHint}>留空默认 300 秒；同一入参组合共享一份缓存。</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                    <button className="btn btn-primary" disabled={savingCache} onClick={() => void saveCacheConfig()}>
                      {savingCache ? '保存中…' : '保存缓存配置'}
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === 'orchVersions' && (
          <div className={drawer.tabPane}>
            <OrchSourceVersions
              sourceId={detail.sourceId}
              sourceName={detail.sourceName || detail.sourceId}
              confirm={confirm}
              showToast={showToast}
            />
          </div>
        )}

        {tab === 'run' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
            <div style={{ padding: 24, borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)', flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ display: 'flex', flex: 1, background: 'white', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                  <div style={{ width: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRight: '1px solid var(--color-border)', fontWeight: 700, fontSize: 13, color: 'var(--color-text-secondary)' }}>
                    {detail.method}
                  </div>
                  <input
                    className="form-input"
                    style={{ flex: 1, border: 'none', fontFamily: 'var(--font-mono)', fontSize: 13 }}
                    value={detail.externalPath}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </div>
                <button className="btn btn-primary" style={{ width: 120, height: 42 }} disabled={sending || !canRun} onClick={() => void sendRequest()}>
                  {sending ? <div style={{ width: 16, height: 16, border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} /> : <Icons.Zap size={18} />}
                  {sending ? '' : '发送请求'}
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
              <div style={{ flex: 1, borderRight: '1px solid var(--color-border)', overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
                  Query 参数
                  <input
                    className="form-input"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
                    placeholder="如 keyword=apple&limit=10"
                    value={runQuery}
                    onChange={(event) => setRunQuery(event.target.value)}
                  />
                </label>
                {!['GET', 'HEAD'].includes(detail.method.toUpperCase()) && (
                  <JsonBodyEditor
                    value={runBody}
                    onChange={setRunBody}
                    mode="run"
                    title="JSON Body"
                    emptyHint="当前请求体为空。可在表单中新增字段，或切到「原始 JSON」直接输入。"
                    height={260}
                  />
                )}
                {runError && <p style={{ margin: 0, color: 'var(--color-danger)', fontSize: 13 }}>{runError}</p>}
              </div>
              <div style={{ flex: 1, background: 'var(--color-bg-subtle)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {runResult ? (
                  <>
                    <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white' }}>
                      <div style={{ display: 'flex', gap: 16 }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>响应状态</span>
                          <span style={{ fontSize: 14, fontWeight: 800, color: runResult.status < 400 ? 'var(--color-success)' : 'var(--color-danger)' }}>
                            {runResult.status}
                          </span>
                        </div>
                        <div style={{ width: 1, height: 24, background: 'var(--color-border)', alignSelf: 'center' }} />
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>耗时</span>
                          <span style={{ fontSize: 14, fontWeight: 800 }}>{runResult.ms} ms</span>
                        </div>
                      </div>
                      <button className="btn btn-secondary btn-sm" onClick={() => setRunResult(null)}>清除结果</button>
                    </div>
                    <pre style={{ flex: 1, margin: 0, padding: 16, overflow: 'auto', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {prettyJson(runResult.body) || '(空响应)'}
                    </pre>
                  </>
                ) : (
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--color-text-muted)' }}>
                    <Icons.Monitor size={44} strokeWidth={1} />
                    <span style={{ fontSize: 14, fontWeight: 600 }}>发送请求后在这里查看响应（会记入调用记录）</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'doc' && <DocTab detail={detail} showToast={showToast} />}

        {tab === 'versions' && (
          <div className={drawer.tabPane}>
            <section className={`${drawer.panel} ${drawer.panelFlush}`}>
              {versions.length === 0 && <div className={drawer.chartState}>暂无版本记录</div>}
              {versions.map((version) => (
                <div key={version.id} className={`${drawer.versionRow} ${version.active ? drawer.versionRowActive : ''}`}>
                  <span className={drawer.versionDot} />
                  <strong className={drawer.versionNo}>v{version.version}</strong>
                  {version.active && <span className={`${drawer.statusChip} ${drawer.statusOn}`}><i />生效中</span>}
                  <span className={drawer.versionComment}>{version.comment || '（无说明）'}</span>
                  <span className={drawer.versionTime}>{formatTime(version.createdAt)}</span>
                  <div className={drawer.versionActions}>
                    <button className={drawer.ghostBtn} onClick={() => void openVersionDrawer(version)}>查看配置</button>
                    {version.version > 1 && (
                      <button className={drawer.ghostBtn} onClick={() => void openVersionDiff(version)}>对比差异</button>
                    )}
                    <button className={drawer.ghostBtn} onClick={() => void restoreSource(version)} title="用该版本快照覆盖来源接口当前配置">还原配置</button>
                    <button className={drawer.ghostBtn} onClick={() => void cloneSource(version)} title="按该版本快照新建来源接口副本">创建备份</button>
                    {!version.active && (
                      <>
                        <button className={drawer.ghostBtn} onClick={() => void rollback(version.id, version.version)}>切换到此版本</button>
                        <button className={`${drawer.ghostBtn} ${drawer.dangerBtn}`} onClick={() => void deleteVersion(version)}>删除</button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>

      {drawerVersion && (
        <div className={drawer.drawerOverlay} onClick={() => setDrawerVersion(null)}>
          <aside className={drawer.drawerPanel} onClick={(event) => event.stopPropagation()}>
            <div className={drawer.drawerHead}>
              <strong className={drawer.drawerHeadStrong}>版本配置 · v{drawerVersion.version}</strong>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDrawerVersion(null)}>关闭</button>
            </div>
            <div className={drawer.drawerBody}>
              <div className={drawer.drawerMeta}>
                <span>版本说明：{drawerVersion.comment || '（无说明）'}</span>
                <span>创建时间：{formatTime(drawerVersion.createdAt)}</span>
              </div>
              {drawerLoading ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>正在加载版本配置…</p>
              ) : detail ? (
                <>
                  <SourceConfigView sourceType={detail.sourceType} config={drawerConfig || {}} />
                  {/* 试运行：用该版本冻结快照执行一次，不影响线上与调用统计 */}
                  <div style={{ borderTop: '1px solid var(--color-border)', marginTop: 4, paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 800 }}>试运行此版本</span>
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        disabled={trialRunning}
                        onClick={() => void runVersionTrial()}
                        title={detail.sourceType === 'mock' ? 'Mock 源直接渲染该版本冻结的响应' : '以该版本冻结的快照执行一次（空入参，不计入调用统计）'}
                      >
                        {trialRunning ? '执行中…' : '试运行'}
                      </button>
                    </div>
                    <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
                      {detail.sourceType === 'mock'
                        ? 'Mock 源无执行逻辑，试运行直接展示该版本冻结的响应体。'
                        : '以该版本冻结的快照执行一次（空入参，预览口径，不读写线上缓存、不计入调用统计）。'}
                    </p>
                    {trialResult && (
                      <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)', fontSize: 12, fontWeight: 700 }}>
                          <span style={{ color: (typeof trialResult.status === 'number' && trialResult.status < 400) ? 'var(--color-success)' : 'var(--color-danger)' }}>
                            {typeof trialResult.status === 'number' ? `HTTP ${trialResult.status}` : trialResult.status}
                          </span>
                          <span>{trialResult.time} ms</span>
                        </div>
                        {trialResult.text.includes('安全策略') && (
                          <p style={{ margin: 0, padding: '8px 12px', fontSize: 12, lineHeight: 1.6, color: '#9a3412', background: '#fff7ed' }}>
                            出站调试只放行平台自身的 /mock 地址与公网地址；指向本机其他端口或内网服务的地址会被安全策略拦截。
                          </p>
                        )}
                        <pre style={{ margin: 0, padding: 12, maxHeight: 260, overflow: 'auto', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: '#fff' }}>
                          {trialResult.text}
                        </pre>
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </aside>
        </div>
      )}

      {diffVersion && (
        <div className={drawer.drawerOverlay} onClick={() => setDiffVersion(null)}>
          <aside className={drawer.drawerPanel} onClick={(event) => event.stopPropagation()}>
            <div className={drawer.drawerHead}>
              <strong className={drawer.drawerHeadStrong}>
                版本差异 · {diffBaseline == null ? '无更早版本' : `v${diffBaseline} → v${diffVersion.version}`}
              </strong>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDiffVersion(null)}>关闭</button>
            </div>
            <div className={drawer.drawerBody}>
              <div className={drawer.drawerMeta}>
                <span>
                  {diffBaseline == null
                    ? `v${diffVersion.version} 是现存最早的发布版本，无更早版本可对比（左侧为空）。`
                    : `左侧为 v${diffBaseline} 快照，右侧为 v${diffVersion.version}；红色行被替换/移除，绿色行新增/改动。`}
                </span>
              </div>
              {diffData ? (
                <JsonDiffView before={diffData.before} after={diffData.after} />
              ) : (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>正在加载差异…</p>
              )}
            </div>
          </aside>
        </div>
      )}

      {jumpTarget && (
        <div className="modal-overlay" onClick={closeJump} role="dialog" aria-modal="true" aria-label={jumpTarget.title}>
          <div className="modal-content" style={{ maxWidth: 480 }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="modal-title">{jumpTarget.title}</h3>
                <p style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>
                  {SOURCE_LABELS[detail.sourceType] || detail.sourceType} · {detail.sourceName || detail.sourceId}
                </p>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={closeJump} aria-label="关闭">
                <Icons.X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {jumpTarget.description}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={closeJump}>取消</button>
              <button
                className="btn btn-secondary"
                onClick={() => {
                  closeJump();
                  void router.push(jumpTarget.path);
                }}
              >
                本页跳转
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  closeJump();
                  window.open(jumpTarget.path, '_blank', 'noopener');
                }}
              >
                新窗口打开
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
