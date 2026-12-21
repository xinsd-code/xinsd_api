'use client';

import FormSelect from '@/components/FormSelect';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import ErrorDialog from '@/components/ErrorDialog';
import CopyCurlButton from '@/components/CopyCurlButton';
import { Icons } from '@/components/Icons';
import DependencyPanel from '@/components/DependencyPanel';
import VersionHistoryPanel from '@/components/VersionHistoryPanel';
import PublishVersionDialog from '@/components/PublishVersionDialog';
import {
  CustomParamDef,
  DatabaseInstanceSummary,
  DatabaseQueryPayload,
  DbApiConfig,
  DbApiSummary,
  SqlVariableBinding,
} from '@/lib/types';
import { extractSqlVariables } from '@/lib/sql-template';
import { canonicalJson } from '@/lib/canonical-json';
import {
  clearDbApiDraft,
  createDbApiDraftKey,
  isDbApiDraftKey,
  readDbApiDraft,
  writeDbApiDraft,
} from '@/lib/db-api-draft';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { DB_RUNTIME_PREFIX, runtimePath, stripRuntimePrefix } from '@/lib/runtime-path';
import QueryResultDrawer from '@/components/QueryResultDrawer';
import styles from '../api-forward/page.module.css';

type ViewMode = 'design' | 'run' | 'dep' | 'versions';
type DebugPayload = ({ status?: number; error?: string; _meta?: Record<string, unknown> } & Partial<DatabaseQueryPayload>) | null;

function normalizeDbApiConfig(config: Partial<DbApiConfig>, fallbackId?: string | null): DbApiConfig {
  const sqlTemplate = config.sqlTemplate || '';
  const sqlVariables = extractSqlVariables(sqlTemplate);

  return {
    id: config.id || fallbackId || 'temp-db-api',
    name: config.name || '',
    apiGroup: config.apiGroup || '未分组',
    description: config.description || '',
    method: config.method || 'GET',
    path: stripRuntimePrefix(config.path || '', 'db'),
    customParams: config.customParams || [],
    databaseInstanceId: config.databaseInstanceId || '',
    sqlTemplate,
    paramBindings: (config.paramBindings || []).filter((binding) => sqlVariables.includes(binding.variableKey)),
    createdAt: config.createdAt || '',
    updatedAt: config.updatedAt || '',
  };
}

function buildDebugDefaults(params: CustomParamDef[]): Record<string, string> {
  return params.reduce<Record<string, string>>((accumulator, item) => {
    accumulator[item.key] = item.defaultValue || '';
    return accumulator;
  }, {});
}

