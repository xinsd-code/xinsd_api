'use client';

import FormSelect from '@/components/FormSelect';
import ApiVersionSelect from '@/components/ApiVersionSelect';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import { useConfirm } from '@/components/ConfirmDialog';
import { Icons } from '@/components/Icons';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { runtimePath } from '@/lib/runtime-path';
import NativeJobPanel from './NativeJobPanel';
import TaskRunPanel from './TaskRunPanel';
import TaskSyncPanel, { TaskSyncPanelHandle } from './TaskSyncPanel';
import VersionHistoryDialog from './VersionHistoryDialog';
import {
  alignResponsePaths,
  apiTypeLabel,
  createEmptyScheduledTaskDraft,
  CRON_PRESETS,
  dataShapeOptions,
  DataShapeOption,
  DebugField,
  extractInvokeParams,
  INVOKE_CONFIG_ENDPOINT,
  INVOKE_PARAM_LOCATION_LABEL,
  InvokeParamDef,
  MappingDraft,
  insertRedisKeyToken,
  previewDebugMappings,
  previewRedisKeys,
  readRunParams,
  responseFieldsForShape,
  SCHEDULED_TASK_API_TYPES,
  ScheduledTaskDraft,
  scheduledTaskToDraft,
  suggestRecordPath,
  toScheduledTaskInput,
  validateDebugDraft,
  validateScheduledTaskDraft,
} from '@/lib/scheduled-tasks';
import {
  ApiClientSummary,
  ApiForwardSummary,
  DatabaseCollectionInfo,
  DatabaseInstanceSummary,
  DbApiSummary,
  MockAPISummary,
  ScheduledTask,
  ScheduledTaskApiType,
  ScheduledTaskSummary,
  XxlJobGroup,
  XxlNativeJob,
} from '@/lib/types';
import {
  createEmptyNativeJobDraft,
  NativeJobDraft,
  nativeJobToDraft,
  toNativeJobInput,
  validateNativeJobDraft,
} from '@/lib/xxl-jobs';
import styles from './page.module.css';

type PageMode = 'api' | 'native';
type PanelMode = 'overview' | 'create' | 'edit';
type PageTab = 'setup' | 'mapping' | 'runs' | 'sync';
type StatusFilter = 'all' | 'enabled' | 'disabled';
type NativeStatusFilter = 'all' | 'running' | 'stopped';

interface ApiOption {
  id: string;
  name: string;
  detail: string;
}

interface DebugResult {
  response: unknown;
  fields: DebugField[];
  message: string;
  listPaths: Array<{ path: string; count: number }>;
}

