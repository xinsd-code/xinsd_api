'use client';

import FormSelect from '@/components/FormSelect';
import { useState, useEffect, useMemo, useCallback, useRef, useId } from 'react';
import { useRouter } from 'next/navigation';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import ErrorDialog from '@/components/ErrorDialog';
import CopyCurlButton from '@/components/CopyCurlButton';
import { ApiClientSummary, ApiForwardConfig, ApiForwardSummary, ApiForwardTargetType, CustomParamDef, DbApiConfig, DbApiSummary, MockAPISummary, ParamBinding, KeyValuePair, OrchestrationConfig } from '@/lib/types';
import JsonEditor from '@/components/JsonEditor';
import { usePageEditor, usePageHelp } from '@/components/PageHelpContext';
import { applyOrchestrationEdits, orchestrationFields } from '@/lib/help-orchestration';
import OrchestrationEditor, { validateWorkflowConfig } from '@/components/OrchestrationEditor';
import { Icons } from '@/components/Icons';
import DependencyPanel from '@/components/DependencyPanel';
import ApiVersionSelect from '@/components/ApiVersionSelect';
import VersionHistoryPanel from '@/components/VersionHistoryPanel';
import PublishVersionDialog from '@/components/PublishVersionDialog';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import { FORWARD_RUNTIME_PREFIX, runtimePath, stripRuntimePrefix } from '@/lib/runtime-path';
import styles from './page.module.css';

