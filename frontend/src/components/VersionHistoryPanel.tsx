'use client';

import { useCallback, useEffect, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import ErrorDialog from './ErrorDialog';
import JsonDiffView from './orchestration/JsonDiffView';
import { canonicalize } from '@/lib/canonical-json';
import SourceConfigView from '@/app/official-api/[id]/SourceConfigView';
import { resolveVariables } from '@/lib/utils';
import { Icons } from './Icons';
import type { KeyValuePair, ModuleVersion } from '@/lib/types';
import type { VersionedModule } from './ApiVersionSelect';
import styles from './version-history-panel.module.css';

/** 模块 → 来源类型（SourceConfigView 按来源类型切换可视化分支） */
const MODULE_SOURCE_TYPE: Record<VersionedModule, string> = {
  'api-client': 'api-client',
  'db-apis': 'db-api',
  forwards: 'forward',
};

/** 调试结果：status 为数字（HTTP 码）或文本（错误类别），text 为格式化响应 */
interface DebugResult {
  status: number | string;
  time: number;
  text: string;
}

/** 试运行可填参数（按版本冻结的定义生成） */
interface DebugField {
  key: string;
  label: string;
  value: string;
  kind: 'header' | 'param' | 'runParam';
}

interface VersionHistoryPanelProps {
  module: VersionedModule;
  apiId: string;
  /** 编排模块：展示「生效中」徽标与「设为生效」操作 */
  activateEnabled?: boolean;
  /** 版本列表变化后由页面调用刷新详情（还原/切换/删除都会改主表或指针） */
  onChanged?: () => void;
  /** 当前已保存配置（与后端版本快照同构）：提供后版本行出现「与当前对比」 */
  currentConfig?: Record<string, unknown> | null;
}

/** ISO 时间转友好展示：1 小时内相对时间，否则绝对时间 */
function formatTime(iso?: string): string {
  if (!iso) return '-';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return '刚刚';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} 分钟前`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)} 小时前`;
  return iso.replace('T', ' ').slice(0, 19);
}