function CustomParamEditor({
  params,
  onChange,
}: {
  params: CustomParamDef[];
  onChange: (params: CustomParamDef[]) => void;
}) {
  const updateField = (index: number, patch: Partial<CustomParamDef>) => {
    const next = [...params];
    next[index] = {
      ...next[index],
      ...patch,
    };
    onChange(next);
  };

  return (
    <div className="card" style={{ padding: 24 }}>
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icons.Layers size={18} />
          <h3 className="section-title">自定义入参</h3>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onChange([...params, { key: '', type: 'string', description: '', defaultValue: '' }])}
        >
          <Icons.Plus size={14} />
          添加参数
        </button>
      </div>

      {params.length === 0 ? (
        <div
          style={{
            padding: 28,
            textAlign: 'center',
            background: 'var(--color-bg-subtle)',
            borderRadius: 'var(--radius-lg)',
            color: 'var(--color-text-muted)',
            fontSize: 13,
            border: '1px dashed var(--color-border)',
          }}
        >
          先定义 API 入参，稍后可以把它们映射到 SQL 变量或运行调试参数。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {params.map((param, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'center',
                padding: 12,
                background: 'var(--color-bg-subtle)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
              }}
            >
              <input
                className="form-input"
                style={{ flex: 1.3, height: 36 }}
                placeholder="参数名"
                value={param.key}
                onChange={(event) => updateField(index, { key: event.target.value })}
              />
              <FormSelect
                className="form-select"
                style={{ width: 120, height: 36 }}
                value={param.type}
                onChange={(event) =>
                  updateField(index, { type: event.target.value as CustomParamDef['type'] })
                }
              >
                <option value="string">string</option>
                <option value="number">number</option>
                <option value="integer">integer</option>
                <option value="boolean">boolean</option>
                <option value="array">array</option>
              </FormSelect>
              <input
                className="form-input"
                style={{ flex: 1.2, height: 36 }}
                placeholder="默认值"
                value={param.defaultValue || ''}
                onChange={(event) => updateField(index, { defaultValue: event.target.value })}
              />
              <input
                className="form-input"
                style={{ flex: 1.8, height: 36 }}
                placeholder="描述说明"
                value={param.description || ''}
                onChange={(event) => updateField(index, { description: event.target.value })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                style={{ color: 'var(--color-danger)' }}
                onClick={() => onChange(params.filter((_, currentIndex) => currentIndex !== index))}
              >
                <Icons.Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SqlBindingEditor({
  sqlVariables,
  customParams,
  bindings,
  onChange,
}: {
  sqlVariables: string[];
  customParams: CustomParamDef[];
  bindings: SqlVariableBinding[];
  onChange: (bindings: SqlVariableBinding[]) => void;
}) {
  const getBinding = (variableKey: string) => bindings.find((item) => item.variableKey === variableKey);

  const upsertBinding = (variableKey: string, nextBinding: SqlVariableBinding | null) => {
    const next = bindings.filter((item) => item.variableKey !== variableKey);
    onChange(nextBinding ? [...next, nextBinding] : next);
  };

  return (
    <div className="card" style={{ padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
        <Icons.Refresh size={18} />
        <h3 className="section-title">命令参数绑定</h3>
      </div>

      {sqlVariables.length === 0 ? (
        <div
          style={{
            padding: 28,
            borderRadius: 'var(--radius-lg)',
            border: '1px dashed var(--color-border)',
            background: 'var(--color-bg-subtle)',
            color: 'var(--color-text-muted)',
            fontSize: 13,
            lineHeight: 1.7,
          }}
        >
          还没有识别到 SQL 变量。请先进入 SQL 编辑页确认语句，保存草稿后这里会自动列出待绑定的参数。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sqlVariables.map((variableKey) => {
            const binding = getBinding(variableKey);
            const isStatic = binding?.staticValue !== undefined && !binding.customParamKey;

            return (
              <div
                key={variableKey}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(180px, 0.9fr) 18px minmax(280px, 1.1fr)',
                  gap: 16,
                  alignItems: 'center',
                  padding: '12px 16px',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'white',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13 }}>{variableKey}</strong>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'color-mix(in srgb, var(--color-primary-accent) 10%, white)',
                        color: 'var(--color-primary-accent)',
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                      }}
                    >
                      SQL 变量
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                    确认运行时这个变量该从哪个 API 入参读取，或直接写死为固定静态值。
                  </span>
                </div>

                <Icons.ChevronRight size={16} style={{ color: 'var(--color-text-muted)' }} />

                <div style={{ display: 'flex', gap: 8 }}>
                  <FormSelect
                    className="form-select"
                    style={{ flex: 1, height: 36, minWidth: 190 }}
                    value={isStatic ? '__static__' : binding?.customParamKey || ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (!value) {
                        upsertBinding(variableKey, null);
                        return;
                      }
                      if (value === '__static__') {
                        upsertBinding(variableKey, {
                          variableKey,
                          staticValue: binding?.staticValue || '',
                        });
                        return;
                      }
                      upsertBinding(variableKey, {
                        variableKey,
                        customParamKey: value,
                      });
                    }}
                  >
                    <option value="">-- 自动按同名变量读取 --</option>
                    <optgroup label="API 入参">
                      {customParams.map((param) => (
                        <option key={param.key} value={param.key}>
                          {param.key} ({param.type})
                        </option>
                      ))}
                    </optgroup>
                    <option value="__static__">固定静态值</option>
                  </FormSelect>

                  {isStatic && (
                    <input
                      className="form-input"
                      style={{ flex: 1, height: 36 }}
                      placeholder="输入固定静态值"
                      value={binding?.staticValue || ''}
                      onChange={(event) =>
                        upsertBinding(variableKey, {
                          variableKey,
                          staticValue: event.target.value,
                        })
                      }
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DbApiPage() {
  const router = useRouter();

  const [dbApis, setDbApis] = useState<DbApiSummary[]>([]);
  const [databaseInstances, setDatabaseInstances] = useState<DatabaseInstanceSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeDraftKey, setActiveDraftKey] = useState<string | null>(null);
  const [isDraftOpen, setIsDraftOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('design');
  const [searchQuery, setSearchQuery] = useState('');
  const [instanceFilter, setInstanceFilter] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  /** 保存失败的弹框文案（后端权威校验的报错，如接口路径重复）；为空不展示 */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  // ---------- 草稿状态：已保存配置与最新发布版本不一致（或从未发布）时，标题旁显示「草稿」 ----------
  const [draftStatus, setDraftStatus] = useState<'draft' | 'published' | 'none'>('none');
  const savedConfigRef = useRef<Record<string, unknown> | null>(null);
  const refreshDraft = useCallback(async (configId?: string | null) => {
    const id = configId ?? activeId;
    if (!id) {
      setDraftStatus('none');
      return;
    }
    try {
      const res = await fetch(`/api/db-apis/${id}/versions`);
      const list: Array<{ id: number | string; version: number; latest?: boolean }> = res.ok ? await res.json() : [];
      if (!Array.isArray(list) || list.length === 0) {
        setDraftStatus('draft');
        return;
      }
      const latestEntry = list.find(item => item.latest) ?? list[0];
      const detailRes = await fetch(`/api/db-apis/${id}/versions/${latestEntry.id}`);
      const detail: { config?: Record<string, unknown> } | null = detailRes.ok ? await detailRes.json() : null;
      const saved = savedConfigRef.current;
      if (!saved || !detail?.config) {
        setDraftStatus('draft');
        return;
      }
      setDraftStatus(canonicalJson(saved) === canonicalJson(detail.config) ? 'published' : 'draft');
    } catch {
      setDraftStatus('none');
    }
  }, [activeId]);

  const [name, setName] = useState('');
  const [apiGroup, setApiGroup] = useState('未分组');
  const [description, setDescription] = useState('');
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('');
  const [customParams, setCustomParams] = useState<CustomParamDef[]>([]);
  const [databaseInstanceId, setDatabaseInstanceId] = useState('');
  const [sqlTemplate, setSqlTemplate] = useState('');
  const [paramBindings, setParamBindings] = useState<SqlVariableBinding[]>([]);
  const [runParams, setRunParams] = useState<Record<string, string>>({});
  const [runResult, setRunResult] = useState<DebugPayload>(null);
  const [runTime, setRunTime] = useState<number | null>(null);
  const [runDrawerOpen, setRunDrawerOpen] = useState(false);
  const [previewLimit, setPreviewLimit] = useState('10');
  const [isRunning, setIsRunning] = useState(false);
  const runButtonRef = useRef<HTMLButtonElement>(null);
  const [baselineSignature, setBaselineSignature] = useState('');
  const [hasUserEdited, setHasUserEdited] = useState(false);
  const [navigationState, setNavigationState] = useState<{ editId: string | null; draftKey: string | null }>({
    editId: null,
    draftKey: null,
  });
  const [navigationReady, setNavigationReady] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const handledNavigationKeyRef = useRef<string | null>(null);

  const sqlInstances = useMemo(
    () => databaseInstances.filter((item) => item.type === 'mysql' || item.type === 'pgsql' || item.type === 'redis'),
    [databaseInstances]
  );
  const sqlVariables = useMemo(() => extractSqlVariables(sqlTemplate), [sqlTemplate]);
  const selectedSqlInstance = useMemo(
    () => sqlInstances.find((item) => item.id === databaseInstanceId) || null,
    [databaseInstanceId, sqlInstances]
  );

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const applyConfig = useCallback((detail: DbApiConfig, options?: { draftKey?: string | null; id?: string | null; keepViewMode?: boolean }) => {
    const normalizedDetail = normalizeDbApiConfig(detail, options?.id || activeId);
    setIsDraftOpen(true);
    setHasUserEdited(false);
    if (!options?.keepViewMode) {
      setViewMode('design');
    }
    setName(normalizedDetail.name);
    setApiGroup(normalizedDetail.apiGroup || '未分组');
    setDescription(normalizedDetail.description);
    setMethod(normalizedDetail.method);
    setPath(normalizedDetail.path);
    setCustomParams(normalizedDetail.customParams);
    setDatabaseInstanceId(normalizedDetail.databaseInstanceId);
    setSqlTemplate(normalizedDetail.sqlTemplate);
    setParamBindings(normalizedDetail.paramBindings);
    setRunResult(null);
    setRunTime(null);
    setRunParams((current) => {
      const defaults = buildDebugDefaults(normalizedDetail.customParams);
      const next = { ...defaults, ...current };
      return Object.keys(defaults).reduce<Record<string, string>>((accumulator, key) => {
        accumulator[key] = next[key] ?? '';
        return accumulator;
      }, {});
    });
    setActiveDraftKey(options?.draftKey || null);
    // 基线签名剔除服务端时间戳（currentConfig 构造时为空串），否则触碰过一次就永远判脏
    setBaselineSignature(JSON.stringify({ ...normalizedDetail, createdAt: '', updatedAt: '' }));
    // 已保存配置入参照（后端 sanitize 形状，与版本快照同构），供「草稿」tag 对比最新发布版本
    // 剔除 id 与服务端时间戳：版本快照不含这些字段，保留会导致永远误判为草稿
    const savedSnapshot = { ...detail } as unknown as Record<string, unknown>;
    delete savedSnapshot.id;
    delete savedSnapshot.createdAt;
    delete savedSnapshot.updatedAt;
    savedConfigRef.current = savedSnapshot;
    void refreshDraft(normalizedDetail.id === 'temp-db-api' ? null : normalizedDetail.id);
  }, [activeId, refreshDraft]);

  const applyLocalDraft = useCallback((draft: DbApiConfig, draftKey: string, id: string) => {
    const normalizedDetail = normalizeDbApiConfig(draft, id);
    setIsDraftOpen(true);
    setName(normalizedDetail.name);
    setApiGroup(normalizedDetail.apiGroup || '未分组');
    setDescription(normalizedDetail.description);
    setMethod(normalizedDetail.method);
    setPath(normalizedDetail.path);
    setCustomParams(normalizedDetail.customParams);
    setDatabaseInstanceId(normalizedDetail.databaseInstanceId);
    setSqlTemplate(normalizedDetail.sqlTemplate);
    setParamBindings(normalizedDetail.paramBindings);
    setActiveDraftKey(draftKey);
    setHasUserEdited(true);
  }, []);

  const fetchDbApis = useCallback(async () => {
    const response = await fetch('/api/db-apis');
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data)) {
      throw new Error('读取 DB API 列表失败');
    }
    setDbApis(data);
  }, []);

  const fetchDatabaseInstances = useCallback(async () => {
    const response = await fetch('/api/database-instances');
    const data = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(data)) {
      throw new Error('读取数据库实例列表失败');
    }
    setDatabaseInstances(data);
  }, []);

  const fetchDetail = useCallback(
    async (id: string, options?: { draftKey?: string | null }) => {
      const response = await fetch(`/api/db-apis/${id}`);
      const detail = (await response.json()) as DbApiConfig;
      if (!response.ok) {
        const detailError = (detail as { error?: string }).error;
        throw new Error(typeof detailError === 'string' ? detailError : '读取 DB API 详情失败');
      }
      applyConfig(detail, { ...options, id });
      setActiveId(id);
    },
    [applyConfig]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromLocation = () => {
      const currentSearch = new URLSearchParams(window.location.search);
      setNavigationState({
        editId: currentSearch.get('edit'),
        draftKey: currentSearch.get('draft'),
      });
      setNavigationReady(true);
    };
    syncFromLocation();
    // 浏览器返回/前进时同步 URL → 编辑器；列表点击的 router.push 由事件处理函数直接加载
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, []);

  useEffect(() => {
    if (!navigationReady) return;
    const queryEditId = navigationState.editId;
    const queryDraftKey = navigationState.draftKey;
    const navigationKey = `${queryEditId || ''}|${queryDraftKey || ''}`;
    const previousKey = handledNavigationKeyRef.current;
    if (previousKey === navigationKey) return;
    handledNavigationKeyRef.current = navigationKey;

    void (async () => {
      try {
        await Promise.all([fetchDbApis(), fetchDatabaseInstances()]);

        if (isDbApiDraftKey(queryDraftKey)) {
          const draft = readDbApiDraft(queryDraftKey);
          if (draft) {
            const serverId = queryEditId || (draft.id && draft.id !== 'temp-db-api' ? draft.id : null);
            if (serverId) {
              await fetchDetail(serverId);
              applyLocalDraft(draft, queryDraftKey, serverId);
              return;
            }
            applyConfig(draft, { draftKey: queryDraftKey, id: null });
            setActiveId(null);
            setHasUserEdited(true);
            // 这份草稿还没写入后端，不能拿它自己当已保存基线，否则离开时不会拦截。
            setBaselineSignature('__unsaved_new_db_api__');
            savedConfigRef.current = null;
            return;
          }
        }

        if (queryEditId) {
          await fetchDetail(queryEditId);
        }
      } catch (error) {
        console.error(error);
        showToast('初始化 DB API 页面失败', 'error');
      }
    })();
  }, [applyConfig, applyLocalDraft, fetchDatabaseInstances, fetchDbApis, fetchDetail, navigationReady, navigationState.draftKey, navigationState.editId, showToast]);

  useEffect(() => {
    setRunParams((current) => {
      const defaults = buildDebugDefaults(customParams);
      const next = { ...defaults, ...current };
      return Object.keys(defaults).reduce<Record<string, string>>((accumulator, key) => {
        accumulator[key] = next[key] ?? '';
        return accumulator;
      }, {});
    });
  }, [customParams]);

  useEffect(() => {
    if (!runDrawerOpen || typeof document === 'undefined') return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [runDrawerOpen]);

  useEffect(() => {
    if (!runDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRunDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runDrawerOpen]);

  const resetEditor = useCallback(() => {
    const nextPath = `/query/${Math.random().toString(36).slice(2, 8)}`;
    if (activeDraftKey) {
      clearDbApiDraft(activeDraftKey);
    }
    setActiveId(null);
    setActiveDraftKey(null);
    setIsDraftOpen(true);
    setHasUserEdited(false);
    setViewMode('design');
    setName('');
    setApiGroup('未分组');
    setDescription('');
    setMethod('GET');
    setPath(nextPath);
    setCustomParams([]);
    setDatabaseInstanceId(sqlInstances[0]?.id || '');
    setSqlTemplate('');
    setParamBindings([]);
    setRunParams({});
    setRunResult(null);
    setRunTime(null);
    setBaselineSignature(JSON.stringify({
      id: 'temp-db-api',
      name: '',
      apiGroup: '未分组',
      description: '',
      method: 'GET',
      path: nextPath,
      customParams: [],
      databaseInstanceId: sqlInstances[0]?.id || '',
      sqlTemplate: '',
      paramBindings: [],
      createdAt: '',
      updatedAt: '',
    }));
    router.replace('/db-api');
    setNavigationState({ editId: null, draftKey: null });
  }, [activeDraftKey, router, sqlInstances]);

  // 浏览器返回/前进到无参数列表：把编辑器恢复为初始新建草稿态（首帧 previousKey 为 null，不触发；
  // 带 edit/draft 参数的恢复由上方导航 effect 处理，列表点击的 push 由事件处理函数直接加载）
  const backToListRef = useRef<string | null>(null);
  useEffect(() => {
    if (!navigationReady) return;
    const navigationKey = `${navigationState.editId || ''}|${navigationState.draftKey || ''}`;
    const previousKey = backToListRef.current;
    backToListRef.current = navigationKey;
    if (previousKey === null || previousKey === navigationKey) return;
    if (navigationKey !== '|' || previousKey === '|') return;
    resetEditor();
  }, [navigationReady, navigationState.draftKey, navigationState.editId, resetEditor]);

  const currentConfig: DbApiConfig = useMemo(
    () => normalizeDbApiConfig({
      id: activeId || 'temp-db-api',
      name,
      apiGroup,
      description,
      method,
      path,
      customParams,
      databaseInstanceId,
      sqlTemplate,
      paramBindings,
      createdAt: '',
      updatedAt: '',
    }),
    [activeId, apiGroup, customParams, databaseInstanceId, description, method, name, paramBindings, path, sqlTemplate]
  );
  const currentSignature = useMemo(() => JSON.stringify(currentConfig), [currentConfig]);
  const isDirty = Boolean(isDraftOpen) && hasUserEdited && currentSignature !== baselineSignature;

  const openSqlEditor = useCallback(() => {
    if (!databaseInstanceId) {
      showToast('请先选择数据库数据源，再进入命令编辑页', 'error');
      return;
    }

    const nextDraftKey = activeDraftKey || createDbApiDraftKey(activeId);
    writeDbApiDraft(nextDraftKey, currentConfig);
    setActiveDraftKey(nextDraftKey);

    const query = new URLSearchParams();
    query.set('draft', nextDraftKey);
    if (activeId) {
      query.set('edit', activeId);
    }

    router.push(`/db-api-editor/${activeId || 'draft'}?${query.toString()}`);
  }, [activeDraftKey, activeId, currentConfig, databaseInstanceId, router, showToast]);

  const unsavedGuard = useUnsavedChangesGuard({
    enabled: true,
    isDirty,
    onSave: () => saveCurrent(),
  });
  const { releaseHistory } = unsavedGuard;

  const saveCurrent = useCallback(async (): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    try {
      const response = await fetch(activeId ? `/api/db-apis/${activeId}` : '/api/db-apis', {
        method: activeId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(currentConfig),
      });
      const payload = await response.json();
      if (!response.ok) {
        setSaveError(payload.error || '保存失败，请稍后重试');
        return false;
      }

      await releaseHistory();
      await fetchDbApis();
      if (activeDraftKey) {
        clearDbApiDraft(activeDraftKey);
      }
      setActiveId(payload.id);
      setHasUserEdited(false);
      applyConfig(payload, { draftKey: null });
      router.replace(`/db-api?edit=${payload.id}`);
      setNavigationState({ editId: payload.id, draftKey: null });
      showToast(activeId ? 'DB API 已更新' : 'DB API 已创建');
      return true;
    } catch (error) {
      console.error(error);
      showToast('保存 DB API 失败', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeDraftKey, activeId, applyConfig, currentConfig, fetchDbApis, releaseHistory, router, saving, showToast]);

  const handleSave = useCallback(() => {
    void saveCurrent();
  }, [saveCurrent]);



  const handleOpenSqlEditor = useCallback(() => {
    const nextDraftKey = activeDraftKey || createDbApiDraftKey(activeId);
    const query = new URLSearchParams();
    query.set('draft', nextDraftKey);
    if (activeId) {
      query.set('edit', activeId);
    }
    const nextHref = `/db-api-editor/${activeId || 'draft'}?${query.toString()}`;

    unsavedGuard.confirmNavigation(nextHref, () => {
      openSqlEditor();
    });
  }, [activeDraftKey, activeId, openSqlEditor, unsavedGuard]);

  const handleDelete = async () => {
    if (!activeId) return;

    try {
      const response = await fetch(`/api/db-apis/${activeId}`, { method: 'DELETE' });
      const payload = await response.json();
      if (!response.ok) {
        showToast(payload.error || '删除失败', 'error');
        return;
      }

      await fetchDbApis();
      if (activeDraftKey) {
        clearDbApiDraft(activeDraftKey);
      }
      setActiveId(null);
      setActiveDraftKey(null);
      setIsDraftOpen(false);
      setHasUserEdited(false);
      setName('');
      setSqlTemplate('');
      setParamBindings([]);
      setRunResult(null);
      setRunTime(null);
      router.replace('/db-api');
      setNavigationState({ editId: null, draftKey: null });
      setDraftStatus('none');
      savedConfigRef.current = null;
      showToast('DB API 已删除');
    } catch (error) {
      console.error(error);
      showToast('删除 DB API 失败', 'error');
    }
  };

  /** 抽屉内试运行的参数覆盖（键=变量名）；null=尚未在抽屉里改过 */
  const [drawerParams, setDrawerParams] = useState<Record<string, string> | null>(null);

  const handleRun = async (overrideParams?: Record<string, string>) => {
    if (!databaseInstanceId) {
      showToast('请先选择数据库数据源', 'error');
      return;
    }
    if (!sqlTemplate.trim()) {
      showToast('请先进入命令编辑页配置命令', 'error');
      return;
    }

    const effectiveParams = overrideParams ?? runParams;
    setIsRunning(true);
    setRunResult(null);
    setRunTime(null);

    try {
      const startTime = Date.now();
      const response = await fetch('/api/db-apis/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: currentConfig,
          runParams: effectiveParams,
          previewLimit: previewLimit ? Number.parseInt(previewLimit, 10) : undefined,
        }),
      });
      const payload = await response.json();
      setRunTime(Date.now() - startTime);
      setRunResult({
        status: response.status,
        ...payload,
      });
      setDrawerParams(overrideParams ?? null);
      setRunDrawerOpen(true);

      if (!response.ok) {
        showToast(payload.error || '运行调试失败', 'error');
        return;
      }

      showToast('运行调试成功');
    } catch (error) {
      console.error(error);
      setRunResult({
        status: 500,
        error: error instanceof Error ? error.message : '运行调试失败',
      });
      setRunDrawerOpen(true);
      showToast('运行调试失败', 'error');
    } finally {
      setIsRunning(false);
    }
  };

  // ---------- 版本发布：入口在编辑页头「发布」按钮，发布基于已保存配置 ----------
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishingVersion, setPublishingVersion] = useState(false);
  const [publishVersions, setPublishVersions] = useState<{ next: number; latest: number }>({ next: 1, latest: 0 });
  const [versionsRefreshKey, setVersionsRefreshKey] = useState(0);

  const openPublish = async () => {
    if (!activeId) return;
    setPublishOpen(true);
    try {
      const list = await (await fetch(`/api/db-apis/${activeId}/versions`)).json();
      const latest = Array.isArray(list) && list.length ? Number(list[0].version) : 0;
      setPublishVersions({ next: latest + 1, latest });
    } catch {
      // 预告版本号拿不到时保持默认，不影响发布
    }
  };

  const publishDbApiVersion = async (comment: string, saveFirst: boolean) => {
    if (!activeId) return;
    setPublishingVersion(true);
    setPublishError(null);
    try {
      if (saveFirst) {
        // 先保存编辑区改动；保存失败已由 saveCurrent 弹 ErrorDialog，保持弹窗打开供重试
        const saved = await saveCurrent();
        if (!saved) {
          setPublishError('配置保存失败，请先修正后再发布');
          return;
        }
      }
      const res = await fetch(`/api/db-apis/${activeId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || `发布失败（${res.status}）`);
      setPublishOpen(false);
      setVersionsRefreshKey((k) => k + 1);
      void refreshDraft();
      showToast('版本已发布，引用处可按该版本快照执行');
    } catch (e) {
      // 失败保持弹窗打开（含「内容相同返回 400」的常规路径），保留已输入的版本说明供重试
      setPublishError((e as Error).message);
    } finally {
      setPublishingVersion(false);
    }
  };

  const filteredDbApis = useMemo(
    () =>
      dbApis.filter((item) => {
        if (instanceFilter && item.databaseInstanceId !== instanceFilter) {
          return false;
        }
        return `${item.name} ${runtimePath('db', item.path)} ${item.apiGroup || ''}`.toLowerCase().includes(searchQuery.toLowerCase());
      }),
    [dbApis, searchQuery, instanceFilter]
  );

  const instanceNameById = useMemo(
    () => new Map(databaseInstances.map((instance) => [instance.id, instance.name])),
    [databaseInstances]
  );

  const groupedDbApis = useMemo(
    () =>
      filteredDbApis.reduce<Record<string, DbApiSummary[]>>((accumulator, item) => {
        const group = item.apiGroup || '未分组';
        if (!accumulator[group]) {
          accumulator[group] = [];
        }
        accumulator[group].push(item);
        return accumulator;
      }, {}),
    [filteredDbApis]
  );

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (searchQuery) {
      const allExpanded: Record<string, boolean> = {};
      Object.keys(groupedDbApis).forEach((group) => {
        allExpanded[group] = true;
      });
      setExpandedGroups(allExpanded);
    }
  }, [searchQuery, groupedDbApis]);

  const toggleGroup = (group: string) =>
    setExpandedGroups((previous) => ({ ...previous, [group]: previous[group] === false }));

  const runParamSqlBindings = useMemo(() => {
    const bindingMap = customParams.reduce<Record<string, string[]>>((accumulator, param) => {
      accumulator[param.key] = [];
      return accumulator;
    }, {});

    sqlVariables.forEach((variableKey) => {
      const binding = paramBindings.find((item) => item.variableKey === variableKey);
      if (binding?.staticValue !== undefined) {
        return;
      }

      const targetParamKey = binding?.customParamKey || variableKey;
      if (!bindingMap[targetParamKey]) {
        return;
      }

      if (!bindingMap[targetParamKey].includes(variableKey)) {
        bindingMap[targetParamKey].push(variableKey);
      }
    });

    return bindingMap;
  }, [customParams, paramBindings, sqlVariables]);

  const sqlPreview = useMemo(() => {
    if (!sqlTemplate.trim()) {
      return '暂未配置命令。请直接进入独立编辑页进行编写、联调与数据源查看。';
    }
    // 完整渲染 SQL，超出预览块高度的部分依赖 overflow 滚动查看（勿截断，否则长 SQL 无法看到尾部）
    return sqlTemplate.trim();
  }, [sqlTemplate]);

  const renderDesignMode = () => (
    <div style={{ flex: 1, overflowY: 'auto', padding: 24, background: 'var(--color-bg-subtle)' }}>
      <div style={{ display: 'grid', gap: 18 }}>
        <div
          className="card"
          style={{
            padding: 24,
            // 内容超宽（如大缩放档位下双列最小宽度超出）时允许左右拖动查看，同时避免撑破外层布局
            overflowX: 'auto',
            background:
              'var(--color-bg-subtle)',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1.05fr) minmax(320px, 0.95fr)', gap: 16 }}>
            <div className="form-stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">接口名称</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="例如: 订单列表查询"
                  value={name}
                  onChange={(event) => {
                    setHasUserEdited(true);
                    setName(event.target.value);
                  }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">所属分组</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="例如: 用户模块"
                  value={apiGroup}
                  onChange={(event) => {
                    setHasUserEdited(true);
                    setApiGroup(event.target.value);
                  }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">说明描述</label>
                <textarea
                  className="form-input"
                  style={{ minHeight: 84, resize: 'vertical', paddingTop: 12 }}
                  placeholder="补充这个 DB API 的用途、返回数据范围或联调约束。"
                  value={description}
                  onChange={(event) => {
                    setHasUserEdited(true);
                    setDescription(event.target.value);
                  }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">绑定数据库</label>
                <FormSelect
                  className="form-select"
                  value={databaseInstanceId}
                  onChange={(event) => {
                    setDatabaseInstanceId(event.target.value);
                  }}
                >
                  <option value="">-- 请选择 MySQL / PostgreSQL / Redis --</option>
                  {sqlInstances.map((instance) => (
                    <option key={instance.id} value={instance.id}>
                      {instance.name} · {instance.type.toUpperCase()}
                    </option>
                  ))}
                </FormSelect>
              </div>
            </div>

            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-xl)',
                background: 'rgba(255,255,255,0.82)',
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <strong style={{ fontSize: 14 }}>命令配置概览</strong>
                  <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                    不需要先手动保存整个 DB API；进入 SQL 编辑页后会实时读取当前数据库绑定。
                  </span>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={handleOpenSqlEditor}>
                  <Icons.ExternalLink size={14} />
                  前往编辑页
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <span className="method-badge method-get" style={{ transform: 'scale(0.9)', transformOrigin: 'left' }}>
                  {sqlTemplate.trim() ? `${sqlVariables.length} 个变量` : '待配置命令'}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-bg-subtle)',
                    fontSize: 11,
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  {selectedSqlInstance ? `${selectedSqlInstance.name} · ${selectedSqlInstance.type.toUpperCase()}` : '未选择数据库'}
                </span>
              </div>

              <pre
                style={{
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  minHeight: 72,
                  maxHeight: 200,
                  overflow: 'auto',
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--color-bg-subtle)',
                  border: '1px solid var(--color-border)',
                  padding: 12,
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--color-text-secondary)',
                  lineHeight: 1.6,
                }}
              >
                {sqlPreview}
              </pre>

              {sqlVariables.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>命令变量</span>
                  {sqlVariables.map((variableKey) => (
                    <span
                      key={variableKey}
                      style={{
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: 'white',
                        border: '1px solid var(--color-border)',
                        fontSize: 11,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      {`{{${variableKey}}}`}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <CustomParamEditor params={customParams} onChange={(next) => {
          setHasUserEdited(true);
          setCustomParams(next);
        }} />

        <SqlBindingEditor
          sqlVariables={sqlVariables}
          customParams={customParams}
          bindings={paramBindings}
          onChange={(next) => {
            setHasUserEdited(true);
            setParamBindings(next);
          }}
        />

      </div>
    </div>
  );

  const renderRunMode = () => (
    <div style={{ flex: 1, overflow: 'auto', background: 'var(--color-bg-subtle)' }}>
      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 1320 }}>
        <div className="card" style={{ padding: 24 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              marginBottom: 18,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-accent-soft)',
                  color: 'var(--color-accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icons.Settings size={17} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <h3 className="section-title" style={{ margin: 0, fontSize: 15 }}>
                  运行调试参数
                </h3>
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
                  无需先保存整个 DB API，当前表单配置直接参与本次执行
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 12px',
                  height: 38,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-bg-subtle)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <span style={{ fontSize: 12, color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>预览上限</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={previewLimit}
                  onChange={(event) => setPreviewLimit(event.target.value)}
                  className="form-input"
                  style={{ width: 56, border: 'none', height: 28, padding: 0, fontFamily: 'var(--font-mono)', fontSize: 13, background: 'transparent' }}
                />
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>条</span>
              </div>
              <button ref={runButtonRef} className="btn btn-primary" onClick={() => void handleRun()} disabled={isRunning} style={{ minWidth: 124, justifyContent: 'center' }}>
                <Icons.Zap size={16} />
                {isRunning ? '执行中...' : '运行调试'}
              </button>
            </div>
          </div>

          {customParams.length === 0 ? (
            <div
              style={{
                padding: '26px 28px',
                textAlign: 'center',
                background: 'var(--color-bg-subtle)',
                borderRadius: 'var(--radius-lg)',
                color: 'var(--color-text-muted)',
                fontSize: 13,
                border: '1px dashed var(--color-border)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--color-bg-hover)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--color-text-muted)',
                }}
              >
                <Icons.Settings size={16} />
              </div>
              <span>当前没有自定义入参，可以直接执行调试。</span>
              <span style={{ fontSize: 11 }}>如需动态参数，可在上方「自定义入参」中添加并绑定到命令变量。</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {customParams.map((param) => {
                const boundVariables = runParamSqlBindings[param.key] || [];
                const typeDotColor =
                  param.type === 'number' || param.type === 'integer'
                    ? 'var(--color-warning)'
                    : param.type === 'boolean'
                      ? 'var(--color-info)'
                      : 'var(--color-accent)';

                return (
                  <div
                    key={param.key}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: '10px 14px',
                      borderTop: '1px solid var(--color-border)',
                      borderRight: '1px solid var(--color-border)',
                      borderBottom: '1px solid var(--color-border)',
                      borderLeft: '3px solid var(--color-accent)',
                      borderRadius: 'var(--radius-lg)',
                      background: 'var(--color-bg-subtle)',
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    {/* 信息行：参数名 + 类型 + 绑定变量芯片 + 说明（窄容器自动换行，不挤压输入框） */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
                      <code
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--color-primary)',
                          background: 'var(--color-bg-subtle)',
                          border: '1px solid var(--color-border)',
                          padding: '1px 8px',
                          borderRadius: 'var(--radius-md)',
                        }}
                      >
                        {param.key}
                      </code>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: '0.04em',
                          background: 'var(--color-bg-hover)',
                          padding: '1px 7px',
                          borderRadius: 999,
                          textTransform: 'uppercase',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: typeDotColor }} />
                        {param.type}
                      </span>
                      {boundVariables.length > 0 ? (
                        boundVariables.map((variableKey) => (
                          <span
                            key={`${param.key}-${variableKey}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              padding: '3px 9px',
                              borderRadius: 999,
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              background: 'var(--color-accent-soft)',
                              fontSize: 11,
                              fontWeight: 700,
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--color-text-secondary)',
                            }}
                          >
                            {`{{${variableKey}}}`}
                          </span>
                        ))
                      ) : (
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--color-text-muted)',
                            border: '1px dashed var(--color-border)',
                            borderRadius: 999,
                            padding: '3px 10px',
                          }}
                        >
                          未绑定
                        </span>
                      )}
                      {(param.description || param.defaultValue) && (
                        <span
                          style={{
                            fontSize: 11,
                            color: 'var(--color-text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            marginLeft: 'auto',
                          }}
                          title={[param.description, param.defaultValue ? `默认 ${param.defaultValue}` : ''].filter(Boolean).join(' · ')}
                        >
                          {[param.description, param.defaultValue ? `默认 ${param.defaultValue}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </div>
                    {/* 输入行：运行值整宽 */}
                    <input
                      type={param.type === 'number' || param.type === 'integer' ? 'number' : 'text'}
                      value={runParams[param.key] || ''}
                      onChange={(event) => setRunParams((current) => ({ ...current, [param.key]: event.target.value }))}
                      placeholder={param.defaultValue ? `默认值: ${param.defaultValue}` : `请输入 ${param.key} 的值`}
                      aria-label={`${param.key} 运行值`}
                      className="form-input"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icons.Activity size={16} />
              <strong style={{ fontSize: 14 }}>调试说明</strong>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 14,
                alignItems: 'start',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--color-text-secondary)',
                    lineHeight: 1.75,
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--color-bg-subtle)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  调试不会要求你先保存整个 DB API；当前表单里的数据库、SQL 和绑定关系会直接参与本次执行。
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: 10,
                  }}
                >
                  {[
                    {
                      label: '预览上限',
                      value: `${previewLimit || '10'} 条预览上限`,
                      accent: 'var(--color-primary-accent)',
                    },
                    {
                      label: '运行入口',
                      value: path ? runtimePath('db', path) : `${DB_RUNTIME_PREFIX}/...`,
                      accent: 'var(--color-success)',
                    },
                    {
                      label: '绑定数据库',
                      value: selectedSqlInstance?.name || '未选择',
                      accent: 'var(--color-warning)',
                    },
                    {
                      label: '命令变量数',
                      value: `${sqlVariables.length} 个`,
                      accent: 'var(--color-text)',
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-lg)',
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-bg-subtle)',
                        boxShadow: 'var(--shadow-sm)',
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          letterSpacing: '0.04em',
                          textTransform: 'uppercase',
                          color: 'var(--color-text-muted)',
                          marginBottom: 6,
                        }}
                      >
                        {item.label}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: item.accent,
                          fontFamily: item.label === '运行入口' ? 'var(--font-mono)' : 'inherit',
                          whiteSpace: item.label === '预览上限' ? 'nowrap' : 'normal',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--color-bg-subtle)',
                    overflow: 'hidden',
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--color-border)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11,
                      fontWeight: 800,
                      color: 'var(--color-text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    <Icons.Code size={14} />
                    执行 SQL 模版预览
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: '12px 14px',
                      maxHeight: 148,
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontSize: 12,
                      lineHeight: 1.75,
                      fontFamily: 'var(--font-mono)',
                      color: sqlTemplate.trim() ? 'var(--color-text-secondary)' : 'var(--color-text-muted)',
                      background: 'rgba(255,255,255,0.72)',
                    }}
                  >
                    {sqlTemplate.trim() || '暂未配置命令，请先前往命令编辑页编写。'}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>

        {runDrawerOpen && runResult && (
          <QueryResultDrawer
            result={runResult}
            title="运行调试结果"
            runTime={runTime}
            emptyText="执行成功，但当前没有返回数据。"
            closeLabel="关闭调试结果"
            returnFocusRef={runButtonRef}
            onClose={() => setRunDrawerOpen(false)}
            variables={(Array.isArray(runResult._meta?.resolvedBindings)
              ? (runResult._meta!.resolvedBindings as Array<{ variableKey: string; value: unknown }>)
              : []
            ).map((binding) => ({
              key: binding.variableKey,
              label: customParams.find((param) => param.key === binding.variableKey)?.description,
              value: drawerParams?.[binding.variableKey] ?? String(binding.value ?? ''),
            }))}
            onTrialRun={(values) => void handleRun(values)}
            trialRunning={isRunning}
          />
        )}
      </div>
    </div>
  );

  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarTitle}>
            <span>DB API 列表</span>
            <button className="btn btn-icon btn-ghost" onClick={() => unsavedGuard.confirmAction(() => resetEditor())} title="新建 DB API">
              <Icons.Plus size={18} />
            </button>
          </div>
          <div className="search-bar" style={{ maxWidth: '100%' }}>
            <Icons.Search className="search-bar-icon" size={14} />
            <input
              type="text"
              className="search-bar-input"
              style={{ height: 36 }}
              placeholder="搜索 DB API..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <FormSelect
            className="form-select"
            aria-label="按绑定数据库实例筛选"
            value={instanceFilter}
            onChange={(event) => setInstanceFilter(event.target.value)}
          >
            <option value="">全部数据库实例</option>
            {databaseInstances.map((instance) => (
              <option key={instance.id} value={instance.id}>
                {instance.name} · {instance.type.toUpperCase()}
              </option>
            ))}
          </FormSelect>
        </div>

        <div className={styles.apiList}>
          {Object.keys(groupedDbApis).length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Icons.Database size={48} strokeWidth={1} style={{ opacity: 0.3, marginBottom: 16 }} />
              <div style={{ fontSize: 13 }}>暂无 DB API 配置</div>
            </div>
          ) : (
            Object.entries(groupedDbApis).map(([group, list]) => (
              <div key={group}>
                <div
                  onClick={() => toggleGroup(group)}
                  title={expandedGroups[group] !== false ? '点击收拢该分组' : '点击展开该分组'}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    fontSize: 11,
                    fontWeight: 800,
                    color: 'var(--color-text-muted)',
                    background: 'var(--color-bg-subtle)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    margin: '2px 4px',
                    borderRadius: 'var(--radius-md)',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icons.ChevronRight
                      size={12}
                      style={{
                        transform: expandedGroups[group] !== false ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s',
                      }}
                    />
                    {group}
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--color-bg-hover)', padding: '2px 7px', borderRadius: 999 }}>{list.length}</span>
                </div>
                {expandedGroups[group] !== false && list.map((item) => (
                  <div
                    key={item.id}
                    className={`${styles.apiItem} ${activeId === item.id ? styles.active : ''}`}
                    style={{ padding: '10px 16px', borderBottom: '1px solid var(--color-bg-subtle)' }}
                    onClick={() => {
                      unsavedGuard.confirmAction(() => {
                        // push 留历史记录，返回可回到上一个条目；
                        // 直接同步导航状态（与 popstate 同一条链路），由导航 effect 统一加载详情
                        router.push(`/db-api?edit=${item.id}`);
                        setNavigationState({ editId: item.id, draftKey: null });
                        clearDbApiDraft(activeDraftKey);
                        setActiveDraftKey(null);
                      });
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                      <span className={`method-badge method-${item.method.toLowerCase()}`} style={{ transform: 'scale(0.8)', transformOrigin: 'left' }}>
                        {item.method}
                      </span>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--color-text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.name}
                      </span>
                      {instanceNameById.get(item.databaseInstanceId) && (
                        <span
                          title={`绑定实例：${instanceNameById.get(item.databaseInstanceId)}`}
                          style={{
                            marginLeft: 'auto',
                            flexShrink: 0,
                            maxWidth: 96,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontSize: 10,
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--color-bg-subtle)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--color-text-muted)',
                          }}
                        >
                          {instanceNameById.get(item.databaseInstanceId)}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span
                        style={{
                          fontSize: 11,
                          color: 'var(--color-text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        <span style={{ color: 'var(--color-primary-accent)' }}>{DB_RUNTIME_PREFIX}</span>
                        {stripRuntimePrefix(item.path, 'db')}
                      </span>
                      <CopyCurlButton
                        loadSpec={async () => {
                          const res = await fetch(`/api/db-apis/${item.id}`);
                          if (!res.ok) throw new Error('Failed to load detail');
                          const detail = await res.json();
                          return {
                            method: detail.method,
                            url: `${window.location.origin}${runtimePath('db', detail.path)}`,
                            params: (detail.customParams || []).map((p: { key: string; defaultValue?: string }) => ({ key: p.key, value: p.defaultValue ?? '' })),
                            access: { kind: 'db-api', apiId: item.id },
                          };
                        }}
                        onToast={(message) => showToast(message, 'success')}
                        revokeApiId={item.id}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </aside>

      <main className={styles.mainPanel}>
        {!activeId && !isDraftOpen ? (
          <div className={styles.emptyCenter}>
            <div
              style={{
                width: 84,
                height: 84,
                background: 'var(--color-bg-subtle)',
                borderRadius: 'var(--radius-xl)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-text-muted)',
              }}
            >
              <Icons.Database size={40} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700 }}>DB API 工作台</h3>
            <p style={{ color: 'var(--color-text-muted)', fontSize: 14, maxWidth: 460, textAlign: 'center' }}>
              主页面专注接口入参、数据源与运行调试；SQL 编写、预览与库表查看则进入独立编辑页处理。
            </p>
            <button className="btn btn-primary" onClick={() => unsavedGuard.confirmAction(() => resetEditor())}>
              <Icons.Plus size={18} />
              新建 DB API
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            {/* 页头：单行 = 名称/分组/未保存（左）/ tabs（绝对居中）/ 操作（右）；分组在名称下方 */}
            <div
              className="editor-nav"
              style={{
                padding: '10px 20px',
                borderBottom: '1px solid var(--color-border)',
                background: 'white',
              }}
            >
              <div className="editor-nav-row">
                <div className="editor-nav-title">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: '100%' }}>
                    <strong
                      style={{ fontSize: 18, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={name}
                    >
                      {name || '未命名 DB API'}
                    </strong>
                    {draftStatus !== 'none' && (
                      <span
                        title={draftStatus === 'draft' ? '当前已保存配置与最新发布版本不一致（或从未发布版本）' : '当前已保存配置与最新发布版本一致'}
                        style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, ...(draftStatus === 'draft'
                          ? { color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 10%, white)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' }
                          : { color: 'var(--color-success)', background: 'color-mix(in srgb, var(--color-success) 10%, white)', border: '1px solid color-mix(in srgb, var(--color-success) 30%, transparent)' }) }}
                      >
                        {draftStatus === 'draft' ? '草稿' : '已发布'}
                      </span>
                    )}
                    {isDirty && (
                      <span title="有未保存的修改" style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 999, background: 'var(--color-warning-soft, #fffbeb)', color: '#b45309', fontSize: 11.5, fontWeight: 700 }}>
                        <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
                        未保存
                      </span>
                    )}
                  </div>
                  <span className="editor-nav-group" title={apiGroup}>
                    <Icons.Layers size={11} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{apiGroup || '未分组'}</span>
                  </span>
                </div>
                <div className={`tabs editor-nav-tabs ${styles.tabsHead}`}>
                  <button className={`tab ${viewMode === 'design' ? 'active' : ''}`} onClick={() => setViewMode('design')}>
                    配置设计
                  </button>
                  <button className={`tab ${viewMode === 'run' ? 'active' : ''}`} onClick={() => setViewMode('run')}>
                    运行调试
                  </button>
                  <button className={`tab ${viewMode === 'versions' ? 'active' : ''}`} onClick={() => setViewMode('versions')}>
                    版本
                  </button>
                  <button className={`tab ${viewMode === 'dep' ? 'active' : ''}`} onClick={() => setViewMode('dep')}>
                    依赖关系
                  </button>
                </div>
                <div className="editor-nav-actions">
                  <button className="btn btn-secondary" onClick={handleOpenSqlEditor}>
                    <Icons.Code size={16} />
                    前往命令编辑页
                  </button>
                  <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                    {saving ? '保存中…' : '保存'}
                  </button>
                  {activeId && (
                    <button className="btn btn-secondary" onClick={() => void openPublish()} title="把当前已保存的配置发布为新版本">
                      <Icons.Layers size={15} />
                      发布
                    </button>
                  )}
                  {activeId && (
                    <button className="btn btn-ghost btn-icon" onClick={handleDelete} title="删除">
                      <Icons.Trash size={18} style={{ color: 'var(--color-danger)' }} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div style={{ padding: '24px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)' }}>
              <div style={{ display: 'flex', gap: 12, maxWidth: 1120, alignItems: 'center' }}>
                <div
                  style={{
                    display: 'flex',
                    flex: 1,
                    background: 'white',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                    overflow: 'hidden',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <FormSelect
                    value={method}
                    onChange={(event) => {
                      setHasUserEdited(true);
                      setMethod(event.target.value);
                    }}
                    className="form-select"
                    style={{ width: 110, border: 'none', borderRight: '1px solid var(--color-border)', borderRadius: 0, fontWeight: 700, fontSize: 13, height: 42 }}
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </FormSelect>
                  <span className={styles.routePrefix}>{DB_RUNTIME_PREFIX}</span>
                  <input
                    type="text"
                    value={path}
                    onChange={(event) => {
                      setHasUserEdited(true);
                      setPath(event.target.value);
                    }}
                    className="form-input"
                    style={{ flex: 1, border: 'none', fontFamily: 'var(--font-mono)', fontSize: 13 }}
                    placeholder="/query/orders"
                    aria-label="DB API 路径"
                  />
                </div>

              </div>
            </div>

            {viewMode === 'design' ? renderDesignMode() : viewMode === 'run' ? renderRunMode() : viewMode === 'versions' ? (
              <VersionHistoryPanel
                key={versionsRefreshKey}
                module="db-apis"
                apiId={activeId || ''}
                currentConfig={savedConfigRef.current}
                onChanged={() => {
                  if (!activeId) return;
                  fetch(`/api/db-apis/${activeId}`)
                    .then((res) => (res.ok ? res.json() : null))
                    .then((detail: DbApiConfig | null) => {
                      if (detail) applyConfig(detail, { id: activeId, keepViewMode: true });
                    })
                    .catch(() => showToast('刷新接口详情失败', 'error'));
                }}
              />
            ) : (
              <div style={{ padding: '24px 28px', overflow: 'auto' }}>
                <DependencyPanel apiType="db-api" apiId={activeId || ''} />
              </div>
            )}
          </div>
        )}
      </main>

      {toast && (
        <div
          style={{
            position: 'fixed',
            right: 24,
            bottom: 24,
            padding: '12px 16px',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-border)',
            background: toast.type === 'success' ? 'white' : 'var(--color-danger-soft)',
            color: toast.type === 'success' ? 'var(--color-text)' : 'var(--color-danger)',
            boxShadow: 'var(--shadow-lg)',
            zIndex: 1000,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {toast.message}
        </div>
      )}

      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      <PublishVersionDialog
        open={publishOpen}
        nextVersion={publishVersions.next}
        latestVersion={publishVersions.latest}
        dirty={isDirty}
        canSaveFirst
        busy={publishingVersion}
        error={publishError}
        onCancel={() => setPublishOpen(false)}
        onConfirm={(comment, options) => void publishDbApiVersion(comment, options.saveFirst)}
      />

      <ErrorDialog message={saveError} onClose={() => setSaveError(null)} />
    </div>
  );
}