function CustomParamEditor({
  params,
  onChange,
}: {
  params: CustomParamDef[];
  onChange: (params: CustomParamDef[]) => void;
}) {
  const handleAdd = () => {
    onChange([...params, { key: '', type: 'string', description: '', defaultValue: '' }]);
  };

  const handleUpdate = (index: number, field: keyof CustomParamDef, value: string) => {
    const newParams = [...params];
    newParams[index] = { ...newParams[index], [field]: value };
    onChange(newParams);
  };

  const handleRemove = (index: number) => {
    onChange(params.filter((_, i) => i !== index));
  };

  return (
    <div className={`card ${styles.sectionCard}`}>
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icons.Layers size={18} />
          <h3 className="section-title">输入参数定义</h3>
          <span className={styles.listEmptyHint} style={{ maxWidth: 340, marginLeft: 4 }}>调用方传入的变量，可绑定到目标接口或参与编排</span>
        </div>
        <button onClick={handleAdd} className="btn btn-secondary btn-sm">
          <Icons.Plus size={14} />
          添加参数
        </button>
      </div>

      {params.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {params.map((p, i) => (
            <div key={i} className={styles.paramRow}>
              <input
                type="text"
                placeholder="键名"
                value={p.key}
                onChange={(e) => handleUpdate(i, 'key', e.target.value)}
                className="form-input" style={{ height: 34, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
              />
              <FormSelect
                value={p.type}
                onChange={(e) => handleUpdate(i, 'type', e.target.value)}
                className="form-select" style={{ height: 34, fontSize: 12.5 }}
              >
                <option value="string">string</option>
                <option value="number">number</option>
                <option value="integer">integer</option>
                <option value="boolean">boolean</option>
                <option value="array">array</option>
              </FormSelect>
              <input
                type="text"
                placeholder="默认值"
                value={p.defaultValue || ''}
                onChange={(e) => handleUpdate(i, 'defaultValue', e.target.value)}
                className="form-input" style={{ height: 34, fontSize: 12.5 }}
              />
              <input
                type="text"
                placeholder="描述说明"
                value={p.description || ''}
                onChange={(e) => handleUpdate(i, 'description', e.target.value)}
                className={`form-input ${styles.descCol}`} style={{ height: 34, fontSize: 12.5 }}
              />
              <button
                onClick={() => handleRemove(i)}
                className="btn btn-ghost btn-icon btn-sm" style={{ color: 'var(--color-danger)', justifySelf: 'end' }}
                title="删除该参数"
              >
                <Icons.Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.paramRowEmpty}>
          未定义输入参数。定义后可在下方绑定到目标接口，或在编排中用 <code>$param.键名</code> 引用。
        </div>
      )}
    </div>
  );
}

function ParamBindingEditor({
  targetParams,
  customParams,
  bindings,
  onChange,
}: {
  targetParams: KeyValuePair[];
  customParams: CustomParamDef[];
  bindings: ParamBinding[];
  onChange: (bindings: ParamBinding[]) => void;
}) {
  const getBindingFor = (targetKey: string) => {
    return bindings.find(b => b.targetParamKey === targetKey);
  };

  // staticValue 用字段存在性表达静态模式（可为空串），不能把空串折叠成 undefined，否则静态模式丢失
  const handleUpdate = (targetKey: string, customKey: string, staticVal?: string) => {
    const newBindings = bindings.filter(b => b.targetParamKey !== targetKey);
    newBindings.push({ targetParamKey: targetKey, customParamKey: customKey || undefined, staticValue: staticVal });
    onChange(newBindings);
  };

  if (targetParams.length === 0) {
    return null;
  }

  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
        <Icons.Refresh size={16} />
        <h3 style={{ fontSize: 15, fontWeight: 800 }}>参数映射绑定</h3>
        <span className={styles.listEmptyHint} style={{ marginLeft: 4 }}>把目标接口参数接到入参或固定值</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {targetParams.map((tp, i) => {
          const binding = getBindingFor(tp.key);
          const isMappingStatic = binding?.staticValue !== undefined && !binding.customParamKey;

          return (
            <div key={i} className={styles.bindingRow}>
              <div className={styles.bindingRowLeft}>
                <div className={styles.bindingRowKey}>{tp.key}</div>
                <div className={styles.bindingRowSub}>目标接口参数{tp.type ? ` · ${tp.type}` : ''}</div>
              </div>

              <Icons.ChevronRight size={16} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />

              <div className={styles.bindingRowRight}>
                <FormSelect
                  className="form-select" style={{ flex: 1, height: 34, fontSize: 12.5, minWidth: '140px' }}
                  value={isMappingStatic ? '__static__' : (binding?.customParamKey || '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__static__') {
                      handleUpdate(tp.key, '', binding?.staticValue ?? '');
                    } else if (val) {
                      handleUpdate(tp.key, val);
                    } else {
                      onChange(bindings.filter(b => b.targetParamKey !== tp.key));
                    }
                  }}
                >
                  <option value="">-- 未绑定 --</option>
                  <optgroup label="自定义输入参数">
                    {customParams.map(cp => (
                      <option key={cp.key} value={cp.key}>{cp.key} ({cp.type})</option>
                    ))}
                  </optgroup>
                  <option value="__static__">固定静态值</option>
                </FormSelect>

                {isMappingStatic && (
                  <input
                    type="text"
                    placeholder="输入固定值"
                    className="form-input" style={{ flex: 1, height: 34, fontSize: 12.5 }}
                    value={binding?.staticValue || ''}
                    onChange={(e) => handleUpdate(tp.key, '', e.target.value)}
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  );
}

export default function ApiForwardPage() {
  const router = useRouter();
  const [forwards, setForwards] = useState<ApiForwardSummary[]>([]);
  const [mocks, setMocks] = useState<MockAPISummary[]>([]);
  const [apiClients, setApiClients] = useState<ApiClientSummary[]>([]);
  const [dbApis, setDbApis] = useState<DbApiSummary[]>([]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeForwardDetail, setActiveForwardDetail] = useState<ApiForwardConfig | null>(null);
  /** 右侧是否处于空态欢迎页：仅由 resetToEmpty/applyNewDraft 显式切换，不能用 !name 等草稿内容推导（清空名称会误判为空态，整个编辑页被卸载） */
  const [blankState, setBlankState] = useState(true);
  // 已加载进编辑器的转发 id：避免 popstate（含守卫 pushState 触发）对同一配置重复拉取
  const handledEditIdRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // 编辑器状态
  const [name, setName] = useState('');
  const [apiGroup, setApiGroup] = useState('未分组');
  const [description, setDescription] = useState('');
  const [method, setMethod] = useState('');
  const [path, setPath] = useState('');

  const [customParams, setCustomParams] = useState<CustomParamDef[]>([]);
  const [targetType, setTargetType] = useState<ApiForwardTargetType>('api-client');
  const [targetId, setTargetId] = useState<string>('');
  /** 绑定目标的版本固定：null=跟随最新已发布版本 */
  const [targetVersion, setTargetVersion] = useState<number | null>(null);
  const [targetParams, setTargetParams] = useState<KeyValuePair[]>([]);
  const [paramBindings, setParamBindings] = useState<ParamBinding[]>([]);
  const [orchestration, setOrchestration] = useState<OrchestrationConfig>({ nodes: [] });

  const [viewMode, setViewMode] = useState<'design' | 'run' | 'dep' | 'versions'>('design');
  const [runParams, setRunParams] = useState<Record<string, string>>({});
  const [runResult, setRunResult] = useState<unknown>(null);
  const [runStatus, setRunStatus] = useState<number | null>(null);
  const [runTime, setRunTime] = useState<number>(0);
  /** 切换转发配置的请求序号：只允许最新一次点击的详情响应写回状态 */
  const detailRequestSeqRef = useRef(0);
  const [saving, setSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const deleteDialogRef = useDialogFocus(confirmDeleteOpen && Boolean(activeId), () => setConfirmDeleteOpen(false), deleting);
  const deleteTitleId = useId();
  const deleteDescriptionId = useId();
  /** 保存失败的弹框文案（后端权威校验的报错，如接口路径重复）；为空不展示 */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [baselineSignature, setBaselineSignature] = useState(() => JSON.stringify({
    name: '',
    apiGroup: '未分组',
    description: '',
    method: '',
    path: '',
    customParams: [],
    targetType: 'api-client',
    targetId: '',
    targetVersion: null,
    paramBindings: [],
    orchestration: { nodes: [] },
  }));
  const currentSignature = useMemo(() => JSON.stringify({
    name,
    apiGroup,
    description,
    method,
    path,
    customParams,
    targetType,
    targetId,
    targetVersion,
    paramBindings,
    orchestration,
  }), [apiGroup, customParams, description, method, name, orchestration, paramBindings, path, targetId, targetType, targetVersion]);
  const isDirty = currentSignature !== baselineSignature;

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    fetchForwards();
    fetchTargets();
  }, []);

  // 支持从正式接口跳转：/api-forward?edit=<id> 直接打开该转发配置
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const editId = new URLSearchParams(window.location.search).get('edit');
    if (!editId) return;
    handledEditIdRef.current = editId;
    void (async () => {
      try {
        const detail = await fetchForwardDetail(editId);
        setActiveId(editId);
        setActiveForwardDetail(detail);
      } catch (e) {
        handledEditIdRef.current = null;
        console.error('Failed to load forward from query', e);
        showToast('加载转发配置失败', 'error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchForwards = async () => {
    try {
      const res = await fetch('/api/forwards');
      if (res.ok) {
        const data = await res.json();
        setForwards(data);
      }
    } catch (e) {
      console.error('Failed to fetch forwards', e);
    }
  };

  const fetchForwardDetail = async (id: string): Promise<ApiForwardConfig> => {
    const res = await fetch(`/api/forwards/${id}`);
    if (!res.ok) throw new Error('Failed to load detail');
    return await res.json();
  };

  const fetchTargets = async () => {
    try {
      const [mockRes, clientRes, dbApiRes] = await Promise.all([
        fetch('/api/mocks'),
        fetch('/api/api-client'),
        fetch('/api/db-apis')
      ]);
      if (mockRes.ok) setMocks(await mockRes.json());
      if (clientRes.ok) setApiClients(await clientRes.json());
      if (dbApiRes.ok) setDbApis(await dbApiRes.json());
    } catch (e) {
      console.error('Failed to fetch targets', e);
    }
  };

  // 当目标接口变更时，异步获取该目标的 requestParams
  useEffect(() => {
    if (!targetId) {
      setTargetParams([]);
      return;
    }
    const controller = new AbortController();
    const endpoint = targetType === 'mock'
      ? `/api/mocks/${targetId}`
      : targetType === 'api-client'
        ? `/api/api-client/${targetId}`
        : `/api/db-apis/${targetId}`;
    fetch(endpoint, { signal: controller.signal })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (!data) {
          setTargetParams([]);
          return;
        }

        if (targetType === 'db-api') {
          const detail = data as DbApiConfig;
          setTargetParams((detail.customParams || []).map((param) => ({
            key: param.key,
            value: param.defaultValue || '',
            type: param.type,
          })));
          return;
        }

        setTargetParams(data.requestParams || []);
      })
      .catch(() => {
        // 请求被取消（切换目标）时不要清空参数，交给新一次请求写回
        if (!controller.signal.aborted) {
          setTargetParams([]);
        }
      });
    return () => controller.abort();
  }, [targetId, targetType]);

  const activeForward = activeForwardDetail;
  /** 版本面板发布/切换/还原后刷新详情时，保持停留在「版本」tab 而不跳回配置设计 */
  const keepViewModeRef = useRef(false);

  // ---------- 编排版本状态：编排内容（含工作流）需发布为新版本后才对运行时生效 ----------
  const [orchVersion, setOrchVersion] = useState<{ active: number; latest: number; hasVersions: boolean; unpublishedChanges: boolean }>({ active: 0, latest: 0, hasVersions: false, unpublishedChanges: false });
  // 草稿/已发布状态：已保存编排设置与最新发布版本不一致（或从未发布）时「草稿」，一致时「已发布」
  const [draftStatus, setDraftStatus] = useState<'draft' | 'published' | 'none'>('none');
  const [workflowPublishOpen, setWorkflowPublishOpen] = useState(false);
  const [workflowPublishError, setWorkflowPublishError] = useState<string | null>(null);
  /** 页头/工作流发布成功后让版本面板重挂载刷新 */
  const [versionsRefreshKey, setVersionsRefreshKey] = useState(0);
  const [publishingVersion, setPublishingVersion] = useState(false);

  /** 键序无关的语义序列化：实时行与快照的字段顺序可能不同，比较前先规范化 */
  const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(value as Record<string, unknown>).sort()) {
        sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
      }
      return sorted;
    }
    return value;
  };
  const orchestrationSettingsSignature = (s: Record<string, unknown> | null | undefined) => JSON.stringify(canonicalize({
    targetType: s?.targetType ?? '',
    targetId: s?.targetId ?? '',
    targetVersion: s?.targetVersion ?? null,
    paramBindings: s?.paramBindings ?? [],
    orchestration: s?.orchestration ?? { nodes: [] },
    redisConfig: s?.redisConfig ?? { enabled: false },
  }));

  useEffect(() => {
    if (!activeId) {
      setOrchVersion({ active: 0, latest: 0, hasVersions: false, unpublishedChanges: false });
      setDraftStatus('none');
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/forwards/${activeId}/versions`);
        const list: Array<{ id: number; version: number; active: boolean }> = res.ok ? await res.json() : [];
        if (cancelled) return;
        const latest = list[0]?.version ?? 0;
        // 草稿判定：从未发布，或已保存编排设置与最新发布版本快照不一致；一致则「已发布」
        if (list.length === 0) {
          setDraftStatus('draft');
        } else if (activeForward) {
          const latestEntry = list[0];
          const latestDetailRes = await fetch(`/api/forwards/${activeId}/versions/${latestEntry.id}`);
          const latestDetail: { config?: Record<string, unknown> } | null = latestDetailRes.ok ? await latestDetailRes.json() : null;
          if (cancelled) return;
          const latestSig = orchestrationSettingsSignature(latestDetail?.config ?? null);
          const liveSig = orchestrationSettingsSignature(activeForward as unknown as Record<string, unknown>);
          setDraftStatus(latestSig === liveSig ? 'published' : 'draft');
        }
        const activeEntry = list.find((item) => item.active);
        if (!activeEntry) {
          setOrchVersion({ active: 0, latest, hasVersions: list.length > 0, unpublishedChanges: false });
          return;
        }
        const detailRes = await fetch(`/api/forwards/${activeId}/versions/${activeEntry.id}`);
        const detail: { config?: Record<string, unknown> } | null = detailRes.ok ? await detailRes.json() : null;
        if (cancelled || !activeForward) return;
        const snapshotSig = orchestrationSettingsSignature(detail?.config ?? null);
        const liveSig = orchestrationSettingsSignature(activeForward as unknown as Record<string, unknown>);
        setOrchVersion({ active: activeEntry.version, latest, hasVersions: list.length > 0, unpublishedChanges: snapshotSig !== liveSig });
      } catch {
        if (!cancelled) setOrchVersion((prev) => ({ ...prev, active: 0, unpublishedChanges: false }));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeForward?.updatedAt, versionsRefreshKey]);

  const publishWorkflowVersion = async (comment: string, saveFirst: boolean) => {
    if (!activeId) return;
    setPublishingVersion(true);
    setWorkflowPublishError(null);
    try {
      if (saveFirst) {
        // 先保存编辑区改动；保存失败已由 saveCurrent 弹框提示，保持弹窗打开供重试
        const saved = await saveCurrent();
        if (!saved) {
          setWorkflowPublishError('配置保存失败，请先修正后再发布');
          return;
        }
      }
      const res = await fetch(`/api/forwards/${activeId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || `发布失败（${res.status}）`);
      setWorkflowPublishOpen(false);
      keepViewModeRef.current = true;
      setVersionsRefreshKey((k) => k + 1);
      const detail = await fetchForwardDetail(activeId);
      setActiveForwardDetail(detail);
      showToast('编排版本已发布并生效');
    } catch (e) {
      // 失败保持弹窗打开（含「内容相同返回 400」的常规路径），保留已输入的版本说明供重试
      setWorkflowPublishError((e as Error).message);
    } finally {
      setPublishingVersion(false);
    }
  };

  useEffect(() => {
    if (activeForward) {
      setName(activeForward.name);
      setApiGroup(activeForward.apiGroup || '未分组');
      setDescription(activeForward.description || '');
      setMethod(activeForward.method);
      setPath(stripRuntimePrefix(activeForward.path, 'forward'));
      setCustomParams(activeForward.customParams || []);
      setTargetType(activeForward.targetType);
      setTargetId(activeForward.targetId);
      setTargetVersion(activeForward.targetVersion ?? null);
      setParamBindings(activeForward.paramBindings || []);
      const savedOrchestration = activeForward.orchestration ?? { nodes: [] };
      setOrchestration(savedOrchestration);
      if (keepViewModeRef.current) {
        keepViewModeRef.current = false;
      } else {
        setViewMode('design');
      }
      setRunResult(null);
      setRunStatus(null);

      const initialRunParams: Record<string, string> = {};
      (activeForward.customParams || []).forEach(p => {
        initialRunParams[p.key] = p.defaultValue || '';
      });
      setRunParams(initialRunParams);
      setBaselineSignature(JSON.stringify({
        name: activeForward.name,
        apiGroup: activeForward.apiGroup || '未分组',
        description: activeForward.description || '',
        method: activeForward.method,
        path: stripRuntimePrefix(activeForward.path, 'forward'),
        customParams: activeForward.customParams || [],
        targetType: activeForward.targetType,
        targetId: activeForward.targetId,
        targetVersion: activeForward.targetVersion ?? null,
        paramBindings: activeForward.paramBindings || [],
        orchestration: savedOrchestration,
      }));
    }
  }, [activeId, activeForward]);

  const applyNewDraft = useCallback(() => {
    const nextPath = '/' + Math.random().toString(36).substring(7);
    // 使在途的详情请求失效，避免旧响应覆盖新建草稿
    detailRequestSeqRef.current += 1;
    setBlankState(false);
    setActiveId(null);
    setActiveForwardDetail(null);
    setName('新建转发接口');
    setApiGroup('未分组');
    setDescription('');
    setMethod('POST');
    setPath(nextPath);
    setCustomParams([]);
    setTargetType('api-client');
    setTargetId('');
    setTargetVersion(null);
    setParamBindings([]);
    setOrchestration({ nodes: [] });
    setViewMode('design');
    setRunResult(null);
    setRunStatus(null);
    setRunParams({});
    setRunTime(0);
    setBaselineSignature(JSON.stringify({
      name: '新建转发接口',
      apiGroup: '未分组',
      description: '',
      method: 'POST',
      path: nextPath,
      customParams: [],
      targetType: 'api-client',
      targetId: '',
      targetVersion: null,
      paramBindings: [],
      orchestration: { nodes: [] },
    }));
  }, []);

  /** 恢复进页时的空态（右侧居中引导页）：浏览器返回到无参数 URL 时使用 */
  const resetToEmpty = useCallback(() => {
    detailRequestSeqRef.current += 1;
    setBlankState(true);
    setActiveId(null);
    setActiveForwardDetail(null);
    setName('');
    setApiGroup('未分组');
    setDescription('');
    setMethod('');
    setPath('');
    setCustomParams([]);
    setTargetType('api-client');
    setTargetId('');
    setTargetVersion(null);
    setParamBindings([]);
    setOrchestration({ nodes: [] });
    setViewMode('design');
    setRunResult(null);
    setRunStatus(null);
    setRunParams({});
    setRunTime(0);
    setBaselineSignature(JSON.stringify({
      name: '',
      apiGroup: '未分组',
      description: '',
      method: '',
      path: '',
      customParams: [],
      targetType: 'api-client',
      targetId: '',
      targetVersion: null,
      paramBindings: [],
      orchestration: { nodes: [] },
    }));
  }, []);

  // 守卫的 popstate 监听必须先于下方 syncFromLocation 注册（window 目标按注册顺序触发），
  // 否则浏览器返回时页面恢复逻辑抢先重置草稿，未保存确认框永远不弹
  const unsavedGuard = useUnsavedChangesGuard({
    enabled: true,
    isDirty,
    onSave: () => saveCurrent(),
  });
  const { releaseHistory } = unsavedGuard;

  // 选中/新建都写 URL（push），浏览器返回/前进时按 URL 恢复对应视图
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const editId = params.get('edit');
      if (editId) {
        if (handledEditIdRef.current === editId) return;
        void (async () => {
          try {
            const requestId = ++detailRequestSeqRef.current;
            const detail = await fetchForwardDetail(editId);
            if (requestId !== detailRequestSeqRef.current) return;
            handledEditIdRef.current = editId;
            setActiveId(editId);
            setActiveForwardDetail(detail);
          } catch (e) {
            console.error('Failed to load forward from query', e);
            showToast('加载转发配置失败', 'error');
          }
        })();
      } else if (params.get('new') === '1') {
        handledEditIdRef.current = null;
        applyNewDraft();
      } else {
        handledEditIdRef.current = null;
        resetToEmpty();
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [applyNewDraft, resetToEmpty, showToast]);

  const saveCurrent = useCallback(async (nextOrchestration?: OrchestrationConfig | React.MouseEvent<HTMLButtonElement>): Promise<boolean> => {
    if (saving) return false;
    const orchestrationToSave = nextOrchestration && 'nodes' in nextOrchestration
      ? nextOrchestration
      : orchestration;
    const payload = {
      name,
      apiGroup,
      description,
      method,
      path,
      customParams,
      targetType,
      targetId,
      targetVersion,
      paramBindings,
      orchestration: orchestrationToSave,
    };

    setSaving(true);
    try {
      const res = activeId
        ? await fetch(`/api/forwards/${activeId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        : await fetch('/api/forwards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

      if (res.ok) {
        const saved: ApiForwardConfig = await res.json();
        await releaseHistory();
        await fetchForwards();
        if (!activeId) {
          setActiveId(saved.id);
        }
        setActiveForwardDetail(saved);
        // 保存后把当前历史条目对齐到已保存的配置（新建时 ?new=1 → ?edit=<id>）
        handledEditIdRef.current = saved.id;
        router.replace(`/api-forward?edit=${saved.id}`);
        showToast('配置已保存');
        return true;
      } else {
        const payload = await res.json().catch(() => null);
        setSaveError(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : '保存失败，请稍后重试');
        return false;
      }
    } catch (e) {
      console.error(e);
      setSaveError('保存时发生错误，请稍后重试');
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeId, apiGroup, customParams, description, method, name, orchestration, paramBindings, path, releaseHistory, router, saving, showToast, targetId, targetType, targetVersion]);

  const handleSave = useCallback((nextOrchestration?: OrchestrationConfig | React.MouseEvent<HTMLButtonElement>) => {
    void saveCurrent(nextOrchestration);
  }, [saveCurrent]);



  const handleCreateNew = useCallback(() => {
    unsavedGuard.confirmAction(() => {
      handledEditIdRef.current = null;
      applyNewDraft();
      router.push('/api-forward?new=1');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyNewDraft, unsavedGuard]);

  const handleDelete = async () => {
    if (!activeId || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/forwards/${activeId}`, { method: 'DELETE' });
      if (res.ok) {
        // 删除后重置整个表单，避免残留的已删配置被再次保存“复活”
        handledEditIdRef.current = null;
        applyNewDraft();
        router.replace('/api-forward?new=1');
        showToast('接口已删除');
        fetchForwards();
      } else {
        const payload = await res.json().catch(() => null);
        showToast(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : '删除失败', 'error');
      }
    } catch (e) {
      console.error(e);
      showToast('删除时发生错误', 'error');
    } finally {
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  const handleRun = async () => {
    const currentConfig: ApiForwardConfig = {
      id: activeId || 'temp_id',
      name,
      apiGroup,
      description,
      method,
      path,
      customParams,
      targetType,
      targetId,
      targetVersion,
      paramBindings,
      orchestration,
      createdAt: '',
      updatedAt: ''
    };

    setIsLoading(true);
    setRunResult(null);
    setRunStatus(null);

    const target = targetType === 'mock'
      ? mocks.find(m => m.id === targetId)
      : targetType === 'api-client'
        ? apiClients.find(c => c.id === targetId)
        : dbApis.find(item => item.id === targetId);

    if (!target) {
      showToast('未找到目标接口', 'error');
      setIsLoading(false);
      return;
    }

    try {
      const startTime = Date.now();
      const res = await fetch('/api/forwards/execute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          forwardConfig: currentConfig,
          runParams: runParams
        })
      });

      setRunTime(Date.now() - startTime);
      setRunStatus(res.status);

      const text = await res.text();
      try {
        const parsed = JSON.parse(text);
        // 试运行展示与真实调用对齐：信封里的 data 才是调用方实际收到的内容，状态码也取目标真实状态
        const envelope = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'data' in parsed && 'meta' in parsed ? parsed : null;
        setRunResult(envelope ? envelope.data : parsed);
        if (envelope && typeof envelope.status === 'number') setRunStatus(envelope.status);
      } catch {
        setRunResult(text);
      }
    } catch (error) {
      setRunResult({ error: error instanceof Error ? error.message : '执行失败' });
      setRunStatus(0);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredForwards = useMemo(() => forwards.filter(f =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    runtimePath('forward', f.path).toLowerCase().includes(searchQuery.toLowerCase())
  ), [forwards, searchQuery]);

  const groupedForwards = useMemo(() => filteredForwards.reduce((acc, current) => {
    const group = current.apiGroup || '未分组';
    if (!acc[group]) acc[group] = [];
    acc[group].push(current);
    return acc;
  }, {} as Record<string, ApiForwardSummary[]>), [filteredForwards]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (searchQuery) {
      const allExpanded: Record<string, boolean> = {};
      Object.keys(groupedForwards).forEach((group) => { allExpanded[group] = true; });
      setExpandedGroups(allExpanded);
    }
  }, [searchQuery, groupedForwards]);

  const pageHelp = usePageHelp();
  const diagnostics = useMemo(() => validateWorkflowConfig(orchestration, [])
    .map(issue => issue.nodeId ? `[${issue.nodeId}] ${issue.message}` : issue.message), [orchestration]);
  const failedRun = runStatus !== null && (runStatus === 0 || runStatus >= 400);
  const runFailure = failedRun && runResult && typeof runResult === 'object' && 'error' in runResult
    ? String(runResult.error) : failedRun ? '试运行失败，状态码 ' + runStatus : '';
  usePageEditor((blankState && !activeId) || isLoading || saving || (activeId && activeForwardDetail?.id !== activeId) ? null : {
    snapshot: { page: 'API 编排', subject: name, fields: { name, path, ...orchestrationFields(orchestration) },
      error: [saveError, workflowPublishError, runFailure, ...diagnostics].filter(Boolean).join('\n').slice(0, 3000) },
    revision: JSON.stringify([activeId, currentSignature]),
    apply: changes => {
      const { name: nextName, path: nextPath, ...nodes } = changes;
      if (nextName !== undefined && !nextName.trim()) throw new Error('接口名称不能为空');
      if (nextPath !== undefined && !/^\/(?!\/)[^?#\s]*$/.test(nextPath)) throw new Error('转发路径格式无效');
      const nextGraph = applyOrchestrationEdits(orchestration,nodes);
      if (nextName !== undefined) setName(nextName);
      if (nextPath !== undefined) setPath(nextPath);
      if (Object.keys(nodes).length) setOrchestration(nextGraph);
      setSaveError(null);
    },
  });

  const toggleGroup = (group: string) => setExpandedGroups((prev) => ({ ...prev, [group]: prev[group] === false }));

  /** mock 无版本概念，仅 api-client / db-api 目标提供版本选择 */
  const targetVersionSelectable = targetType !== 'mock' && Boolean(targetId);

  const renderDesignMode = () => {
    return (
      <div className={styles.configPanel}>
        <div className={styles.panelScroll}>
          <div className={`card ${styles.sectionCard} ${styles.basicCard}`}>
            <div className={styles.basicHead}>
              <div className={styles.basicTitle}>
                <Icons.Info size={16} />
                <h3>基本信息</h3>
              </div>
              <p className={styles.basicLead}>名称、分组和描述会同步到顶部标题与左侧列表。</p>
            </div>
            <div className={styles.basicFields}>
              <div className={styles.basicField}>
                <label htmlFor="forward-name">接口名称</label>
                <input
                  id="forward-name"
                  type="text"
                  className="form-input"
                  placeholder="例如：用户信息聚合编排"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className={styles.basicField}>
                <label htmlFor="forward-group">所属分组</label>
                <input
                  id="forward-group"
                  type="text"
                  className="form-input"
                  placeholder="例如：用户模块"
                  value={apiGroup}
                  onChange={(e) => setApiGroup(e.target.value)}
                />
              </div>
              <div className={`${styles.basicField} ${styles.basicFieldWide}`}>
                <label htmlFor="forward-desc">功能描述</label>
                <input
                  id="forward-desc"
                  type="text"
                  className="form-input"
                  placeholder="可选，补充这个接口的用途"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          </div>

          <CustomParamEditor params={customParams} onChange={setCustomParams} />

          <div className={`card ${styles.sectionCard}`}>
            <div className={styles.sectionHead}>
              <Icons.Server size={18} />
              <h3 className="section-title">后端服务绑定</h3>
              <span className={styles.listEmptyHint}>入站请求实际转发到的目标端点</span>
            </div>
            <div className="form-row" style={{ display: 'grid', gridTemplateColumns: targetVersionSelectable ? '1fr 1fr 1fr' : '1fr 1fr', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">服务类型</label>
                <FormSelect
                  value={targetType}
                  onChange={(e) => {
                    setTargetType(e.target.value as ApiForwardTargetType);
                    setTargetId('');
                    setTargetVersion(null);
                    setParamBindings([]);
                  }}
                  className="form-select"
                >
                  <option value="api-client">API 接入 (第三方接口)</option>
                  <option value="mock">Mock 接口 (内部模拟)</option>
                  <option value="db-api">DB API (数据库接口)</option>
                </FormSelect>
              </div>
              <div className="form-group">
                <label className="form-label">目标接口</label>
                <FormSelect
                  value={targetId}
                  onChange={(e) => {
                    setTargetId(e.target.value);
                    // 切换目标后原固定版本可能不存在，重置为跟随最新
                    setTargetVersion(null);
                    setParamBindings([]);
                  }}
                  className="form-select"
                >
                  <option value="">-- 选择目标端点 --</option>
                  {/* 流式接口暂不支持接入编排，下拉直接过滤 */}
                  {targetType === 'mock' && mocks.filter(m => !m.isStream).map(m => (
                    <option key={m.id} value={m.id}>[{m.apiGroup}] {m.name}</option>
                  ))}
                  {targetType === 'api-client' && apiClients.map(c => (
                    <option key={c.id} value={c.id}>[{c.apiGroup}] {c.name}</option>
                  ))}
                  {targetType === 'db-api' && dbApis.map(item => (
                    <option key={item.id} value={item.id}>[{item.apiGroup}] {item.name}</option>
                  ))}
                </FormSelect>
                {targetType === 'mock' && mocks.some(m => m.isStream) && (
                  <span className={styles.listEmptyHint}>流式接口暂不支持接入编排</span>
                )}
              </div>
              {targetVersionSelectable && (
                <div className="form-group">
                  <label className="form-label">接口版本</label>
                  <ApiVersionSelect
                    module={targetType === 'db-api' ? 'db-apis' : 'api-client'}
                    apiId={targetId}
                    value={targetVersion}
                    onChange={setTargetVersion}
                  />
                </div>
              )}
            </div>

            {targetId && (
              <ParamBindingEditor
                targetParams={targetParams}
                customParams={customParams}
                bindings={paramBindings}
                onChange={setParamBindings}
              />
            )}
          </div>

          <OrchestrationEditor
            config={orchestration}
            onChange={setOrchestration}
            onSave={handleSave}
            forwardId={activeId || undefined}
            versionStatus={orchVersion}
            onPublish={activeId ? () => setWorkflowPublishOpen(true) : undefined}
            forwardConfig={{
              method,
              path,
              targetType,
              targetId,
              targetVersion,
              targetName:
                targetType === 'mock' ? mocks.find(m => m.id === targetId)?.name
                  : targetType === 'api-client' ? apiClients.find(c => c.id === targetId)?.name
                  : dbApis.find(item => item.id === targetId)?.name,
              paramBindings,
              customParams,
            }}
            customParams={customParams}
            runParams={runParams}
          />
        </div>
      </div>
    );
  };

  const renderRunMode = () => (
    <div className={styles.configPanel} style={{ borderBottom: 'none' }}>
        <div className={styles.panelContent} style={{ padding: 24 }}>
          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icons.Settings size={18} />
                <h3 className="section-title">运行调试参数</h3>
              </div>
            </div>
            {customParams.length === 0 ? (
              <div style={{ padding: '40px', textAlign: 'center', background: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-lg)', color: 'var(--color-text-muted)', fontSize: 13, border: '1px dashed var(--color-border)' }}>
                未定义输入参数，点击右上角「执行测试」按当前编排设置直接执行请求。
              </div>
            ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {customParams.map(p => (
                <div key={p.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label style={{ fontSize: 13, fontWeight: 700 }}>{p.key}</label>
                      {p.description && <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>- {p.description}</span>}
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--color-bg-hover)', padding: '2px 8px', borderRadius: 4, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>{p.type}</span>
                  </div>
                  <input
                    type={p.type === 'number' || p.type === 'integer' ? 'number' : 'text'}
                    value={runParams[p.key] || ''}
                    onChange={(e) => setRunParams({ ...runParams, [p.key]: e.target.value })}
                    placeholder={p.defaultValue ? `默认值: ${p.defaultValue}` : `请输入 ${p.key} 的值`}
                    className="form-input"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarTitle}>
            <span>转发接口列表</span>
            <button className="btn btn-icon btn-ghost" onClick={handleCreateNew} title="新建转发配置">
              <Icons.Plus size={18} />
            </button>
          </div>
          <div className="search-bar" style={{ maxWidth: '100%' }}>
            <Icons.Search className="search-bar-icon" size={14} />
            <input
              type="text"
              className="search-bar-input"
              style={{ height: '36px' }}
              placeholder="搜索转发配置..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.apiList}>
          {Object.keys(groupedForwards).length === 0 ? (
            <div className={styles.listEmpty}>
              <Icons.Refresh size={40} strokeWidth={1} style={{ opacity: 0.3 }} />
              <div className={styles.listEmptyText}>暂无匹配的转发配置</div>
              <div className={styles.listEmptyHint}>点击右上角 + 新建一个转发，先绑定目标接口，再按需添加数据编排。</div>
            </div>
          ) : (
            Object.entries(groupedForwards).map(([group, list]) => (
              <div key={group} className={styles.apiGroupContainer}>
                <div
                  className={styles.listGroupHeader}
                  onClick={() => toggleGroup(group)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, cursor: 'pointer', userSelect: 'none' }}
                  title={expandedGroups[group] !== false ? '点击收拢该分组' : '点击展开该分组'}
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
                  <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--color-bg-hover)', padding: '2px 7px', borderRadius: 999, color: 'var(--color-text-muted)' }}>{list.length}</span>
                </div>
                {expandedGroups[group] !== false && (
                  <div className="stagger-in">
                    {list.map(f => (
                      <div
                        key={f.id}
                        className={`${styles.listItem} ${activeId === f.id ? styles.active : ''}`}
                        onClick={() => {
                          unsavedGuard.confirmAction(async () => {
                            try {
                              // push 留历史记录，返回可回到上一个条目；本次导航由这里直接加载
                              handledEditIdRef.current = f.id;
                              router.push(`/api-forward?edit=${f.id}`);
                              const requestId = ++detailRequestSeqRef.current;
                              const detail = await fetchForwardDetail(f.id);
                              if (requestId !== detailRequestSeqRef.current) {
                                // 已被更新的切换请求取代，丢弃过期响应
                                return;
                              }
                              setActiveId(f.id);
                              setActiveForwardDetail(detail);
                            } catch (e) {
                              console.error('Failed to fetch forward detail', e);
                              showToast('加载转发配置失败', 'error');
                            }
                          });
                        }}
                      >
                        <div className={styles.listItemTop}>
                          <span className={`${styles.listMethodBadge} ${styles[f.method.toLowerCase()] || ''}`}>{f.method}</span>
                          <span className={styles.listItemName}>{f.name}</span>
                        </div>
                        <div className={styles.listItemPath} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            <span style={{ color: 'var(--color-primary-accent)' }}>{FORWARD_RUNTIME_PREFIX}</span>
                            {stripRuntimePrefix(f.path, 'forward')}
                          </span>
                          <CopyCurlButton
                            loadSpec={async () => {
                              const res = await fetch(`/api/forwards/${f.id}`);
                              if (!res.ok) throw new Error('Failed to load detail');
                              const detail = await res.json();
                              return {
                                method: detail.method,
                                url: `${window.location.origin}${runtimePath('forward', detail.path)}`,
                                params: (detail.customParams || []).map((p: { key: string; defaultValue?: string }) => ({ key: p.key, value: p.defaultValue ?? '' })),
                                access: { kind: 'forward', apiId: f.id },
                              };
                            }}
                            onToast={(message) => showToast(message)}
                            revokeApiId={f.id}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </aside>

      <main className={styles.mainPanel}>
        {!activeId && blankState ? (
          <div className={styles.emptyCenter}>
            <div style={{
              width: 80,
              height: 80,
              background: 'var(--color-bg-subtle)',
              borderRadius: 'var(--radius-xl)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 24,
              color: 'var(--color-text-muted)'
            }}>
              <Icons.Refresh size={40} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>API 转发与编排</h3>
            <p style={{ color: 'var(--color-text-muted)', fontSize: 14, marginBottom: 8 }}>将入站请求映射到现有端点，并加入自定义处理逻辑。</p>
            <p className={styles.listEmptyHint} style={{ marginBottom: 24, maxWidth: 380 }}>
              三步完成：定义入参 → 绑定 Mock / API 接入 / DB API 目标 → 需要时打开高级编排，用节点连线加工响应数据。
            </p>
            <button className="btn btn-primary" onClick={handleCreateNew}>
              <Icons.Plus size={18} />
              新建转发配置
            </button>
          </div>
        ) : (
          <div className={styles.editorShell}>
            {/* 页头：单行 = 名称/分组/描述/未保存（左）/ tabs（绝对居中）/ 操作（右）；分组与描述在名称下方 */}
            <div className={`${styles.editorHeader} editor-nav`}>
              <div className="editor-nav-row">
                <div className="editor-nav-title">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: '100%' }}>
                    <strong
                      style={{ fontSize: 18, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={name}
                    >
                      {name || '未命名转发'}
                    </strong>
                    {draftStatus !== 'none' && (
                      <span
                        title={draftStatus === 'draft' ? '当前已保存编排设置与最新发布版本不一致（或从未发布版本）' : '当前已保存编排设置与最新发布版本一致'}
                        style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, ...(draftStatus === 'draft'
                          ? { color: 'var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 10%, white)', border: '1px solid color-mix(in srgb, var(--color-primary) 30%, transparent)' }
                          : { color: 'var(--color-success)', background: 'color-mix(in srgb, var(--color-success) 10%, white)', border: '1px solid color-mix(in srgb, var(--color-success) 30%, transparent)' }) }}
                      >
                        {draftStatus === 'draft' ? '草稿' : '已发布'}
                      </span>
                    )}
                    {isDirty && (
                      <span className={styles.dirtyIndicator} title="有未保存的修改" style={{ flexShrink: 0 }}>
                        <span className={styles.dirtyDot} />
                        未保存
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                    <span className="editor-nav-group" title={apiGroup}>
                      <Icons.Layers size={11} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{apiGroup || '未分组'}</span>
                    </span>
                  </div>
                </div>
                <div className={`tabs editor-nav-tabs ${styles.tabsHead}`}>
                  <button
                    className={`tab ${viewMode === 'design' ? 'active' : ''}`}
                    onClick={() => setViewMode('design')}
                  >
                    配置设计
                  </button>
                  <button
                    className={`tab ${viewMode === 'run' ? 'active' : ''}`}
                    onClick={() => setViewMode('run')}
                  >
                    运行调试
                  </button>
                  <button
                    className={`tab ${viewMode === 'versions' ? 'active' : ''}`}
                    onClick={() => setViewMode('versions')}
                  >
                    版本
                  </button>
                  <button
                    className={`tab ${viewMode === 'dep' ? 'active' : ''}`}
                    onClick={() => setViewMode('dep')}
                  >
                    依赖关系
                  </button>
                </div>
                <div className={`${styles.editorHeaderActions} editor-nav-actions`}>
                <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                  {saving ? '保存中…' : '保存'}
                </button>
                {activeId && (
                  <button className="btn btn-secondary" onClick={() => setWorkflowPublishOpen(true)} title="把当前已保存的编排设置发布为新版本并生效">
                    <Icons.Layers size={15} />
                    发布
                  </button>
                )}
                {activeId && (
                  <button
                    className="btn btn-ghost btn-icon"
                    onClick={() => setConfirmDeleteOpen(true)}
                    title="删除该转发配置"
                    aria-label="删除该转发配置"
                  >
                    <Icons.Trash size={18} style={{ color: 'var(--color-danger)' }} />
                  </button>
                )}
                </div>
              </div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className={styles.requestBar}>
                <div className={styles.requestBarInner}>
                  <div className={styles.requestBarInput}>
                    <FormSelect
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="form-select"
                      style={{ width: 110, border: 'none', borderRight: '1px solid var(--color-border)', borderRadius: 0, fontWeight: 800, fontSize: 13, height: 42, fontFamily: 'var(--font-mono)' }}
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="DELETE">DELETE</option>
                      <option value="PATCH">PATCH</option>
                    </FormSelect>
                    <span className={styles.routePrefix}>{FORWARD_RUNTIME_PREFIX}</span>
                    <input
                      type="text"
                      value={path}
                      onChange={(e) => setPath(e.target.value)}
                      className={`form-input ${styles.requestPathInput}`}
                      placeholder="/your-endpoint"
                      aria-label="转发路径"
                    />
                  </div>
                  {viewMode === 'run' && (
                    <button
                      className="btn btn-primary"
                      onClick={handleRun}
                      disabled={isLoading}
                      style={{ width: 120, height: 42 }}
                    >
                      {isLoading ? <span className={styles.spinner} /> : <Icons.Zap size={18} />}
                      {isLoading ? '执行中…' : '执行测试'}
                    </button>
                  )}
                </div>
              </div>

              <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                <div style={{ flex: 1, overflowY: 'auto', borderRight: '1px solid var(--color-border)', minWidth: 0 }}>
                  {viewMode === 'design' ? renderDesignMode() : viewMode === 'run' ? renderRunMode() : viewMode === 'versions' ? (
                    <VersionHistoryPanel
                      key={versionsRefreshKey}
                      module="forwards"
                      apiId={activeId || ''}
                      activateEnabled
                      currentConfig={activeForward ? {
                        targetType: activeForward.targetType,
                        targetId: activeForward.targetId,
                        targetVersion: activeForward.targetVersion ?? null,
                        paramBindings: activeForward.paramBindings ?? [],
                        orchestration: activeForward.orchestration ?? { nodes: [] },
                        redisConfig: activeForward.redisConfig ?? { enabled: false },
                      } : null}
                      onChanged={() => {
                        if (!activeId) return;
                        keepViewModeRef.current = true;
                        void fetchForwardDetail(activeId).then((detail) => setActiveForwardDetail(detail)).catch(() => showToast('刷新转发详情失败', 'error'));
                      }}
                    />
                  ) : (
                    <div style={{ padding: '24px 28px' }}>
                      <DependencyPanel apiType="forward" apiId={activeId || ''} />
                    </div>
                  )}
                </div>

                {runResult !== null && viewMode === 'run' && (
                  <div className={styles.responsePanel}>
                    <div className={styles.responseHeader}>
                      <div className={styles.responseStats}>
                        <div className={styles.responseStat}>
                          <span className={styles.responseStatLabel}>响应状态</span>
                          <span className={`${styles.responseStatValue} ${runStatus && runStatus >= 200 && runStatus < 300 ? styles.responseStatOk : styles.responseStatErr}`}>
                            {runStatus && runStatus >= 200 && runStatus < 300 ? <Icons.Check size={14} /> : <Icons.Info size={14} />}
                            {runStatus || '错误'}
                          </span>
                        </div>
                        <div className={styles.responseStatDivider} />
                        <div className={styles.responseStat}>
                          <span className={styles.responseStatLabel}>执行耗时</span>
                          <span className={styles.responseStatValue}>{runTime} ms</span>
                        </div>
                        <div className={styles.responseStatDivider} />
                        <div className={styles.responseStat}>
                          <span className={styles.responseStatLabel}>响应大小</span>
                          <span className={styles.responseStatValue}>{(typeof runResult === 'string' ? runResult.length : JSON.stringify(runResult ?? '').length) / 1024 < 1 ? `${typeof runResult === 'string' ? runResult.length : JSON.stringify(runResult ?? '').length} B` : `${((typeof runResult === 'string' ? runResult.length : JSON.stringify(runResult ?? '').length) / 1024).toFixed(1)} KB`}</span>
                        </div>
                      </div>

                      <button className="btn btn-secondary btn-sm" onClick={() => setRunResult(null)}>
                        清除结果
                      </button>
                    </div>

                    <div className={styles.responseBody}>
                      {(typeof runResult === 'string' ? runResult : JSON.stringify(runResult ?? '')).includes('安全策略') && (
                        <p className={styles.ssrfHint}>
                          出站调试只放行平台自身的 /mock 地址与公网地址；指向本机其他端口或内网服务的地址会被安全策略拦截。请改用该接口的 /mock 地址，或换一个公网可达的版本。
                        </p>
                      )}
                      <div className={`card ${styles.responseBodyCard}`}>
                        <div className={styles.responseBodyTitle}>运行输出结果</div>
                        <JsonEditor
                          value={typeof runResult === 'string' ? runResult : JSON.stringify(runResult, null, 2)}
                          onChange={() => { }}
                          height={400}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {confirmDeleteOpen && activeId && (
        <div
          className={styles.confirmOverlay}
          onClick={(e) => { if (!deleting && e.target === e.currentTarget) setConfirmDeleteOpen(false); }}
        >
          <div ref={deleteDialogRef} className={styles.confirmCard} role="dialog" aria-modal="true" aria-labelledby={deleteTitleId} aria-describedby={deleteDescriptionId} aria-busy={deleting} tabIndex={-1}>
            <div id={deleteTitleId} className={styles.confirmTitle}>
              <span className={styles.confirmTitleIcon}><Icons.Trash size={16} /></span>
              删除转发配置
            </div>
            <div id={deleteDescriptionId} className={styles.confirmMessage}>
              确定删除「<strong>{name}</strong>」？该转发的编排配置与 Redis 缓存将一并清除，操作不可撤销。
            </div>
            <div className={styles.confirmActions}>
              <button className="btn btn-secondary" data-dialog-autofocus onClick={() => setConfirmDeleteOpen(false)} disabled={deleting}>
                取消
              </button>
              <button className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast toast-${toast.type}`} role="status" aria-live="polite">
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}

      <PublishVersionDialog
        open={workflowPublishOpen}
        nextVersion={orchVersion.latest + 1}
        latestVersion={orchVersion.latest}
        dirty={isDirty}
        canSaveFirst
        orchestration
        busy={publishingVersion}
        error={workflowPublishError}
        onCancel={() => setWorkflowPublishOpen(false)}
        onConfirm={(comment, options) => void publishWorkflowVersion(comment, options.saveFirst)}
      />

      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      <ErrorDialog onHelp={pageHelp?.open} message={saveError} onClose={() => setSaveError(null)} />
    </div>
  );
}