/** 三模块（API接入/DB API/编排）的「版本」tab：全页展示版本卡片；发布入口在编辑页头部的「发布」按钮 */
export default function VersionHistoryPanel({ module, apiId, activateEnabled = false, onChanged, currentConfig = null }: VersionHistoryPanelProps) {
  const { confirm, confirmDialog } = useConfirm();
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerVersion, setDrawerVersion] = useState<ModuleVersion | null>(null);
  const [drawerConfig, setDrawerConfig] = useState<Record<string, unknown> | null>(null);
  const [diffVersion, setDiffVersion] = useState<ModuleVersion | null>(null);
  const [diffData, setDiffData] = useState<{ before: unknown; after: unknown } | null>(null);
  /** 差异抽屉模式：prev=与上一版本比，current=与当前已保存配置比 */
  const [diffMode, setDiffMode] = useState<'prev' | 'current'>('prev');
  const [debugRunning, setDebugRunning] = useState(false);
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null);
  const [debugError, setDebugError] = useState<string | null>(null);
  /** 试运行可填参数：请求头/Query（api-client）、自定义入参（db-api/编排） */
  const [debugFields, setDebugFields] = useState<DebugField[]>([]);
  const [debugBody, setDebugBody] = useState<string | null>(null);
  /** 编排版本调试需要当前接口定义（方法/路径）与自定义入参（不入版本快照） */
  const [liveForward, setLiveForward] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(() => {
    if (!apiId) return;
    setLoading(true);
    fetch(`/api/${module}/${apiId}/versions`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`加载版本列表失败（${res.status}）`))))
      .then((data: ModuleVersion[]) => setVersions(Array.isArray(data) ? data : []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [module, apiId]);

  useEffect(() => {
    load();
  }, [load]);

  const openDrawer = (version: ModuleVersion) => {
    setDrawerVersion(version);
    setDrawerConfig(null);
    setDebugResult(null);
    setDebugError(null);
    setDebugFields([]);
    setDebugBody(null);
    setLiveForward(null);
    fetch(`/api/${module}/${apiId}/versions/${version.id}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`加载版本配置失败（${res.status}）`))))
      .then((data: ModuleVersion) => {
        const config = data.config ?? {};
        setDrawerConfig(config);
        void prepareDebugFields(config);
      })
      .catch((e: Error) => setError(e.message));
  };

  /** 按版本冻结的定义生成试运行可填参数（请求头/Query/请求体/自定义入参） */
  const prepareDebugFields = async (config: Record<string, unknown>) => {
    if (module === 'db-apis') {
      const params = Array.isArray(config.customParams) ? config.customParams : [];
      setDebugFields(
        params
          .filter((p): p is { key: string; description?: string; defaultValue?: string } => !!p && typeof p === 'object' && typeof p.key === 'string' && p.key.trim() !== '')
          .map((p) => ({ key: p.key, label: p.description ? `${p.key} · ${p.description}` : p.key, value: p.defaultValue || '', kind: 'runParam' as const })),
      );
      setDebugBody(null);
      return;
    }
    if (module === 'forwards') {
      // 编排版本只冻结编排设置：自定义入参取当前接口定义
      try {
        const live: Record<string, unknown> = await (await fetch(`/api/forwards/${apiId}`)).json();
        setLiveForward(live);
        const params = Array.isArray(live.customParams) ? live.customParams : [];
        setDebugFields(
          (params as Array<Record<string, unknown>>)
            .filter((p) => !!p && typeof p.key === 'string' && p.key.trim() !== '')
            .map((p) => ({
              key: String(p.key),
              label: typeof p.description === 'string' && p.description ? `${p.key} · ${p.description}` : String(p.key),
              value: typeof p.defaultValue === 'string' ? p.defaultValue : '',
              kind: 'runParam' as const,
            })),
        );
      } catch {
        setDebugFields([]);
      }
      setDebugBody(null);
      return;
    }
    // api-client：请求头 + Query 参数 + 请求体（非 GET）
    const fields: DebugField[] = [];
    (Array.isArray(config.requestHeaders) ? config.requestHeaders : [])
      .filter((h): h is { key: string; value?: string } => !!h && typeof h === 'object' && typeof h.key === 'string' && h.key.trim() !== '')
      .forEach((h) => fields.push({ key: h.key, label: `请求头 · ${h.key}`, value: h.value || '', kind: 'header' }));
    (Array.isArray(config.requestParams) ? config.requestParams : [])
      .filter((p): p is { key: string; value?: string } => !!p && typeof p === 'object' && typeof p.key === 'string' && p.key.trim() !== '')
      .forEach((p) => fields.push({ key: p.key, label: `Query · ${p.key}`, value: p.value || '', kind: 'param' }));
    setDebugFields(fields);
    const reqMethod = String(config.method || 'GET').toUpperCase();
    setDebugBody(reqMethod !== 'GET' && reqMethod !== 'HEAD' ? String(config.requestBody || '{}') : null);
  };

  /**
   * 历史版本本地调试：用该版本冻结的配置 + 页内填写的参数真实执行一次（预览口径，不读写线上缓存）。
   * db-api 走 execute 快照执行；api-client 按冻结请求定义经代理发送（分组变量按当前取值解析）；
   * 编排用当前接口定义（方法/路径）+ 冻结编排设置执行。
   */
  const runVersionDebug = async () => {
    if (!drawerVersion || !drawerConfig || !apiId) return;
    setDebugRunning(true);
    setDebugError(null);
    setDebugResult(null);
    const started = Date.now();
    try {
      let status: number | string;
      let text: string;
      if (module === 'db-apis') {
        const runParams = Object.fromEntries(debugFields.filter((f) => f.kind === 'runParam').map((f) => [f.key, f.value]));
        const res = await fetch('/api/db-apis/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: drawerConfig, runParams }),
        });
        const data = await res.json().catch(() => null);
        status = res.status;
        // 只展示接口实际返回体：剔除 _meta（引擎/SQL/绑定等调试元数据）
        if (data && typeof data === 'object') {
          delete data._meta;
        }
        text = JSON.stringify(data, null, 2);
      } else if (module === 'forwards') {
        // 编排版本只冻结编排设置：接口定义（方法/路径/名称/分组）取当前值合并后执行
        const live = liveForward || (await (await fetch(`/api/forwards/${apiId}`)).json());
        const forwardConfig = {
          id: `preview-version-${drawerVersion.version}`,
          name: live.name,
          method: live.method,
          path: live.path,
          apiGroup: live.apiGroup,
          ...drawerConfig,
        };
        const runParams = Object.fromEntries(debugFields.filter((f) => f.kind === 'runParam').map((f) => [f.key, f.value]));
        const res = await fetch('/api/forwards/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ forwardConfig, runParams }),
        });
        const data = await res.json().catch(() => null);
        // 试运行只展示调用方实际收到的内容：剔除 execute 信封（status/headers/meta），状态码取目标真实状态
        status = data && typeof data.status === 'number' ? data.status : res.status;
        const payload = data && typeof data === 'object' && !Array.isArray(data) && 'data' in data && 'meta' in data ? data.data : data;
        text = JSON.stringify(payload, null, 2);
      } else {
        // api-client：按冻结请求定义 + 页内填写值构造请求，分组变量按当前取值解析后经代理发送
        const cfg = drawerConfig as {
          url?: string; method?: string; apiGroup?: string;
        };
        const reqMethod = String(cfg.method || 'GET').toUpperCase();
        const groupName = cfg.apiGroup || '未分组';
        let vars: Array<{ key?: unknown; value?: unknown }> = [];
        try {
          const gData = await (await fetch(`/api/groups/${encodeURIComponent(groupName)}/variables`)).json();
          if (Array.isArray(gData)) vars = gData;
        } catch {}
        const resolve = (text: string | undefined) => resolveVariables(String(text ?? ''), vars as KeyValuePair[]);
        let finalUrl = resolve(cfg.url);
        debugFields.filter((f) => f.kind === 'param').forEach((f) => {
          try {
            const urlObj = new URL(finalUrl);
            urlObj.searchParams.append(f.key, resolve(f.value));
            finalUrl = urlObj.toString();
          } catch {
            finalUrl += (finalUrl.includes('?') ? '&' : '?') + `${encodeURIComponent(f.key)}=${encodeURIComponent(resolve(f.value))}`;
          }
        });
        const headersConfig: Record<string, string> = {};
        debugFields.filter((f) => f.kind === 'header').forEach((f) => { headersConfig[f.key] = resolve(f.value); });
        let finalBody: string | undefined;
        if (reqMethod !== 'GET' && reqMethod !== 'HEAD' && debugBody !== null) {
          finalBody = resolve(debugBody);
          if (!headersConfig['Content-Type'] && !headersConfig['content-type']) headersConfig['Content-Type'] = 'application/json';
        }
        // 同源目标（如 /mock/** 流式接口）：直接请求并逐块读取，保留真实的流式返回体验
        if (finalUrl.startsWith(`${window.location.origin}/`)) {
          const res = await fetch(finalUrl, { method: reqMethod, headers: headersConfig, body: finalBody });
          const contentType = res.headers.get('content-type') || '';
          if (res.body && contentType.includes('text/event-stream')) {
            setDebugResult({ status: res.status, time: Date.now() - started, text: '' });
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              setDebugResult((prev) => (prev ? { ...prev, text: prev.text + decoder.decode(value, { stream: true }) } : prev));
            }
            return;
          }
          const text = await res.text();
          setDebugResult({ status: res.status, time: Date.now() - started, text });
          return;
        }
        // 跨域目标经代理整段返回：SSE 响应按原始文本展示（不做信封 JSON 序列化）
        const res = await fetch('/api/proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: finalUrl, method: reqMethod, headers: headersConfig, requestBody: finalBody }),
        });
        const data = await res.json().catch(() => null);
        status = typeof data?.status === 'number' ? data.status : res.status;
        const contentType = typeof data?.headers?.['content-type'] === 'string' ? data.headers['content-type'] : '';
        // 试运行只展示目标接口实际返回内容：剔除代理信封（status/headers/time）
        text = contentType.includes('text/event-stream') ? String(data?.data ?? '') : JSON.stringify(data?.data ?? data, null, 2);
      }
      setDebugResult({ status, time: Date.now() - started, text });
    } catch (e) {
      setDebugError((e as Error).message);
    } finally {
      setDebugRunning(false);
    }
  };

  /** 与上一版本（version-1）的配置差异预览 */
  const openDiff = (version: ModuleVersion) => {
    setDiffVersion(version);
    setDiffMode('prev');
    setDiffData(null);
    const prev = versions.find((item) => item.version === version.version - 1);
    const requests = [fetch(`/api/${module}/${apiId}/versions/${version.id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('加载当前版本失败'))))];
    if (prev) {
      requests.push(fetch(`/api/${module}/${apiId}/versions/${prev.id}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('加载上一版本失败')))));
    }
    Promise.all(requests)
      .then((items: ModuleVersion[]) => {
        setDiffData({ before: canonicalize(items[1]?.config ?? {}), after: canonicalize(items[0]?.config ?? {}) });
      })
      .catch((e: Error) => setError(e.message));
  };

  /** 与当前已保存配置的差异预览：左=该版本快照，右=编辑区当前已保存内容 */
  const openDiffWithCurrent = (version: ModuleVersion) => {
    setDiffVersion(version);
    setDiffMode('current');
    setDiffData(null);
    fetch(`/api/${module}/${apiId}/versions/${version.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('加载当前版本失败'))))
      .then((data: ModuleVersion) => {
        setDiffData({ before: canonicalize(data.config ?? {}), after: canonicalize(currentConfig ?? {}) });
      })
      .catch((e: Error) => setError(e.message));
  };

  const restore = async (version: ModuleVersion) => {
    if (!(await confirm({ message: `将把 v${version.version} 的配置写回编辑区并覆盖当前已保存配置，生效行为不变（${activateEnabled ? '生效指针不动' : '引用处按版本号继续取该版本'}）。确定还原？`, confirmText: '还原到编辑区' }))) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/${module}/${apiId}/versions/${version.id}/restore`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || body?.error || `还原失败（${res.status}）`);
      }
      load();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const activate = async (version: ModuleVersion) => {
    if (!(await confirm({ message: `将把生效版本切换到 v${version.version}，运行时立即按该版本执行；编辑区配置保持不变。确定切换？`, confirmText: '设为生效' }))) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/${module}/${apiId}/versions/${version.id}/activate`, { method: 'POST' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || body?.error || `切换失败（${res.status}）`);
      }
      load();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteVersionAction = async (version: ModuleVersion) => {
    if (!(await confirm({ message: `确定删除版本 v${version.version}（${version.comment || '无说明'}）？被固定引用时删除会被拒绝。`, confirmText: '删除', danger: true }))) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/${module}/${apiId}/versions/${version.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || body?.error || `删除失败（${res.status}）`);
      }
      load();
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const activeLags = activateEnabled && versions.length > 0 && !versions[0].active;

  return (
    <div className={styles.root}>
      <div className={styles.hero}>
        <div className={styles.heroText}>
          <div className={styles.heroTitle}>
            <span className={styles.heroTitleIcon}><Icons.Layers size={16} /></span>
            版本管理
            {versions.length > 0 && (
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)' }}>共 {versions.length} 个版本</span>
            )}
          </div>
          <p className={styles.heroDesc}>
            {activateEnabled
              ? '发布会把当前已保存的编排设置生成为新版本并立即生效；运行时按生效版本执行，编辑区改动在再次发布前不影响线上。'
              : '发布会把当前已保存的配置生成为新版本；其他模块引用「最新版本」或固定版本号时按对应快照执行。'}
          </p>
        </div>
      </div>

      <div className={styles.body}>
        {activeLags && (
          <div className={styles.dirtyWarn} style={{ marginBottom: 12 }}>
            <Icons.AlertTriangle size={14} />
            <span>当前生效版本落后于最新版本：编辑区如需按最新版本继续演进，可直接发布新版本，或先把生效版本切回最新。</span>
          </div>
        )}

        {loading && versions.length === 0 && (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}><Icons.Refresh size={24} /></span>
            <span className={styles.emptyTitle}>正在加载版本…</span>
          </div>
        )}

        {!loading && versions.length === 0 && (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}><Icons.Layers size={24} /></span>
            <span className={styles.emptyTitle}>暂无版本</span>
            <p className={styles.emptyDesc}>点击右上角「发布」，把当前已保存配置生成为 v1；此后引用方可选择固定版本或跟随最新。</p>
          </div>
        )}

        <div className={styles.list}>
          {versions.map((version) => (
            <div key={version.id} className={`${styles.row} ${version.active ? styles.rowActive : ''}`}>
              <span className={styles.dot} aria-hidden />
              <span className={styles.verNo}>v{version.version}</span>
              {version.active && (
                <span className={`${styles.chip} ${styles.chipActive}`}><i style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />生效中</span>
              )}
              {version.latest && !version.active && (
                <span className={`${styles.chip} ${styles.chipLatest}`}><Icons.Check size={11} />最新</span>
              )}
              <span
                className={`${styles.comment} ${version.comment ? '' : styles.commentEmpty}`}
                title={version.comment || undefined}
              >
                {version.comment || '（无版本说明）'}
              </span>
              <span className={styles.time}>{formatTime(version.createdAt)}</span>
              <div className={styles.actions}>
                <button className={styles.actBtn} type="button" onClick={() => openDrawer(version)}>查看详情</button>
                {version.version > 1 && (
                  <button className={styles.actBtn} type="button" onClick={() => openDiff(version)}>对比差异</button>
                )}
                {currentConfig && (
                  <button className={styles.actBtn} type="button" onClick={() => openDiffWithCurrent(version)} title="对比该版本快照与当前已保存配置的差异">与当前对比</button>
                )}
                <button className={styles.actBtn} type="button" disabled={busy} onClick={() => void restore(version)}>还原到编辑区</button>
                {activateEnabled && !version.active && (
                  <button className={`${styles.actBtn} ${styles.actBtnPrimary}`} type="button" disabled={busy} onClick={() => void activate(version)}>设为生效</button>
                )}
                <button className={`${styles.actBtn} ${styles.actBtnDanger}`} type="button" disabled={busy} onClick={() => void deleteVersionAction(version)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {drawerVersion && (
        <div className={styles.drawerOverlay} onClick={() => setDrawerVersion(null)}>
          <aside className={`${styles.drawerPanel} ${styles.drawerPanelWide}`} onClick={(event) => event.stopPropagation()}>
            <div className={styles.drawerHead}>
              <strong>版本详情 · v{drawerVersion.version}</strong>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDrawerVersion(null)}>关闭</button>
            </div>
            <div className={styles.drawerSplit}>
              <section className={styles.drawerCol} aria-label="配置信息">
                <div className={styles.colHead}>
                  <span className={styles.colTitle}>配置信息</span>
                </div>
                <div className={styles.colBody}>
                  <div className={styles.configMeta}>
                    <div className={styles.configMetaItem}>
                      <span className={styles.configMetaLabel}>版本说明</span>
                      <span className={styles.configMetaValue}>{drawerVersion.comment || '（无说明）'}</span>
                    </div>
                    <div className={styles.configMetaItem}>
                      <span className={styles.configMetaLabel}>发布时间</span>
                      <span className={styles.configMetaValue}>{formatTime(drawerVersion.createdAt)}</span>
                    </div>
                  </div>
                  {/* 配置可视化：复用正式接口详情的结构化视图；编排版本只冻结编排设置，跳过基础信息 */}
                  {drawerConfig ? (
                    <SourceConfigView sourceType={MODULE_SOURCE_TYPE[module]} config={drawerConfig} settingsOnly={module === 'forwards'} surface="panel" />
                  ) : (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>正在加载配置…</p>
                  )}
                </div>
              </section>

              <section className={styles.drawerColDebug} aria-label="试运行">
                <div className={styles.colHead}>
                  <span className={styles.colTitle}>试运行</span>
                  <button className="btn btn-primary btn-sm" type="button" disabled={debugRunning || !drawerConfig} onClick={() => void runVersionDebug()}>
                    {debugRunning ? '执行中…' : '试运行'}
                  </button>
                </div>
                <div className={styles.colBody}>
                  {/* 用该版本冻结的配置 + 页内填写参数真实执行（不影响线上与缓存） */}
                  <div className={styles.debugBlock}>
                    <p className={styles.debugHint}>
                      {module === 'forwards'
                        ? '用当前接口定义（方法/路径）+ 该版本冻结的编排设置执行，入参可填写后试运行；调试预览不写入线上缓存。'
                        : module === 'db-apis'
                          ? '直接以该版本快照执行查询（入参默认值可修改），调试不读写缓存。'
                          : '按该版本冻结的请求定义发送真实请求，请求头/Query/请求体可填写后试运行（分组变量按当前取值解析）。'}
                    </p>
                    {debugFields.length > 0 && (
                      <div className={styles.debugFields}>
                        {debugFields.map((field, index) => (
                          <label key={`${field.kind}-${field.key}-${index}`} className={styles.debugFieldRow}>
                            <span className={styles.debugFieldLabel} title={field.key}>{field.label}</span>
                            <input
                              className="form-input"
                              value={field.value}
                              onChange={(event) => setDebugFields((prev) => prev.map((f, i) => (i === index ? { ...f, value: event.target.value } : f)))}
                              placeholder={`请输入 ${field.key}`}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                    {module === 'api-client' && debugBody !== null && (
                      <div className={styles.debugBodyWrap}>
                        <span className={styles.debugFieldLabel}>请求体（JSON，可编辑）</span>
                        <textarea
                          className={styles.debugBodyInput}
                          value={debugBody}
                          rows={8}
                          spellCheck={false}
                          onChange={(event) => setDebugBody(event.target.value)}
                        />
                      </div>
                    )}
                    {debugError && <p className={styles.debugError}>{debugError}</p>}
                    {debugResult && (
                      <div className={styles.debugResult}>
                        <div className={styles.debugResultMeta}>
                          <span className={debugResult.status === 0 || (typeof debugResult.status === 'number' && debugResult.status >= 400) ? styles.debugStatusBad : styles.debugStatusOk}>
                            {typeof debugResult.status === 'number' ? `HTTP ${debugResult.status}` : debugResult.status}
                          </span>
                          <span>{debugResult.time} ms</span>
                        </div>
                        {debugResult.text.includes('安全策略') && (
                          <p className={styles.debugHint}>
                            出站调试只放行平台自身的 /mock 地址与公网地址；指向本机其他端口或内网服务的地址会被安全策略拦截，请确认该版本冻结的地址是否可达。
                          </p>
                        )}
                        <pre className={styles.debugResultBody}>{debugResult.text}</pre>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </aside>
        </div>
      )}

      {diffVersion && (
        <div className={styles.drawerOverlay} onClick={() => setDiffVersion(null)}>
          <aside className={styles.drawerPanel} onClick={(event) => event.stopPropagation()}>
            <div className={styles.drawerHead}>
              <strong>{diffMode === 'current' ? `版本差异 · v${diffVersion.version} → 当前配置` : `版本差异 · v${diffVersion.version - 1} → v${diffVersion.version}`}</strong>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDiffVersion(null)}>关闭</button>
            </div>
            <div className={styles.drawerBody}>
              <div className={styles.drawerMeta}>
                {diffMode === 'current'
                  ? <span>左侧为 v{diffVersion.version} 版本快照，右侧为当前已保存配置；红色行是当前相对该版本移除/修改的配置，绿色行是新增/改动。</span>
                  : <span>左侧为 v{diffVersion.version - 1}，右侧为 v{diffVersion.version}；红色行是被替换/移除的配置，绿色行是新增/改动。</span>}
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

      {error && <ErrorDialog message={error} onClose={() => setError(null)} />}
      {confirmDialog}
    </div>
  );
}