function previewText(value: unknown, limit = 80): string {
  if (value == null) return 'null';
  const text = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function shapeSelected(value: string, path: string, options: DataShapeOption[]): boolean {
  return value === path || (value === '' && path === '$' && !options.some((option) => option.path === ''));
}

function shapeHint(value: string, options: DataShapeOption[]): string {
  if (value && value !== '$') return `按 ${value} 的每一条取值，字段路径相对这一条。`;
  if (value === '' && options.some((option) => option.path === '')) return '按每一条取值，字段路径相对这一条。';
  return '把整段返回写成一行。';
}

function DataShapePicker({
  value,
  options,
  onChange,
}: {
  value: string;
  options: DataShapeOption[];
  onChange: (path: string) => void;
}) {
  return (
    <div className={`${styles.field} ${styles.formSpan2}`}>
      数据形态
      <div className={styles.fieldPicker}>
        {options.map((item) => (
          <button
            key={item.path || 'rows'}
            type="button"
            className={shapeSelected(value, item.path, options) ? styles.active : ''}
            onClick={() => onChange(item.path)}
          >
            <strong>{item.title}</strong>
            <em>{item.hint}</em>
          </button>
        ))}
      </div>
      <p className={styles.inlineHint}>{shapeHint(value, options)}</p>
    </div>
  );
}

const PARAM_LOCATION_HINT: Record<InvokeParamDef['location'], string> = {
  path: '替换接口地址里的 {{占位符}}',
  query: '作为调用时的查询参数',
  body: '替换请求体里的 {{占位符}}',
  header: '替换请求头里的 {{占位符}}',
  template: '替换响应模板里的 {{占位符}}',
};

type SinkTarget = 'database' | 'redis';

function SinkMappingEditor({
  mappings,
  columnNames,
  responseFields,
  paramFields,
  emptyHint,
  isActive,
  onUpdate,
  onRemove,
  onAdd,
  onPickField,
}: {
  mappings: MappingDraft[];
  columnNames: string[];
  responseFields: DebugField[];
  paramFields: DebugField[];
  emptyHint: string;
  isActive: (field: DebugField) => boolean;
  onUpdate: (index: number, patch: Partial<MappingDraft>) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onPickField: (field: DebugField) => void;
}) {
  return (
    <>
      <div className={styles.sourceGroup}>
        <div className={styles.sourceGroupHead}>
          <span>返回字段</span>
          <em>{responseFields.length} 个可点选</em>
        </div>
        {responseFields.length === 0 && <em className={styles.sourceEmpty}>{emptyHint}</em>}
        <div className={styles.sourceChips}>
          {responseFields.map((field) => (
            <button
              key={`response-${field.path}`}
              type="button"
              className={isActive(field) ? styles.active : ''}
              onClick={() => onPickField(field)}
            >
              <strong>{field.path || '整段返回'}</strong>
              <em>{field.sample || '无样例'}</em>
            </button>
          ))}
        </div>
      </div>
      {paramFields.length > 0 && (
        <div className={styles.sourceGroup}>
          <div className={styles.sourceGroupHead}>
            <span>入参字段</span>
            <em>{paramFields.length} 个</em>
          </div>
          <div className={styles.sourceChips}>
            {paramFields.map((field) => (
              <button
                key={`params-${field.path}`}
                type="button"
                className={isActive(field) ? styles.active : ''}
                onClick={() => onPickField(field)}
              >
                <strong>{field.path || '整段入参'}</strong>
                <em>{field.sample || '无样例'}</em>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className={styles.mappingList}>
        <div className={styles.mappingHead}>
          <span>目标字段</span>
          <span>来源</span>
          <span>路径</span>
          <span />
        </div>
        {mappings.length === 0 && (
          <div className={styles.mappingEmpty}>点选上方字段，或添加一行手动填写。路径留空表示整段入参或返回。</div>
        )}
        {mappings.map((mapping, index) => (
          <div className={styles.mappingRow} key={`${index}-${mapping.sourceType}`}>
            {columnNames.length > 0 ? (
              <FormSelect className="form-select" value={mapping.column} onChange={(event) => onUpdate(index, { column: event.target.value })}>
                <option value="">目标字段</option>
                {columnNames.map((column) => (
                  <option key={column} value={column}>{column}</option>
                ))}
              </FormSelect>
            ) : (
              <input className="form-input" placeholder="目标字段" value={mapping.column} onChange={(event) => onUpdate(index, { column: event.target.value })} />
            )}
            <FormSelect className="form-select" value={mapping.sourceType} onChange={(event) => onUpdate(index, { sourceType: event.target.value as MappingDraft['sourceType'] })}>
              <option value="response">返回</option>
              <option value="params">入参</option>
            </FormSelect>
            <input className="form-input" placeholder="路径，如 id 或 data.name" value={mapping.path} onChange={(event) => onUpdate(index, { path: event.target.value })} />
            <button
              className="btn btn-danger-ghost btn-sm"
              type="button"
              title="删除这行映射"
              onClick={() => onRemove(index)}
            >
              删除
            </button>
          </div>
        ))}
      </div>
      <div className={styles.titleActions}>
        <button className="btn btn-secondary btn-sm" type="button" onClick={onAdd}>
          <Icons.Plus size={13} />
          添加映射
        </button>
      </div>
    </>
  );
}

function InvokeParamsEditor({
  params,
  valuesText,
  onChange,
}: {
  params: InvokeParamDef[];
  valuesText: string;
  onChange: (key: string, value: string) => void;
}) {
  const values = readRunParams(valuesText);
  const order = ['path', 'query', 'body', 'header', 'template'] as const;
  const groups = order
    .map((location) => ({ location, items: params.filter((param) => param.location === location) }))
    .filter((group) => group.items.length > 0);
  return (
    <div className={styles.invokeParams}>
      {groups.map((group) => (
        <div key={group.location} className={styles.paramGroup}>
          <div className={styles.paramGroupHead}>
            <span>{INVOKE_PARAM_LOCATION_LABEL[group.location]}</span>
            <em>{PARAM_LOCATION_HINT[group.location]}</em>
          </div>
          {group.items.map((param) => {
            const current = values[param.key];
            const text = typeof current === 'string' || typeof current === 'number' || typeof current === 'boolean'
              ? String(current)
              : '';
            return (
              <label key={`${group.location}-${param.key}`} className={styles.paramRow}>
                <span className={styles.paramKey} title={param.description}>{param.key}</span>
                {param.type && <span className={styles.paramType}>{param.type}</span>}
                <input
                  className="form-input"
                  value={text}
                  placeholder={param.defaultValue ? `默认 ${param.defaultValue}` : ''}
                  onChange={(event) => onChange(param.key, event.target.value)}
                />
              </label>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function debugPreviewValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.length > 20 ? { rows: value.slice(0, 20), total: value.length } : value;
  }
  if (value && typeof value === 'object' && Array.isArray((value as { rows?: unknown }).rows)) {
    const record = value as { rows: unknown[] };
    if (record.rows.length <= 20) return value;
    return { ...record, rows: record.rows.slice(0, 20), total: record.rows.length };
  }
  return value;
}

function debugJson(value: unknown): string {
  const preview = debugPreviewValue(value);
  let text: string;
  if (typeof preview === 'string') {
    text = preview;
  } else {
    try {
      text = JSON.stringify(preview, null, 2) ?? 'null';
    } catch {
      text = String(preview);
    }
  }
  return text.length > 12000 ? `${text.slice(0, 12000)}\n… 结果过长，已截断显示` : text;
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? String((data as { error?: string }).error || '') : '';
    throw new Error(message || fallback);
  }
  return data as T;
}

export default function ScheduledTasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<ScheduledTaskSummary[]>([]);
  const [instances, setInstances] = useState<DatabaseInstanceSummary[]>([]);
  const [apiOptions, setApiOptions] = useState<Record<ScheduledTaskApiType, ApiOption[]>>({
    'db-api': [],
    forward: [],
    'api-client': [],
    mock: [],
  });
  const [collections, setCollections] = useState<DatabaseCollectionInfo[]>([]);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<PanelMode>('overview');
  const [draft, setDraft] = useState<ScheduledTaskDraft>(createEmptyScheduledTaskDraft);
  const [baseline, setBaseline] = useState(() => JSON.stringify(createEmptyScheduledTaskDraft()));
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [debugging, setDebugging] = useState(false);
  const [sinking, setSinking] = useState<'database' | 'redis' | null>(null);
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null);
  const [debugError, setDebugError] = useState<string | null>(null);
  const [pageTab, setPageTab] = useState<PageTab>('setup');
  const [syncDirty, setSyncDirty] = useState(false);
  const syncRef = useRef<TaskSyncPanelHandle>(null);
  const [apiCardOpen, setApiCardOpen] = useState(true);
  const [readOnly, setReadOnly] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [currentVersion, setCurrentVersion] = useState(0);
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionComment, setVersionComment] = useState('');
  const apiStepRef = useRef<HTMLElement | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  const [drawer, setDrawer] = useState<SinkTarget | null>(null);
  const [invokeApi, setInvokeApi] = useState<{ method: string; params: InvokeParamDef[] } | null>(null);
  const [invokeLoading, setInvokeLoading] = useState(false);
  const prefilledInvokeRef = useRef('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [pageMode, setPageMode] = useState<PageMode>('api');
  const [handlers, setHandlers] = useState<string[]>([]);
  const [selectedHandler, setSelectedHandler] = useState('scheduledApiTask');
  const [consoleUrl, setConsoleUrl] = useState('');
  const [nativeJobs, setNativeJobs] = useState<XxlNativeJob[]>([]);
  const [jobGroups, setJobGroups] = useState<XxlJobGroup[]>([]);
  const [nativeMode, setNativeMode] = useState<PanelMode>('overview');
  const [nativeId, setNativeId] = useState<number | null>(null);
  const [nativeDraft, setNativeDraft] = useState<NativeJobDraft>(createEmptyNativeJobDraft());
  const [nativeBaseline, setNativeBaseline] = useState(() => JSON.stringify(createEmptyNativeJobDraft()));
  const [nativeStatus, setNativeStatus] = useState<NativeStatusFilter>('all');

  const apiDirty = JSON.stringify(draft) !== baseline;
  const nativeDirty = JSON.stringify(nativeDraft) !== nativeBaseline;
  const isDirty = pageMode === 'api' ? apiDirty : nativeDirty;
  const databaseInstances = instances.filter((item) => item.type === 'mysql' || item.type === 'pgsql' || item.type === 'mongo');
  const redisInstances = instances.filter((item) => item.type === 'redis');
  const selectedCollection = collections.find((item) => item.name === draft.table);
  const columns = selectedCollection?.columns || [];
  const columnNames = columns.map((column) => column.name);
  const beanTasks = tasks.filter((task) => (task.jobHandler || 'scheduledApiTask') === selectedHandler);
  const visibleTasks = beanTasks.filter((task) => {
    if (statusFilter === 'enabled' && !task.enabled) return false;
    if (statusFilter === 'disabled' && task.enabled) return false;
    const query = keyword.trim();
    if (!query) return true;
    return task.name.includes(query) || task.cron.includes(query) || apiTypeLabel(task.apiType).includes(query);
  });
  const visibleNativeJobs = nativeJobs.filter((job) => {
    if (nativeStatus === 'running' && job.triggerStatus !== 1) return false;
    if (nativeStatus === 'stopped' && job.triggerStatus === 1) return false;
    const query = keyword.trim().toLowerCase();
    if (!query) return true;
    return job.jobDesc.toLowerCase().includes(query)
      || job.scheduleConf.toLowerCase().includes(query)
      || job.executorHandler.toLowerCase().includes(query);
  });
  const enabledCount = beanTasks.filter((task) => task.enabled).length;
  const failedCount = beanTasks.filter((task) => task.lastRunStatus === 'failed').length;
  const runningNativeCount = nativeJobs.filter((job) => job.triggerStatus === 1).length;

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  const applyDraft = useCallback((mode: PanelMode, nextDraft: ScheduledTaskDraft, id: string | null) => {
    setPanelMode(mode);
    setActiveId(id);
    setDraft(nextDraft);
    setBaseline(JSON.stringify(nextDraft));
    setDebugResult(null);
    setDebugError(null);
    setApiCardOpen(true);
    setPageTab('setup');
    setReadOnly(false);
    setCurrentVersion(0);
  }, []);

  const fetchTasks = useCallback(async () => {
    const res = await fetch('/api/scheduled-tasks');
    return readJson<ScheduledTaskSummary[]>(res, '获取定时任务失败');
  }, []);
  const refreshTaskSummaries = useCallback(async () => { setTasks(await fetchTasks()); }, [fetchTasks]);

  useEffect(() => {
    void (async () => {
      try {
        setLoading(true);
        const [taskData, instanceData, dbApis, forwards, clients, mocks] = await Promise.all([
          fetchTasks(),
          fetch('/api/database-instances').then((res) => readJson<DatabaseInstanceSummary[]>(res, '获取数据源失败')),
          fetch('/api/db-apis').then((res) => readJson<DbApiSummary[]>(res, '获取 DB API 失败')),
          fetch('/api/forwards').then((res) => readJson<ApiForwardSummary[]>(res, '获取 API 转发失败')),
          fetch('/api/api-client').then((res) => readJson<ApiClientSummary[]>(res, '获取 API 接入失败')),
          fetch('/api/mocks').then((res) => readJson<MockAPISummary[]>(res, '获取 Mock 接口失败')),
        ]);
        setTasks(taskData);
        setInstances(instanceData);
        try {
          const consoleData = await readJson<{ url?: string }>(await fetch('/api/scheduled-tasks/xxl-console'), '获取 XXL-Job 地址失败');
          setConsoleUrl(typeof consoleData.url === 'string' ? consoleData.url : '');
        } catch {
          setConsoleUrl('');
        }
        try {
          const handlerData = await readJson<string[]>(await fetch('/api/scheduled-tasks/handlers'), '获取 JobHandler 失败');
          const names = handlerData.length > 0 ? handlerData : ['scheduledApiTask'];
          setHandlers(names);
          setSelectedHandler((current) => (names.includes(current) ? current : names[0]));
        } catch (error) {
          setHandlers(['scheduledApiTask']);
          showToast(error instanceof Error ? error.message : '获取 JobHandler 失败', 'error');
        }
        try {
          const [jobs, groups] = await Promise.all([
            fetch('/api/scheduled-tasks/xxl-jobs').then((res) => readJson<XxlNativeJob[]>(res, '获取调度任务失败')),
            fetch('/api/scheduled-tasks/xxl-jobs/groups').then((res) => readJson<XxlJobGroup[]>(res, '获取执行器失败')),
          ]);
          setNativeJobs(jobs);
          setJobGroups(groups);
        } catch (error) {
          showToast(error instanceof Error ? error.message : '获取调度任务失败', 'error');
        }
        setApiOptions({
          'db-api': dbApis.map((item) => ({ id: item.id, name: item.name, detail: `${item.method} ${runtimePath('db', item.path)}` })),
          forward: forwards.map((item) => ({ id: item.id, name: item.name, detail: `${item.method} ${runtimePath('forward', item.path)}` })),
          'api-client': clients.map((item) => ({ id: item.id, name: item.name, detail: `${item.method} ${item.url}` })),
          mock: mocks.map((item) => ({ id: item.id, name: item.name, detail: `${item.method} ${item.path}` })),
        });
      } catch (error) {
        showToast(error instanceof Error ? error.message : '加载定时任务失败', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [fetchTasks, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!draft.databaseEnabled || !draft.databaseInstanceId) {
      setCollections([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      setSchemaLoading(true);
      try {
        const res = await fetch(`/api/database-instances/${draft.databaseInstanceId}/schema`);
        const data = await readJson<{ collections?: DatabaseCollectionInfo[] }>(res, '读取表结构失败');
        if (!cancelled) setCollections(data.collections || []);
      } catch (error) {
        if (!cancelled) {
          setCollections([]);
          showToast(error instanceof Error ? error.message : '读取表结构失败', 'error');
        }
      } finally {
        if (!cancelled) setSchemaLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draft.databaseEnabled, draft.databaseInstanceId, showToast]);

  // 选中接口后读取完整配置，按实际声明生成调试入参表单；首次选中时回填声明的默认值
  useEffect(() => {
    const type = draft.apiType;
    const apiId = draft.apiId;
    if (!apiId) {
      setInvokeApi(null);
      return;
    }
    let cancelled = false;
    setInvokeLoading(true);
    void (async () => {
      try {
        const res = await fetch(`${INVOKE_CONFIG_ENDPOINT[type]}/${apiId}`);
        const config = await readJson<Record<string, unknown>>(res, '读取接口配置失败');
        if (cancelled) return;
        const params = extractInvokeParams(type, config);
        setInvokeApi({ method: typeof config.method === 'string' ? config.method.toUpperCase() : '', params });
        const prefillKey = `${type}:${apiId}`;
        if (prefilledInvokeRef.current !== prefillKey) {
          prefilledInvokeRef.current = prefillKey;
          if (!readOnly) {
            setDraft((prev) => {
              if (prev.apiType !== type || prev.apiId !== apiId) return prev;
              const current = readRunParams(prev.runParamsText);
              let changed = false;
              for (const param of params) {
                if (param.defaultValue && !(param.key in current)) {
                  current[param.key] = param.defaultValue;
                  changed = true;
                }
              }
              return changed ? { ...prev, runParamsText: JSON.stringify(current, null, 2) } : prev;
            });
          }
        }
      } catch (error) {
        if (!cancelled) {
          setInvokeApi(null);
          showToast(error instanceof Error ? error.message : '读取接口配置失败', 'error');
        }
      } finally {
        if (!cancelled) setInvokeLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draft.apiType, draft.apiId, readOnly, showToast]);

  const setRunParam = (key: string, value: string) => {
    setDraft((prev) => {
      const current = readRunParams(prev.runParamsText);
      current[key] = value;
      return { ...prev, runParamsText: JSON.stringify(current, null, 2) };
    });
  };

  const updateDraft = <K extends keyof ScheduledTaskDraft>(key: K, value: ScheduledTaskDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateMapping = (target: SinkTarget, index: number, patch: Partial<MappingDraft>) => {
    const key = target === 'database' ? 'databaseMappings' : 'redisMappings';
    setDraft((prev) => ({
      ...prev,
      [key]: prev[key].map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    }));
  };

  const addMapping = (target: SinkTarget) => {
    const key = target === 'database' ? 'databaseMappings' : 'redisMappings';
    setDraft((prev) => ({ ...prev, [key]: [...prev[key], { column: '', sourceType: 'response', path: '' }] }));
  };

  const removeMapping = (target: SinkTarget, index: number) => {
    const key = target === 'database' ? 'databaseMappings' : 'redisMappings';
    setDraft((prev) => ({ ...prev, [key]: prev[key].filter((_, itemIndex) => itemIndex !== index) }));
  };

  const toggleSink = (target: SinkTarget) => {
    if (readOnly) return;
    if (target === 'database') {
      const next = !draft.databaseEnabled;
      if (next && !debugResult) {
        showToast('请先完成接口调试，再开启数据库入库', 'error');
        return;
      }
      updateDraft('databaseEnabled', next);
    } else {
      const next = !draft.redisEnabled;
      if (next && !debugResult) {
        showToast('请先完成接口调试，再开启 Redis 缓存', 'error');
        return;
      }
      updateDraft('redisEnabled', next);
    }
  };

  // 配置抽屉门禁：编辑态必须先完成接口调试；查看态本就只读，可打开查看已保存配置
  const openSinkDrawer = (target: SinkTarget) => {
    if (!readOnly && !debugResult) {
      showToast(target === 'database' ? '请先完成接口调试，再配置数据库入库' : '请先完成接口调试，再配置 Redis 缓存', 'error');
      return;
    }
    setDrawer(target);
  };

  const unsavedGuard = useUnsavedChangesGuard({
    enabled: pageMode === 'api' ? panelMode === 'create' || panelMode === 'edit' : nativeMode === 'create' || nativeMode === 'edit',
    isDirty: isDirty || syncDirty,
    onSave: () => syncDirty ? (syncRef.current?.save() ?? false) : pageMode === 'api' ? saveCurrent() : saveNative(),
  });
  const { releaseHistory } = unsavedGuard;

  const saveCurrent = useCallback(async (versionComment?: string): Promise<boolean> => {
    const validationError = validateScheduledTaskDraft(draft);
    if (validationError) {
      if (validationError.includes('数据库或 Redis') && debugResult) setPageTab('mapping');
      showToast(!debugResult && validationError.includes('数据库或 Redis') ? '请先调试接口，再配置入库或缓存' : validationError, 'error');
      return false;
    }
    setSaving(true);
    try {
      const payload = toScheduledTaskInput(draft);
      const res = await fetch(activeId ? `/api/scheduled-tasks/${activeId}` : '/api/scheduled-tasks', {
        method: activeId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, versionComment: versionComment?.trim() || undefined }),
      });
      const saved = await readJson<ScheduledTask>(res, '保存定时任务失败');
      await releaseHistory();
      const nextTasks = await fetchTasks();
      setTasks(nextTasks);
      applyDraft('edit', scheduledTaskToDraft(saved), saved.id);
      setCurrentVersion(saved.currentVersion ?? 0);
      setReadOnly(true);
      // 保存后把当前历史条目对齐到已保存的任务（新建时 ?newTask=1 → ?task=<id>）
      router.replace(`/scheduled-tasks?task=${saved.id}`);
      if (saved.versionSaved === false) {
        showToast('配置与当前版本一致，未保存新版本');
      } else {
        showToast(`定时任务已保存并发布 v${saved.currentVersion ?? 1}`);
      }
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存定时任务失败', 'error');
      try {
        setTasks(await fetchTasks());
      } catch {
        // 列表刷新失败时保留当前表单错误提示。
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeId, applyDraft, debugResult, draft, fetchTasks, releaseHistory, router, showToast]);

  const applyNative = useCallback((mode: PanelMode, nextDraft: NativeJobDraft, id: number | null) => {
    setNativeMode(mode);
    setNativeId(id);
    setNativeDraft(nextDraft);
    setNativeBaseline(JSON.stringify(nextDraft));
  }, []);

  const saveNative = useCallback(async (): Promise<boolean> => {
    const validationError = validateNativeJobDraft(nativeDraft);
    if (validationError) {
      showToast(validationError, 'error');
      return false;
    }
    setSaving(true);
    try {
      const res = await fetch(nativeId ? `/api/scheduled-tasks/xxl-jobs/${nativeId}` : '/api/scheduled-tasks/xxl-jobs', {
        method: nativeId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toNativeJobInput(nativeDraft)),
      });
      const saved = await readJson<XxlNativeJob>(res, '保存调度任务失败');
      await releaseHistory();
      const jobs = await readJson<XxlNativeJob[]>(await fetch('/api/scheduled-tasks/xxl-jobs'), '获取调度任务失败');
      setNativeJobs(jobs);
      applyNative('edit', nativeJobToDraft(saved), saved.id);
      router.replace(`/scheduled-tasks?mode=native&job=${saved.id}`);
      showToast('调度任务已保存');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存调度任务失败', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [applyNative, nativeDraft, nativeId, releaseHistory, router, showToast]);



  const openCreate = () => {
    unsavedGuard.confirmAction(() => {
      applyDraft('create', { ...createEmptyScheduledTaskDraft(), jobHandler: selectedHandler }, null);
      router.push('/scheduled-tasks?newTask=1');
    });
  };

  const switchMode = (mode: PageMode) => {
    if (mode === pageMode) return;
    unsavedGuard.confirmAction(() => {
      setPageMode(mode);
      setKeyword('');
      if (mode === 'native') {
        applyDraft('overview', createEmptyScheduledTaskDraft(), null);
        router.push('/scheduled-tasks?mode=native');
      } else {
        applyNative('overview', createEmptyNativeJobDraft(), null);
        router.push('/scheduled-tasks');
      }
    });
  };

  const selectHandler = (name: string) => {
    if (name === selectedHandler) return;
    unsavedGuard.confirmAction(() => {
      setSelectedHandler(name);
      applyDraft('overview', { ...createEmptyScheduledTaskDraft(), jobHandler: name }, null);
      router.push('/scheduled-tasks');
    });
  };

  const openNativeCreate = () => {
    unsavedGuard.confirmAction(() => {
      const groupId = jobGroups[0] ? String(jobGroups[0].id) : '';
      applyNative('create', createEmptyNativeJobDraft(groupId), null);
      router.push('/scheduled-tasks?mode=native&newJob=1');
    });
  };

  const openNativeJob = (job: XxlNativeJob) => {
    unsavedGuard.confirmAction(() => {
      applyNative('edit', nativeJobToDraft(job), job.id);
      router.push(`/scheduled-tasks?mode=native&job=${job.id}`);
    });
  };

  const removeNativeJob = async () => {
    if (!nativeId) return;
    if (!(await confirm({ message: '删除后会从 XXL-Job Admin 移除这条调度任务，且无法恢复。确认删除？', danger: true, confirmText: '删除' }))) return;
    try {
      await readJson(await fetch(`/api/scheduled-tasks/xxl-jobs/${nativeId}`, { method: 'DELETE' }), '删除调度任务失败');
      setNativeJobs(await readJson<XxlNativeJob[]>(await fetch('/api/scheduled-tasks/xxl-jobs'), '获取调度任务失败'));
      applyNative('overview', createEmptyNativeJobDraft(), null);
      router.replace('/scheduled-tasks?mode=native');
      showToast('调度任务已删除');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除调度任务失败', 'error');
    }
  };

  const toggleNativeJob = async () => {
    if (!nativeId) return;
    const current = nativeJobs.find((job) => job.id === nativeId);
    const action = current?.triggerStatus === 1 ? 'stop' : 'start';
    try {
      await readJson(await fetch(`/api/scheduled-tasks/xxl-jobs/${nativeId}/${action}`, { method: 'POST' }), '更新调度状态失败');
      const jobs = await readJson<XxlNativeJob[]>(await fetch('/api/scheduled-tasks/xxl-jobs'), '获取调度任务失败');
      setNativeJobs(jobs);
      const next = jobs.find((job) => job.id === nativeId);
      if (next) applyNative('edit', nativeJobToDraft(next), next.id);
      showToast(action === 'start' ? '调度任务已启动' : '调度任务已停止');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '更新调度状态失败', 'error');
    }
  };

  const openTask = (id: string) => {
    unsavedGuard.confirmAction(() => {
      // push 留历史记录，返回可回到上一个任务/概览
      router.push(`/scheduled-tasks?task=${id}`);
      void (async () => {
        try {
          const res = await fetch(`/api/scheduled-tasks/${id}`);
          const task = await readJson<ScheduledTask>(res, '获取定时任务失败');
          applyDraft('edit', scheduledTaskToDraft(task), task.id);
          setCurrentVersion(task.currentVersion ?? 0);
          setReadOnly(true);
        } catch (error) {
          showToast(error instanceof Error ? error.message : '获取定时任务失败', 'error');
        }
      })();
    });
  };

  // 选中/新建/切换模式都写 URL（push），浏览器返回/前进时按 URL 恢复对应视图
  const didInitLocationRef = useRef(false);
  useEffect(() => {
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const task = params.get('task');
      const newTask = params.get('newTask') === '1';
      const job = params.get('job');
      const newJob = params.get('newJob') === '1';
      const isNative = params.get('mode') === 'native' || job !== null || newJob;
      setPageMode(isNative ? 'native' : 'api');
      setKeyword('');
      if (isNative) {
        // 与 switchMode 一致：进入调度任务模式时，接口策略面板回到概览
        applyDraft('overview', createEmptyScheduledTaskDraft(), null);
        if (job) {
          const target = nativeJobs.find((item) => String(item.id) === job);
          if (target) applyNative('edit', nativeJobToDraft(target), target.id);
          else applyNative('overview', createEmptyNativeJobDraft(), null);
        } else if (newJob) {
          const groupId = jobGroups[0] ? String(jobGroups[0].id) : '';
          applyNative('create', createEmptyNativeJobDraft(groupId), null);
        } else {
          applyNative('overview', createEmptyNativeJobDraft(), null);
        }
        return;
      }
      applyNative('overview', createEmptyNativeJobDraft(), null);
      if (task) {
        void (async () => {
          try {
            const res = await fetch(`/api/scheduled-tasks/${task}`);
            const loaded = await readJson<ScheduledTask>(res, '获取定时任务失败');
            applyDraft('edit', scheduledTaskToDraft(loaded), loaded.id);
            setCurrentVersion(loaded.currentVersion ?? 0);
            setReadOnly(true);
          } catch (error) {
            showToast(error instanceof Error ? error.message : '获取定时任务失败', 'error');
          }
        })();
      } else if (newTask) {
        applyDraft('create', { ...createEmptyScheduledTaskDraft(), jobHandler: selectedHandler }, null);
      } else {
        applyDraft('overview', createEmptyScheduledTaskDraft(), null);
      }
    };
    if (!didInitLocationRef.current) {
      didInitLocationRef.current = true;
      syncFromLocation();
    }
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [applyDraft, applyNative, jobGroups, nativeJobs, selectedHandler, showToast]);

  const beginEdit = () => {
    setReadOnly(false);
    setApiCardOpen(true);
  };

  const openPublish = () => {
    const validationError = validateScheduledTaskDraft(draft);
    if (validationError) {
      showToast(validationError, 'error');
      return;
    }
    setPublishOpen(true);
  };

  const confirmPublish = async () => {
    const ok = await saveCurrent(versionComment);
    if (ok) {
      setPublishOpen(false);
      setVersionComment('');
    }
  };

  const handleRestored = async (message: string) => {
    setVersionsOpen(false);
    if (!activeId) return;
    try {
      const res = await fetch(`/api/scheduled-tasks/${activeId}`);
      const task = await readJson<ScheduledTask>(res, '获取定时任务失败');
      applyDraft('edit', scheduledTaskToDraft(task), task.id);
      setCurrentVersion(task.currentVersion ?? 0);
      setReadOnly(true);
      showToast(message);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '获取定时任务失败', 'error');
    }
  };

  const removeTask = async () => {
    if (!activeId) return;
    if (!(await confirm({ message: '删除后会同步移除 XXL-Job 中的对应任务，且无法恢复。确认删除？', danger: true, confirmText: '删除' }))) return;
    try {
      const res = await fetch(`/api/scheduled-tasks/${activeId}`, { method: 'DELETE' });
      await readJson(res, '删除定时任务失败');
      setTasks(await fetchTasks());
      await releaseHistory();
      applyDraft('overview', createEmptyScheduledTaskDraft(), null);
      router.replace('/scheduled-tasks');
      showToast('定时任务已删除');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除定时任务失败', 'error');
    }
  };

  const runTask = async () => {
    if (!activeId) return;
    if (isDirty || syncDirty) {
      showToast('请先保存任务，再立即执行', 'error');
      return;
    }
    setRunning(true);
    try {
      const res = await fetch(`/api/scheduled-tasks/${activeId}/run`, { method: 'POST' });
      const result = await readJson<{ message: string }>(res, '执行失败');
      setTasks(await fetchTasks());
      const detail = await fetch(`/api/scheduled-tasks/${activeId}`);
      const task = await readJson<ScheduledTask>(detail, '获取定时任务失败');
      applyDraft('edit', scheduledTaskToDraft(task), task.id);
      showToast(result.message || '执行完成');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '执行失败', 'error');
      try {
        setTasks(await fetchTasks());
      } catch {
        // 保留执行错误提示。
      }
    } finally {
      setRunning(false);
    }
  };

  const debugApi = async () => {
    const validationError = validateDebugDraft(draft, 'invoke');
    if (validationError) {
      showToast(validationError, 'error');
      return;
    }
    setDebugging(true);
    try {
      const payload = toScheduledTaskInput(draft);
      const res = await fetch('/api/scheduled-tasks/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'invoke', ...payload }),
      });
      const result = await readJson<{ response: unknown; fields: DebugField[]; message: string; listPaths?: Array<{ path: string; count: number }> }>(res, '接口调试失败');
      const listPaths = Array.isArray(result.listPaths) ? result.listPaths : [];
      // 查看态调试只取返回样例；recordPath 建议与映射对齐仅编辑态生效，避免只读视图下静默改动已发布配置
      if (!readOnly) {
        setDraft((prev) => {
          const databaseRecordPath = suggestRecordPath(result.response, prev.apiType, listPaths, prev.databaseRecordPath);
          const redisRecordPath = suggestRecordPath(result.response, prev.apiType, listPaths, prev.redisRecordPath);
          const alignPath = databaseRecordPath === redisRecordPath ? databaseRecordPath : '';
          return {
            ...prev,
            databaseRecordPath,
            redisRecordPath,
            databaseMappings: alignPath ? alignResponsePaths(prev.databaseMappings, alignPath) : prev.databaseMappings,
            redisMappings: alignPath ? alignResponsePaths(prev.redisMappings, alignPath) : prev.redisMappings,
          };
        });
      }
      setDebugError(null);
      setDebugResult({
        response: result.response,
        fields: Array.isArray(result.fields) ? result.fields : [],
        message: result.message || '接口调试完成',
        listPaths,
      });
      showToast(result.message || '接口调试完成');
    } catch (error) {
      const message = error instanceof Error ? error.message : '接口调试失败';
      setDebugError(message);
      showToast(message, 'error');
    } finally {
      setDebugging(false);
    }
  };

  const applyDebugField = (field: DebugField, target: SinkTarget) => {
    setDraft((prev) => {
      const list = target === 'database' ? prev.databaseMappings : prev.redisMappings;
      if (list.some((item) => item.sourceType === field.source && item.path === field.path)) {
        return prev;
      }
      const leaf = field.path.split('.').filter(Boolean).pop() || '';
      const used = new Set(list.map((item) => item.column.trim()).filter(Boolean));
      const validLeaf = /^[A-Za-z0-9_]+$/.test(leaf) && !used.has(leaf);
      const column = target === 'database' && columnNames.length > 0
        ? (validLeaf && columnNames.includes(leaf) ? leaf : '')
        : (validLeaf ? leaf : '');
      const next = { column, sourceType: field.source, path: field.path };
      const blankIndex = list.findIndex((item) => !item.column.trim() && !item.path.trim());
      const updated = list.slice();
      if (blankIndex >= 0) {
        updated[blankIndex] = next;
      } else {
        updated.push(next);
      }
      return target === 'database' ? { ...prev, databaseMappings: updated } : { ...prev, redisMappings: updated };
    });
  };

  const applyDebugSink = async (action: 'database' | 'redis') => {
    if (!debugResult) {
      showToast('请先调试接口', 'error');
      return;
    }
    const validationError = validateDebugDraft(draft, action);
    if (validationError) {
      showToast(validationError, 'error');
      return;
    }
    setSinking(action);
    try {
      const payload = toScheduledTaskInput(draft);
      const res = await fetch('/api/scheduled-tasks/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...payload,
          databaseSink: action === 'database' ? payload.databaseSink : { enabled: false, matchColumns: [] },
          redisSink: action === 'redis' ? payload.redisSink : { enabled: false },
          response: debugResult.response,
        }),
      });
      const result = await readJson<{ message: string }>(res, action === 'database' ? '入库失败' : '写入缓存失败');
      showToast(result.message || (action === 'database' ? '入库完成' : '缓存写入完成'));
    } catch (error) {
      showToast(error instanceof Error ? error.message : (action === 'database' ? '入库失败' : '写入缓存失败'), 'error');
    } finally {
      setSinking(null);
    }
  };

  const currentOptions = apiOptions[draft.apiType] || [];
  const apiStepExpanded = apiCardOpen;
  const selectedApiName = currentOptions.find((option) => option.id === draft.apiId)?.name || '未选择接口';
  const jumpToSection = (ref: React.RefObject<HTMLElement | null>, options?: { expandApiStep?: boolean }) => {
    if (options?.expandApiStep) setApiCardOpen(true);
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const databaseEnabled = draft.databaseEnabled;
  const sameShape = !draft.databaseEnabled || !draft.redisEnabled || draft.databaseRecordPath === draft.redisRecordPath;
  const databasePreview = useMemo(
    () => (debugResult ? previewDebugMappings(draft, debugResult.response, draft.databaseRecordPath, draft.databaseMappings) : { rows: [], total: 0 }),
    [debugResult, draft],
  );
  const redisPreview = useMemo(
    () => (debugResult ? previewRedisKeys(draft, debugResult.response, draft.redisRecordPath) : { keys: [], total: 0 }),
    [debugResult, draft],
  );
  const redisMapped = useMemo(
    () => (debugResult ? previewDebugMappings(draft, debugResult.response, draft.redisRecordPath, draft.redisMappings) : { rows: [], total: 0 }),
    [debugResult, draft],
  );
  const redisSamples = redisPreview.keys.slice(0, 3).map((key, index) => ({
    key,
    value: redisMapped.rows[index] ?? {},
  }));
  const responseFieldsForPath = (recordPath: string): DebugField[] => (
    debugResult ? responseFieldsForShape(debugResult.response, draft.apiType, recordPath) : []
  );
  const dbResponseFields = responseFieldsForPath(draft.databaseRecordPath);
  const redisResponseFields = responseFieldsForPath(draft.redisRecordPath);
  const paramFields = debugResult?.fields.filter((field) => field.source === 'params') || [];
  const shapeOptions = debugResult ? dataShapeOptions(debugResult.response, draft.apiType, debugResult.listPaths) : [];
  const dbMappingCount = draft.databaseMappings.filter((item) => item.column.trim()).length;
  const redisMappingCount = draft.redisMappings.filter((item) => item.column.trim()).length;
  const hasWriteConfig = dbMappingCount > 0 || redisMappingCount > 0 || draft.databaseEnabled || draft.redisEnabled;
  const writeConfigRenderable = Boolean(debugResult) || hasWriteConfig;
  const savedShapeOption = (path: string): DataShapeOption | null => (path
    ? { path, title: path === '$' ? '整段作为一行' : `按 ${path} 逐条`, hint: '当前保存的配置' }
    : null);
  const dbShapeOptions = debugResult ? shapeOptions : [savedShapeOption(draft.databaseRecordPath)].filter((item): item is DataShapeOption => item !== null);
  const redisShapeOptions = debugResult ? shapeOptions : [savedShapeOption(draft.redisRecordPath)].filter((item): item is DataShapeOption => item !== null);

  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarEyebrow}>Scheduler</div>
          <div className={styles.modeTabs}>
            <button type="button" className={pageMode === 'api' ? styles.active : ''} onClick={() => switchMode('api')}>接口策略</button>
            <button type="button" className={pageMode === 'native' ? styles.active : ''} onClick={() => switchMode('native')}>调度任务</button>
          </div>
          {consoleUrl && (
            <button
              type="button"
              className={styles.consoleLink}
              onClick={() => window.open(consoleUrl, '_blank', 'noopener,noreferrer')}
            >
              <Icons.ExternalLink size={13} />
              打开 XXL-Job
            </button>
          )}
          <div className={styles.sidebarTitle}>
            <div className={styles.sidebarTitleText}>
              <strong>定时任务</strong>
              <span>{pageMode === 'api' ? '按 Bean 管理接口的入库和缓存' : '按 XXL-Job 原生字段创建调度'}</span>
            </div>
            <button className="btn btn-primary btn-sm" type="button" onClick={pageMode === 'api' ? openCreate : openNativeCreate}>
              <Icons.Plus size={14} />
              新建
            </button>
          </div>
          {pageMode === 'api' && (
            <label className={styles.handlerField}>
              Bean
              <FormSelect className="form-select" value={selectedHandler} onChange={(event) => selectHandler(event.target.value)}>
                {(handlers.length > 0 ? handlers : ['scheduledApiTask']).map((handler) => (
                  <option key={handler} value={handler}>{handler}</option>
                ))}
              </FormSelect>
            </label>
          )}
          <input
            className="form-input"
            value={keyword}
            placeholder={pageMode === 'api' ? '搜索任务名称或 Cron' : '搜索描述、Handler 或 Cron'}
            onChange={(event) => setKeyword(event.target.value)}
          />
          {pageMode === 'api' ? (
            <div className={styles.typeTabs}>
              {([
                ['all', '全部'],
                ['enabled', '启用'],
                ['disabled', '停用'],
              ] as Array<[StatusFilter, string]>).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={statusFilter === value ? styles.active : ''}
                  onClick={() => setStatusFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className={styles.typeTabs}>
              {([
                ['all', '全部'],
                ['running', '运行'],
                ['stopped', '停止'],
              ] as Array<[NativeStatusFilter, string]>).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={nativeStatus === value ? styles.active : ''}
                  onClick={() => setNativeStatus(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {pageMode === 'native' && (
            <div className={styles.badgeRow}>
              <span className={styles.softBadge}>{nativeJobs.length} 个任务</span>
              <span className={styles.statusOk}>{runningNativeCount} 个运行</span>
            </div>
          )}
        </div>
        <div className={styles.profileList}>
          {pageMode === 'api' && loading && <div className={styles.emptyState}>正在加载任务</div>}
          {pageMode === 'api' && !loading && visibleTasks.length === 0 && <div className={styles.emptyState}>这个 Bean 下还没有接口策略</div>}
          {pageMode === 'api' && visibleTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              className={`${styles.profileCard} ${activeId === task.id ? styles.active : ''}`}
              onClick={() => openTask(task.id)}
            >
              <div className={styles.profileName}>{task.name}</div>
              <div className={styles.profileUrl}>{task.cron}</div>
              <div className={styles.badgeRow}>
                <span className={task.enabled ? styles.statusOk : styles.softBadge}>{task.enabled ? '启用' : '停用'}</span>
                <span className={styles.softBadge}>{apiTypeLabel(task.apiType)}</span>
                {task.databaseEnabled && <span className={styles.softBadge}>入库</span>}
                {task.redisEnabled && <span className={styles.softBadge}>缓存</span>}
                {task.lastRunStatus && (
                  <span className={task.lastRunStatus === 'success' ? styles.statusOk : styles.statusFail}>
                    {task.lastRunStatus === 'success' ? '最近成功' : '最近失败'}
                  </span>
                )}
              </div>
            </button>
          ))}
          {pageMode === 'native' && visibleNativeJobs.length === 0 && <div className={styles.emptyState}>还没有调度任务</div>}
          {pageMode === 'native' && visibleNativeJobs.map((job) => (
            <button
              key={job.id}
              type="button"
              className={`${styles.profileCard} ${nativeId === job.id ? styles.active : ''}`}
              onClick={() => openNativeJob(job)}
            >
              <div className={styles.profileName}>{job.jobDesc}</div>
              <div className={styles.profileUrl}>{job.scheduleConf}</div>
              <div className={styles.badgeRow}>
                <span className={job.triggerStatus === 1 ? styles.statusOk : styles.softBadge}>{job.triggerStatus === 1 ? '运行' : '停止'}</span>
                <span className={styles.softBadge}>{job.executorHandler}</span>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <section className={styles.main}>
        {pageMode === 'native' && nativeMode === 'overview' && (
          <div className={styles.hero}>
            <div>
              <div className={styles.heroTitle}>原生调度</div>
              <p className={styles.heroDesc}>
                配置执行器、调度规则与处理器，查看每次执行的结果。
              </p>
            </div>
            <div className={styles.statGrid}>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>任务</div>
                <div className={styles.statValue}>{nativeJobs.length}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>运行</div>
                <div className={styles.statValue}>{runningNativeCount}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>执行器</div>
                <div className={styles.statValue}>{jobGroups.length}</div>
              </div>
            </div>
          </div>
        )}
        {pageMode === 'native' && nativeMode === 'overview' && (
          <div className={styles.emptyState}>
            <strong>从左侧选择调度任务，或新建一个</strong>
            保存后直接写入 XXL-Job Admin，不经过接口策略。
          </div>
        )}
        {pageMode === 'native' && nativeMode !== 'overview' && (
          <NativeJobPanel
            mode={nativeMode === 'create' ? 'create' : 'edit'}
            title={nativeDraft.jobDesc}
            running={nativeJobs.find((job) => job.id === nativeId)?.triggerStatus === 1}
            draft={nativeDraft}
            groups={jobGroups}
            saving={saving}
            onChange={(patch) => setNativeDraft((prev) => ({ ...prev, ...patch }))}
            onSave={() => void saveNative()}
            onCancel={() => unsavedGuard.confirmAction(() => applyNative('overview', createEmptyNativeJobDraft(), null))}
            onDelete={() => void removeNativeJob()}
            onToggle={() => void toggleNativeJob()}
            jobId={nativeId}
            consoleUrl={consoleUrl}
          />
        )}
        {pageMode === 'api' && panelMode === 'overview' && (
          <div className={styles.hero}>
            <div>
              <div className={styles.heroTitle}>接口调度</div>
              <p className={styles.heroDesc}>
                当前处理器：{selectedHandler}。按需启用数据入库与结果缓存。
              </p>
            </div>
            <div className={styles.statGrid}>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>任务</div>
                <div className={styles.statValue}>{beanTasks.length}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>启用</div>
                <div className={styles.statValue}>{enabledCount}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>最近失败</div>
                <div className={styles.statValue}>{failedCount}</div>
              </div>
            </div>
          </div>
        )}

        {pageMode === 'api' && panelMode === 'overview' && (
          <div className={styles.emptyState}>
            <strong>从左侧选择任务，或在当前 Bean 下新建接口策略</strong>
            保存后会以 {selectedHandler} 作为 JobHandler 同步到 XXL-Job。
          </div>
        )}
        {pageMode === 'api' && panelMode !== 'overview' && (
          <div className={styles.panel}>
            <div className={styles.panelHeader}>
              <div className={styles.panelHeadLeft}>
                <div className={styles.panelTitle}>
                  <strong>
                    {panelMode === 'create' ? '新建定时任务' : draft.name || '编辑定时任务'}
                    {panelMode === 'edit' && currentVersion > 0 && <span className={styles.versionBadge} title="当前发布版本">v{currentVersion}</span>}
                  </strong>
                  <span>{panelMode === 'edit' && tasks.find((item) => item.id === activeId)?.lastRunMessage
                    ? tasks.find((item) => item.id === activeId)?.lastRunMessage
                    : '配置调用接口、字段映射和写入目标'}</span>
                </div>
                {panelMode === 'edit' && consoleUrl && tasks.find((item) => item.id === activeId)?.xxlJobId ? (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => window.open(`${consoleUrl.replace(/\/$/, '')}/joblog?jobId=${tasks.find((item) => item.id === activeId)?.xxlJobId}`, '_blank', 'noopener,noreferrer')}
                  >
                    <Icons.ExternalLink size={13} />
                    打开此任务
                  </button>
                ) : null}
              </div>
              <div className={styles.panelHeadActions}>
                {panelMode === 'edit' && (
                  <button className="btn btn-secondary" type="button" onClick={() => setVersionsOpen(true)}>
                    <Icons.Clock size={14} />
                    版本历史
                  </button>
                )}
                {panelMode === 'edit' && (
                  <button className="btn btn-secondary" type="button" disabled={running} onClick={() => void runTask()}>
                    {running ? '执行中' : '立即执行'}
                  </button>
                )}
                {readOnly ? (
                  <button className="btn btn-primary" type="button" onClick={beginEdit}>
                    <Icons.Settings size={14} />
                    修改配置
                  </button>
                ) : (
                  <button className="btn btn-primary" type="button" disabled={saving} onClick={openPublish}>
                    {saving ? '保存中' : '保存'}
                  </button>
                )}
                {panelMode === 'edit' && (
                  <button
                    className={`btn btn-secondary ${styles.delIconBtn}`}
                    type="button"
                    title="删除任务"
                    aria-label="删除任务"
                    onClick={() => void removeTask()}
                  >
                    <Icons.Trash size={15} />
                  </button>
                )}
              </div>
            </div>
            <div className={styles.formTabs}>
              <button type="button" className={pageTab === 'setup' ? styles.active : ''} onClick={() => syncDirty ? unsavedGuard.confirmAction(() => setPageTab('setup')) : setPageTab('setup')}>
                <Icons.Info size={14} />
                基本信息
              </button>
              <button type="button" className={pageTab === 'mapping' ? styles.active : ''} onClick={() => syncDirty ? unsavedGuard.confirmAction(() => setPageTab('mapping')) : setPageTab('mapping')}>
                <Icons.Database size={14} />
                写入配置
                {debugResult && <span className={styles.readyDot} title="调试数据已就绪" />}
              </button>
              <button
                type="button"
                className={pageTab === 'runs' ? styles.active : ''}
                disabled={panelMode !== 'edit' || !(tasks.find((item) => item.id === activeId)?.xxlJobId)}
                onClick={() => syncDirty ? unsavedGuard.confirmAction(() => setPageTab('runs')) : setPageTab('runs')}
              >
                <Icons.Clock size={14} />
                执行记录
              </button>
              <button type="button" className={pageTab === 'sync' ? styles.active : ''} disabled={!activeId || apiDirty} title={apiDirty ? '请先保存任务配置，再配置同步策略' : undefined} onClick={() => setPageTab('sync')}>同步与补跑</button>
            </div>
            {pageTab === 'sync' && activeId ? (
              <div className={styles.panelBody}><TaskSyncPanel key={activeId} ref={syncRef} taskId={activeId} onDirtyChange={setSyncDirty} beforeSaved={releaseHistory} onRunsChanged={refreshTaskSummaries} /></div>
            ) : pageTab === 'runs' ? (
              <div className={styles.panelBody}>
                <TaskRunPanel jobId={tasks.find((item) => item.id === activeId)?.xxlJobId || 0} />
              </div>
            ) : (<>
            <div className={styles.panelBody}>
              <fieldset className={styles.configFieldset} disabled={readOnly}>
              {pageTab === 'setup' && (<>
              <section className={styles.sectionCard}>
                <div className={styles.sectionTitle}>
                  <strong>基本信息</strong>
                </div>
                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    任务名称
                    <input className="form-input" value={draft.name} onChange={(event) => updateDraft('name', event.target.value)} />
                  </label>
                  <div className={styles.switchRow}>
                    <div>
                      <strong>启用调度</strong>
                      <div className={styles.inlineHint}>保存后同步启动或停止 XXL-Job 任务</div>
                    </div>
                    <label className={styles.switchControl}>
                      <input type="checkbox" aria-label="启用调度" checked={draft.enabled} onChange={(event) => updateDraft('enabled', event.target.checked)} />
                    </label>
                  </div>
                  <label className={`${styles.field} ${styles.formSpan2}`}>
                    说明
                    <textarea className="form-textarea" rows={2} value={draft.description} onChange={(event) => updateDraft('description', event.target.value)} />
                  </label>
                  <label className={`${styles.field} ${styles.formSpan2}`}>
                    Cron
                    <input className="form-input" value={draft.cron} onChange={(event) => updateDraft('cron', event.target.value)} />
                  </label>
                  <div className={`${styles.presetRow} ${styles.formSpan2}`}>
                    {CRON_PRESETS.map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        className={draft.cron === preset.value ? styles.active : ''}
                        onClick={() => updateDraft('cron', preset.value)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
              </>)}

              {pageTab === 'mapping' && (<>
              {/* 数据管道总览：接口返回分别流向两个目标，字段映射在各自抽屉内配置；节点可点击打开抽屉 */}
              <div className={styles.pipeStrip}>
                <button type="button" className={styles.pipeNode} data-state={debugResult ? 'ready' : 'pending'} title="跳转到接口调试" onClick={() => jumpToSection(apiStepRef, { expandApiStep: true })}>
                  <span className={styles.pipeIcon}><Icons.Server size={15} /></span>
                  <div className={styles.pipeText}>
                    <strong>接口返回</strong>
                    <em>{debugResult
                      ? (sameShape && (databasePreview.total || redisPreview.total) ? `${(databaseEnabled ? databasePreview : redisPreview).total} 行数据` : debugResult.message)
                      : hasWriteConfig ? '未重新调试，沿用已保存配置' : '在下方「接口调试」完成'}</em>
                  </div>
                </button>
                <div className={styles.pipeArrow} aria-hidden />
                <div className={styles.pipeBranch}>
                  {writeConfigRenderable ? (
                  <button type="button" className={styles.pipeNode} data-state={draft.databaseEnabled ? 'ready' : 'off'} title="打开数据库入库配置" onClick={() => openSinkDrawer('database')}>
                    <span className={styles.pipeIcon}><Icons.Database size={15} /></span>
                    <div className={styles.pipeText}>
                      <strong>数据库入库</strong>
                      <em>{draft.databaseEnabled
                        ? `映射 ${dbMappingCount} · ${draft.table ? `${draft.table} · ` : ''}${draft.matchColumns.length || '无'} 匹配列`
                        : '未启用'}</em>
                    </div>
                  </button>
                  ) : (
                  <div className={styles.pipeNode} data-state="off">
                    <span className={styles.pipeIcon}><Icons.Database size={15} /></span>
                    <div className={styles.pipeText}>
                      <strong>数据库入库</strong>
                      <em>调试后解锁</em>
                    </div>
                  </div>
                  )}
                  {writeConfigRenderable ? (
                  <button type="button" className={styles.pipeNode} data-state={draft.redisEnabled ? 'ready' : 'off'} title="打开 Redis 缓存配置" onClick={() => openSinkDrawer('redis')}>
                    <span className={styles.pipeIcon}><Icons.Zap size={15} /></span>
                    <div className={styles.pipeText}>
                      <strong>Redis 缓存</strong>
                      <em>{draft.redisEnabled
                        ? `映射 ${redisMappingCount} · ${draft.redisKey ? `Key：${draft.redisKey.slice(0, 14)}${draft.redisKey.length > 14 ? '…' : ''}` : '待填写 Key'}`
                        : '未启用'}</em>
                    </div>
                  </button>
                  ) : (
                  <div className={styles.pipeNode} data-state="off">
                    <span className={styles.pipeIcon}><Icons.Zap size={15} /></span>
                    <div className={styles.pipeText}>
                      <strong>Redis 缓存</strong>
                      <em>调试后解锁</em>
                    </div>
                  </div>
                  )}
                </div>
              </div>
              </>)}
              </fieldset>
              {pageTab === 'mapping' && (<>

              {/* 接口调试 —— 默认展开，可点卡头收起；调试不保存任务，查看态也可用 */}
              <div className={styles.debugRow}>
              <section className={`${styles.sectionCard} ${styles.apiStepCard}`} ref={apiStepRef}>
                <button
                  type="button"
                  className={styles.apiStepHead}
                  aria-expanded={apiStepExpanded}
                  onClick={() => setApiCardOpen((open) => !open)}
                >
                  <div className={styles.apiStepText}>
                    <strong>接口调试</strong>
                    <em>{debugResult
                      ? `${selectedApiName} · ${debugResult.message}`
                      : draft.apiId
                        ? '已选择接口，点「调试接口」拿一次真实返回'
                        : '选择接口并调试，完成后解锁下方配置'}</em>
                  </div>
                  <span className={styles.apiStepAction}>{apiStepExpanded ? '收起' : debugResult ? '展开调试' : '展开'}</span>
                </button>
                <div className={`${styles.apiStepBody} ${apiStepExpanded ? styles.apiStepBodyOpen : ''}`}>
                  <div className={styles.apiStepInner}>
                    <fieldset className={styles.configFieldset} disabled={readOnly} style={{ gap: 12 }}>
                    <div className={styles.segmented}>
                      {SCHEDULED_TASK_API_TYPES.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          className={draft.apiType === item.value ? styles.active : ''}
                          onClick={() => {
                            setDebugResult(null);
                            setDebugError(null);
                            setDraft((prev) => ({ ...prev, apiType: item.value, apiId: '', apiVersion: null, databaseRecordPath: '', redisRecordPath: '' }));
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <div className={styles.formGrid}>
                      <label className={`${styles.field} ${styles.formSpan2}`}>
                        接口
                        <FormSelect className="form-select" value={draft.apiId} onChange={(event) => {
                          setDebugResult(null);
                          setDebugError(null);
                          // 切换接口后原固定版本可能不存在，重置为跟随最新
                          setDraft((prev) => ({ ...prev, apiId: event.target.value, apiVersion: null, databaseRecordPath: '', redisRecordPath: '' }));
                        }}>
                          <option value="">请选择</option>
                          {currentOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name} · {option.detail}
                            </option>
                          ))}
                        </FormSelect>
                      </label>
                      {draft.apiType !== 'mock' && draft.apiId && (
                        <label className={`${styles.field} ${styles.formSpan2}`}>
                          接口版本
                          <ApiVersionSelect
                            module={draft.apiType === 'db-api' ? 'db-apis' : draft.apiType === 'forward' ? 'forwards' : 'api-client'}
                            apiId={draft.apiId}
                            value={draft.apiVersion}
                            onChange={(version) => setDraft((prev) => ({ ...prev, apiVersion: version }))}
                          />
                        </label>
                      )}
                      <div className={`${styles.field} ${styles.formSpan2}`}>
                        <div className={styles.invokeHead}>
                          调用入参
                          {invokeApi && invokeApi.method && (
                            <span className={styles.methodBadge} data-method={invokeApi.method}>{invokeApi.method}</span>
                          )}
                          {invokeApi && invokeApi.params.length > 0 && <em>按接口配置生成，共 {invokeApi.params.length} 个</em>}
                        </div>
                        {!draft.apiId ? (
                          <p className={styles.inlineHint}>选择接口后，这里按接口配置生成入参表单。</p>
                        ) : invokeLoading ? (
                          <p className={styles.inlineHint}>正在读取接口配置…</p>
                        ) : invokeApi && invokeApi.params.length > 0 ? (
                          <>
                            <InvokeParamsEditor params={invokeApi.params} valuesText={draft.runParamsText} onChange={setRunParam} />
                            <details className={styles.invokeJsonDetails}>
                              <summary>JSON 编辑</summary>
                              <textarea className="form-textarea" rows={5} value={draft.runParamsText} onChange={(event) => updateDraft('runParamsText', event.target.value)} />
                            </details>
                          </>
                        ) : (
                          <textarea className="form-textarea" rows={5} value={draft.runParamsText} onChange={(event) => updateDraft('runParamsText', event.target.value)} />
                        )}
                      </div>
                    </div>
                    </fieldset>
                    <div className={styles.debugActions}>
                      <button className="btn btn-primary btn-sm" type="button" disabled={debugging || !draft.apiId} onClick={() => void debugApi()}>
                        {debugging ? '调试中' : debugResult ? '重新调试' : '调试接口'}
                      </button>
                      <span>调试使用当前入参，不会保存任务。返回样例只用于下方的映射与写入配置。</span>
                    </div>
                    {debugError && <p className={styles.debugError}>{debugError}</p>}
                    <p className={styles.inlineHint}>对象中的字段可映射为 params.字段名，也会替换接口定义里的 {'{{字段名}}'}。</p>
                  </div>
                </div>
              </section>

              <aside className={styles.writeAside}>
                <div className={styles.asideCard}>
                  <div className={styles.asideHead}>返回 JSON</div>
                  <div className={styles.asideBody}>
                    {debugResult ? (
                      <pre className={styles.debugJson}>{debugJson(debugResult.response)}</pre>
                    ) : (
                      <p className={styles.asideEmpty}>点「调试接口」后，这里展示接口的原始返回 JSON。</p>
                    )}
                  </div>
                </div>
              </aside>
              </div>

              {/* 数据库入库 / Redis 缓存：主页面只展示总结卡片，完整配置与预览在右侧抽屉 */}
              <div className={styles.sinkSummaryGrid}>
                <button type="button" className={styles.sinkCard} onClick={() => openSinkDrawer('database')}>
                  <span className={styles.sinkCardHead}>
                    <span className={styles.sinkBadge}><Icons.Database size={16} /></span>
                    <strong>数据库入库</strong>
                    <span className={draft.databaseEnabled ? styles.statusOk : styles.softBadge}>{draft.databaseEnabled ? '已启用' : '未启用'}</span>
                  </span>
                  <span className={styles.sinkCardBody}>
                    <em>{draft.databaseEnabled
                      ? `${draft.databaseInstanceId ? databaseInstances.find((i) => i.id === draft.databaseInstanceId)?.name || '已选数据源' : '未选择数据源'}${draft.table ? ` · ${draft.table}` : ' · 待选择目标表'}`
                      : '存在则更新，不存在则插入'}</em>
                    <em>字段映射 {dbMappingCount} 个 · 匹配列 {draft.matchColumns.length} 个</em>
                  </span>
                  <span className={styles.sinkCardAction}>{debugResult || readOnly ? '打开配置抽屉 →' : '完成接口调试后可配置'}</span>
                </button>
                <button type="button" className={styles.sinkCard} onClick={() => openSinkDrawer('redis')}>
                  <span className={styles.sinkCardHead}>
                    <span className={styles.sinkBadge}><Icons.Zap size={16} /></span>
                    <strong>Redis 缓存</strong>
                    <span className={draft.redisEnabled ? styles.statusOk : styles.softBadge}>{draft.redisEnabled ? '已启用' : '未启用'}</span>
                  </span>
                  <span className={styles.sinkCardBody}>
                    <em>{draft.redisEnabled
                      ? `${draft.redisInstanceId ? redisInstances.find((i) => i.id === draft.redisInstanceId)?.name || '已选数据源' : '未选择数据源'}${draft.expireSeconds ? ` · TTL ${draft.expireSeconds}s` : ' · 不过期'}`
                      : '相同 Key 会覆盖'}</em>
                    <em>{draft.redisKey ? `Key：${draft.redisKey.slice(0, 24)}${draft.redisKey.length > 24 ? '…' : ''}` : '待填写 Key 模板'} · 字段映射 {redisMappingCount} 个</em>
                  </span>
                  <span className={styles.sinkCardAction}>{debugResult || readOnly ? '打开配置抽屉 →' : '完成接口调试后可配置'}</span>
                </button>
              </div>

              {drawer && (
              <div className={styles.drawerOverlay} onClick={() => setDrawer(null)}>
                <aside className={styles.drawerPanel} onClick={(event) => event.stopPropagation()}>
                  <div className={styles.drawerHead}>
                    <strong>{drawer === 'database' ? '数据库入库配置' : 'Redis 缓存配置'}</strong>
                    <label className={styles.drawerSwitch}>
                      <input
                        type="checkbox"
                        aria-label={drawer === 'database' ? '启用数据库入库' : '启用 Redis 缓存'}
                        checked={drawer === 'database' ? draft.databaseEnabled : draft.redisEnabled}
                        disabled={readOnly}
                        onChange={() => toggleSink(drawer)}
                      />
                      <span>{(drawer === 'database' ? draft.databaseEnabled : draft.redisEnabled) ? '已启用' : '未启用'}</span>
                    </label>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDrawer(null)}>关闭</button>
                  </div>
                  <fieldset className={`${styles.configFieldset} ${styles.drawerFieldset}`} disabled={readOnly}>
                  <div className={styles.drawerBody}>
                  {drawer === 'database' ? (<>
                    <p className={styles.inlineHint}>存在则更新，不存在则插入。字段映射决定每行写入目标表的列值。</p>
                    <DataShapePicker
                      value={draft.databaseRecordPath}
                      options={dbShapeOptions}
                      onChange={(path) => updateDraft('databaseRecordPath', path)}
                    />
                    <div className={styles.sinkFields}>
                      <label className={styles.field}>
                        数据源
                        <FormSelect
                          className="form-select"
                          value={draft.databaseInstanceId}
                          onChange={(event) => setDraft((prev) => ({ ...prev, databaseInstanceId: event.target.value, table: '', matchColumns: [] }))}
                        >
                          <option value="">请选择</option>
                          {databaseInstances.map((instance) => (
                            <option key={instance.id} value={instance.id}>{instance.name} · {instance.type}</option>
                          ))}
                        </FormSelect>
                      </label>
                      <label className={styles.field}>
                        目标表
                        <FormSelect
                          className="form-select"
                          value={draft.table}
                          onChange={(event) => setDraft((prev) => ({ ...prev, table: event.target.value, matchColumns: [] }))}
                        >
                          <option value="">{schemaLoading ? '正在读取表结构' : '请选择'}</option>
                          {collections.filter((item) => item.category === 'table').map((collection) => (
                            <option key={collection.name} value={collection.name}>{collection.name}</option>
                          ))}
                        </FormSelect>
                      </label>
                    </div>
                    {columnNames.length > 0 && (
                      <div className={styles.matchBlock}>
                        <div className={styles.matchHead}>
                          <span>匹配列</span>
                          <em>用于判断数据是否已存在（存在则更新）</em>
                        </div>
                        <div className={styles.matchChips}>
                          {columnNames.map((column) => {
                            const inMapping = draft.databaseMappings.some((item) => item.column === column);
                            const selected = draft.matchColumns.includes(column);
                            return (
                              <button
                                key={column}
                                type="button"
                                className={`${selected ? styles.active : ''} ${inMapping ? '' : styles.matchDim}`}
                                title={inMapping ? '该列已出现在字段映射中' : '该列不在字段映射中，保存时会被拒绝'}
                                onClick={() => {
                                  setDraft((prev) => ({
                                    ...prev,
                                    matchColumns: selected
                                      ? prev.matchColumns.filter((item) => item !== column)
                                      : [...prev.matchColumns, column],
                                  }));
                                }}
                              >
                                {column}
                              </button>
                            );
                          })}
                        </div>
                        <p className={styles.inlineHint}>高亮列已出现在字段映射里；灰色列尚未映射，作为匹配列需同时在映射中取值。</p>
                      </div>
                    )}
                    {columnNames.length === 0 && (
                      <p className={styles.inlineHint}>选择数据源和目标表后，在这里点选匹配列。</p>
                    )}
                    <SinkMappingEditor
                      mappings={draft.databaseMappings}
                      columnNames={columnNames}
                      responseFields={dbResponseFields}
                      paramFields={paramFields}
                      emptyHint={debugResult ? '这次返回没有可点选的字段' : '重新调试接口后可点选字段'}
                      isActive={(field) => draft.databaseMappings.some((item) => item.sourceType === field.source && item.path === field.path)}
                      onUpdate={(index, patch) => updateMapping('database', index, patch)}
                      onRemove={(index) => removeMapping('database', index)}
                      onAdd={() => addMapping('database')}
                      onPickField={(field) => applyDebugField(field, 'database')}
                    />
                    <div className={styles.asideCard}>
                      <div className={styles.asideHead}>入库行预览</div>
                      <div className={styles.asideBody}>
                        {!debugResult ? (
                          <p className={styles.asideEmpty}>重新调试接口后，这里会按当前映射实时预览数据行。</p>
                        ) : (<>
                        <div className={styles.asideSummary}>
                          <strong>{databasePreview.total} 行</strong>
                          <span>{databaseEnabled ? '按当前映射与入库数据形态取值' : '数据库入库未启用，按当前映射预览取值'}</span>
                        </div>
                        {databasePreview.rows.length === 0 ? (
                          <p className={styles.asideEmpty}>
                            {databasePreview.total === 0
                              ? '这次调试没有数据行。映射会保留，之后有数据时按这些字段取值。'
                              : '点选返回字段或填写目标字段后，这里实时显示取出的值。'}
                          </p>
                        ) : (
                          <div className={styles.previewTable}>
                            <table>
                              <thead>
                                <tr>
                                  {databasePreview.rows[0] && Object.keys(databasePreview.rows[0]).map((column) => <th key={column}>{column}</th>)}
                                </tr>
                              </thead>
                              <tbody>
                                {databasePreview.rows.slice(0, 8).map((row, index) => (
                                  <tr key={index}>
                                    {databasePreview.rows[0] && Object.keys(databasePreview.rows[0]).map((column) => <td key={column}>{previewText(row[column])}</td>)}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {databasePreview.total > 8 && (
                          <p className={styles.asideMore}>共 {databasePreview.total} 行，预览前 8 行</p>
                        )}
                        </>)}
                      </div>
                    </div>
                    <div className={styles.sinkTry}>
                      <button className="btn btn-secondary btn-sm" type="button" disabled={!debugResult || sinking !== null} onClick={() => void applyDebugSink('database')}>
                        {sinking === 'database' ? '入库中…' : '按调试结果试入库'}
                      </button>
                      <span>用最近一次调试返回，按当前映射写入目标表</span>
                    </div>
                  </>) : (<>
                    <p className={styles.inlineHint}>相同 Key 会覆盖。字段映射决定每个 Key 写入的值。</p>
                    <DataShapePicker
                      value={draft.redisRecordPath}
                      options={redisShapeOptions}
                      onChange={(path) => updateDraft('redisRecordPath', path)}
                    />
                    <div className={styles.sinkFields}>
                      <label className={styles.field}>
                        Redis 数据源
                        <FormSelect className="form-select" value={draft.redisInstanceId} onChange={(event) => updateDraft('redisInstanceId', event.target.value)}>
                          <option value="">请选择</option>
                          {redisInstances.map((instance) => (
                            <option key={instance.id} value={instance.id}>{instance.name}</option>
                          ))}
                        </FormSelect>
                      </label>
                      <label className={styles.field}>
                        有效时间（秒）
                        <input className="form-input" value={draft.expireSeconds} placeholder="留空表示不过期" onChange={(event) => updateDraft('expireSeconds', event.target.value)} />
                      </label>
                    </div>
                    <label className={`${styles.field} ${styles.keyField}`}>
                      Redis Key
                      <input className="form-input" value={draft.redisKey} placeholder="order:{{params.city}}:{{response.id}}" onChange={(event) => updateDraft('redisKey', event.target.value)} />
                    </label>
                    {redisResponseFields.length > 0 && (
                      <div className={styles.sourceGroup}>
                        <div className={styles.sourceGroupHead}>
                          <span>放进 Key</span>
                          <em>点选字段，值会成为每条 Key 的一段</em>
                        </div>
                        <div className={styles.sourceChips}>
                          {redisResponseFields.filter((field) => field.path).map((field) => (
                            <button key={`redis-${field.path}`} type="button" onClick={() => updateDraft('redisKey', insertRedisKeyToken(draft.redisKey, field.path))}>
                              <strong>{field.path}</strong>
                              <em>{field.sample || '无样例'}</em>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <SinkMappingEditor
                      mappings={draft.redisMappings}
                      columnNames={[]}
                      responseFields={redisResponseFields}
                      paramFields={paramFields}
                      emptyHint={debugResult ? '这次返回没有可点选的字段' : '重新调试接口后可点选字段'}
                      isActive={(field) => draft.redisMappings.some((item) => item.sourceType === field.source && item.path === field.path)}
                      onUpdate={(index, patch) => updateMapping('redis', index, patch)}
                      onRemove={(index) => removeMapping('redis', index)}
                      onAdd={() => addMapping('redis')}
                      onPickField={(field) => applyDebugField(field, 'redis')}
                    />
                    <div className={styles.asideCard}>
                      <div className={styles.asideHead}>缓存键值预览</div>
                      <div className={styles.asideBody}>
                        {!debugResult ? (
                          <p className={styles.asideEmpty}>重新调试接口后，这里会按当前 Key 模板实时预览每条键值。</p>
                        ) : (<>
                        <div className={styles.asideSummary}>
                          <strong>{redisPreview.total} 条</strong>
                          <span>{draft.redisKey ? `Key 模板：${draft.redisKey}` : '尚未填写 Key 模板'}</span>
                        </div>
                        {redisSamples.length === 0 ? (
                          <p className={styles.asideEmpty}>填写 Key 模板后，这里按数据形态实时生成每条 Key 与写入内容。</p>
                        ) : (
                          <div className={styles.kvList}>
                            {redisSamples.map((item, index) => (
                              <div key={`${index}-${item.key}`} className={styles.kvItem}>
                                <div className={styles.kvKey}>{item.key}</div>
                                <div className={styles.kvValue}>{previewText(item.value, 200)}</div>
                              </div>
                            ))}
                          </div>
                        )}
                        {redisPreview.total > redisSamples.length && (
                          <p className={styles.asideMore}>共 {redisPreview.total} 条，预览前 {redisSamples.length} 条</p>
                        )}
                        </>)}
                      </div>
                    </div>
                    <div className={styles.sinkTry}>
                      <button className="btn btn-secondary btn-sm" type="button" disabled={!debugResult || sinking !== null} onClick={() => void applyDebugSink('redis')}>
                        {sinking === 'redis' ? '写入中…' : '按调试结果试写缓存'}
                      </button>
                      <span>用最近一次调试返回，按当前映射写入 Redis</span>
                    </div>
                  </>)}
                  </div>
                  </fieldset>
                </aside>
              </div>
              )}
              </>)}
            </div>
            </>)}
          </div>
        )}
      </section>

      {toast && <div className={`${styles.toast} ${toast.type === 'error' ? styles.error : ''}`}>{toast.message}</div>}
      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      {confirmDialog}      <VersionHistoryDialog
        open={versionsOpen}
        taskId={activeId}
        onClose={() => setVersionsOpen(false)}
        onRestored={(message) => void handleRestored(message)}
      />
      {publishOpen && (
        <div className={styles.publishOverlay} onClick={saving ? undefined : () => setPublishOpen(false)}>
          <div className={styles.publishDialog} onClick={(event) => event.stopPropagation()}>
            <div className={styles.publishEyebrow}>
              <Icons.Clock size={14} />
              版本管理
            </div>
            <div className={styles.publishTitle}>发布新版本</div>
            <div className={styles.publishDesc}>
              保存会与当前版本比对，内容一致不会产生新版本。填写本次修改说明，方便日后在版本历史中回溯。
            </div>
            <textarea
              className="form-textarea"
              rows={3}
              value={versionComment}
              placeholder="如：调整入库匹配列并更新缓存 Key 模板"
              onChange={(event) => setVersionComment(event.target.value)}
            />
            <div className={styles.publishActions}>
              <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => setPublishOpen(false)}>
                取消
              </button>
              <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void confirmPublish()}>
                {saving ? '保存中…' : '保存并发布'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
