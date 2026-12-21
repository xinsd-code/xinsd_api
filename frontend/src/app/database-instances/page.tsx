'use client';

import FormSelect from '@/components/FormSelect';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  getEffectiveDatabaseMetricMappings,
  getDatabaseInstanceValidationSignature,
  isDateLikeType,
  isNumericType,
  isTextLikeType,
  sanitizeDatabaseInstanceInput,
  validateDatabaseInstanceInput,
} from '@/lib/database-instances';
import {
  CreateDatabaseInstance,
  DatabaseCollectionInfo,
  DatabaseFieldMetricMapping,
  DatabaseInstance,
  DatabaseInstanceSummary,
  DatabaseInstanceType,
  DatabaseQueryPayload,
  DatabaseSchemaPayload,
} from '@/lib/types';
import { Icons } from '@/components/Icons';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import { useConfirm } from '@/components/ConfirmDialog';
import { useDialogFocus } from '@/hooks/use-dialog-focus';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import styles from './page.module.css';

type PanelMode = 'overview' | 'create' | 'edit' | 'detail';
type ValidationState = 'idle' | 'success' | 'error';
type FieldSemanticFilter = 'all' | 'metric' | 'dimension' | 'time' | 'identifier' | 'attribute';

interface EditableInstance {
  name: string;
  type: DatabaseInstanceType;
  connectionUri: string;
  username: string;
  password: string;
}

function createEmptyDraft(): EditableInstance {
  return {
    name: '',
    type: 'mysql',
    connectionUri: '',
    username: '',
    password: '',
  };
}

function toEditableInstance(instance: DatabaseInstance): EditableInstance {
  return {
    name: instance.name,
    type: instance.type,
    // 直接回填脱敏展示地址（Mongo 口令打码）；原样提交时后端视为沿用原地址
    connectionUri: instance.connectionUriDisplay || '',
    username: instance.type === 'mongo' ? '' : (instance.username || ''),
    // 后端不再回传明文密码，留空表示沿用原密码
    password: '',
  };
}

function getConnectionPlaceholder(type: DatabaseInstanceType): string {
  if (type === 'mysql') return 'jdbc:mysql://localhost:3306/my_chat';
  if (type === 'pgsql') return 'jdbc:postgresql://localhost:5432/my_chat';
  if (type === 'mongo') return 'mongodb://root:123456@localhost:27017/?authMechanism=DEFAULT';
  return 'localhost:6379';
}

function getConnectionExample(type: DatabaseInstanceType): string {
  if (type === 'mysql') return '示例：jdbc:mysql://localhost:3306/my_chat，用户 root / 密码 root';
  if (type === 'pgsql') return '示例：jdbc:postgresql://localhost:5432/my_chat，用户 root / 密码 root';
  if (type === 'mongo') return '示例：mongodb://root:123456@localhost:27017/?authMechanism=DEFAULT，支持直接连接或带鉴权参数';
  return '示例：localhost:6379（无鉴权可留空用户名和密码）';
}

function getDefaultValidationMessage(state: ValidationState): string {
  if (state === 'success') return '连接验证通过，可以保存该数据库实例。';
  if (state === 'error') return '连接验证未通过，请修正连接信息后重试。';
  return '保存前请先验证连接，确保实例可用。';
}

function maskConnectionUri(connectionUri: string, type: DatabaseInstanceType): string {
  const value = connectionUri.trim();
  if (!value) return '等待填写连接地址';

  if (type === 'redis') {
    const [host, port] = value.replace(/^redis:\/\//, '').split(':');
    if (!host || !port) return '已配置连接地址';
    const hostMasked = host.length <= 4 ? `${host[0] || '*'}***` : `${host.slice(0, 2)}***${host.slice(-1)}`;
    return `${hostMasked}:${port}`;
  }

  if (type === 'mongo') {
    const match = value.match(/^(mongodb(?:\+srv)?:\/\/)([^/@]+@)?([^/:]+)(:\d+)?(?:\/([^?#]*))?(.*)$/i);
    if (!match) return '已配置连接地址';
    const [, prefix, auth, host, port, database = '', search = ''] = match;
    const hostMasked = host.length <= 4 ? `${host[0] || '*'}***` : `${host.slice(0, 2)}***${host.slice(-1)}`;
    const dbMasked = database
      ? (database.length <= 3 ? `${database[0] || '*'}**` : `${database.slice(0, 2)}***${database.slice(-1)}`)
      : '';
    const querySuffix = search || '';
    return `${prefix}${auth ? '***@' : ''}${hostMasked}${port || ''}${dbMasked ? `/${dbMasked}` : '/'}${querySuffix}`;
  }

  const match = value.match(/^(jdbc:(?:mysql|postgresql):\/\/)([^/:]+)(:\d+\/)(.+)$/);
  if (!match) return '已配置连接地址';
  const [, prefix, host, portAndSlash, database] = match;
  const hostMasked = host.length <= 4 ? `${host[0] || '*'}***` : `${host.slice(0, 2)}***${host.slice(-1)}`;
  const dbMasked = database.length <= 3 ? `${database[0] || '*'}**` : `${database.slice(0, 2)}***${database.slice(-1)}`;
  return `${prefix}${hostMasked}${portAndSlash}${dbMasked}`;
}

function getDefaultQuery(type: DatabaseInstanceType, collectionName?: string): string {
  if (type === 'mysql') {
    return collectionName ? `SELECT * FROM \`${collectionName}\` LIMIT 50;` : 'SHOW TABLES;';
  }
  if (type === 'pgsql') {
    return collectionName ? `SELECT * FROM "${collectionName}" LIMIT 50;` : 'SELECT table_name FROM information_schema.tables WHERE table_schema = \'public\';';
  }
  if (type === 'mongo') {
    return JSON.stringify({
      collection: collectionName || 'collection_name',
      operation: 'find',
      filter: {},
      projection: { _id: 1 },
      sort: { _id: -1 },
      limit: 50,
    }, null, 2);
  }
  return collectionName ? `TYPE ${collectionName}` : 'SCAN 0 MATCH * COUNT 50';
}

const REDIS_DEBUG_COMMANDS = [
  { label: 'SCAN', query: 'SCAN 0 MATCH * COUNT 50' },
  { label: 'GET', query: 'GET key' },
  { label: 'HGETALL', query: 'HGETALL key' },
  { label: 'LRANGE', query: 'LRANGE key 0 49' },
  { label: 'SMEMBERS', query: 'SMEMBERS key' },
  { label: 'ZRANGE', query: 'ZRANGE key 0 49' },
  { label: 'TYPE', query: 'TYPE key' },
  { label: 'TTL', query: 'TTL key' },
  { label: 'EXISTS', query: 'EXISTS key' },
] as const;

function getQueryHint(type: DatabaseInstanceType): string {
  if (type === 'redis') {
    return '支持只读命令：GET / MGET / HGET / HGETALL / HMGET / HKEYS / HVALS / LRANGE / LINDEX / SMEMBERS / ZRANGE / ZSCORE / TYPE / TTL / EXISTS / STRLEN / GETRANGE / SCAN 等';
  }
  if (type === 'mongo') {
    return '支持只读 Mongo JSON 命令：find / aggregate / count / distinct';
  }
  return '当前仅允许执行只读 SQL：SELECT / SHOW / DESCRIBE / DESC / EXPLAIN / WITH';
}

function renderCellValue(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

function getApiErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error.trim()) {
    return data.error.trim();
  }
  return fallback;
}

async function readApiJson<T>(response: Response, fallback: string): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    if (!response.ok) {
      throw new Error(fallback);
    }
    throw new Error('接口返回格式异常，请稍后重试');
  }
}

function getStructurePanelSubtitle(
  instanceType: DatabaseInstanceType,
  selectedInfo: DatabaseCollectionInfo | null,
  selectedName: string | null
): string {
  if (!selectedName) {
    return instanceType === 'redis' ? '请选择一个 Redis Key' : '请选择一张表查看字段属性';
  }
  if (selectedInfo?.category === 'table') {
    return `当前表：${selectedInfo.name}`;
  }
  return instanceType === 'redis' ? `当前 Key：${selectedName}` : `当前对象：${selectedName}`;
}

function formatMetricAliases(aliases?: string[]): string {
  if (!aliases?.length) return '-';
  return aliases.join(' / ');
}

function inferFieldSemanticRole(
  column: NonNullable<DatabaseCollectionInfo['columns']>[number],
  metric?: DatabaseFieldMetricMapping
): Exclude<FieldSemanticFilter, 'all'> {
  const metricType = (metric?.metricType || '').toLowerCase();
  const calcMode = (metric?.calcMode || '').toLowerCase();
  const name = column.name.toLowerCase();

  if (metricType.includes('时间') || metricType.includes('time') || isDateLikeType(column.type)) {
    return 'time';
  }
  if (
    column.isPrimary
    || metricType.includes('标识')
    || metricType.includes('id')
    || /(^id$|_id$|uuid|code$)/i.test(name)
  ) {
    return 'identifier';
  }
  if (
    metricType.includes('度量')
    || metricType.includes('指标')
    || metricType.includes('metric')
    || calcMode.includes('求和')
    || calcMode.includes('平均')
    || calcMode.includes('计数')
    || calcMode.includes('count')
    || isNumericType(column.type)
  ) {
    return 'metric';
  }
  if (metricType.includes('维度') || metricType.includes('dimension') || isTextLikeType(column.type)) {
    return 'dimension';
  }
  return 'attribute';
}

function ColumnStructureCell({
  column,
}: {
  column: NonNullable<DatabaseCollectionInfo['columns']>[number];
}) {
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const show = (target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    const width = 220;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 12));
    const height = 96;
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight ? Math.max(8, rect.top - height - 6) : below;
    setPlace({ top, left });
  };

  return (
    <div
      className={styles.attrHover}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setPlace(null)}
    >
      <div className={styles.cellStack}>
        <div className={styles.cellLine}>默认值：{column.defaultValue ?? '-'}</div>
        <div className={styles.cellLine}>备注：{column.comment || '-'}</div>
      </div>
      {place && (
        <div className={styles.attrPopover} style={{ top: place.top, left: place.left }} role="tooltip">
          <div className={styles.cellLine}>可空：{column.nullable ? 'YES' : 'NO'}</div>
          <div className={styles.cellLine}>主键：{column.isPrimary ? 'YES' : '-'}</div>
          <div className={styles.cellLine}>附加：{column.extra || '-'}</div>
        </div>
      )}
    </div>
  );
}

function OpenTablesEditor({
  collections,
  draft,
  dirty,
  saving,
  onDraftChange,
  onClose,
  onSave,
}: {
  collections: DatabaseCollectionInfo[];
  draft: Set<string>;
  dirty: boolean;
  saving: boolean;
  onDraftChange: (next: Set<string>) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const dialogRef = useDialogFocus(true, onClose, saving);
  const titleId = useId();
  const [leftQuery, setLeftQuery] = useState('');
  const [rightQuery, setRightQuery] = useState('');
  const [leftPicked, setLeftPicked] = useState<Set<string>>(new Set());
  const [rightPicked, setRightPicked] = useState<Set<string>>(new Set());

  const matches = (name: string, query: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const closed = collections.filter((item) => !draft.has(item.name));
  const opened = collections.filter((item) => draft.has(item.name));
  const visibleClosed = closed.filter((item) => matches(item.name, leftQuery));
  const visibleOpened = opened.filter((item) => matches(item.name, rightQuery));

  const moveNames = (names: string[], toOpen: boolean) => {
    if (names.length === 0 || saving) return;
    const next = new Set(draft);
    names.forEach((name) => {
      if (toOpen) next.add(name);
      else next.delete(name);
    });
    onDraftChange(next);
    const setter = toOpen ? setLeftPicked : setRightPicked;
    setter((prev) => {
      const picked = new Set(prev);
      names.forEach((name) => picked.delete(name));
      return picked;
    });
  };

  const togglePick = (side: 'left' | 'right', name: string) => {
    const setter = side === 'left' ? setLeftPicked : setRightPicked;
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const renderColumn = (
    side: 'left' | 'right',
    title: string,
    hint: string,
    items: DatabaseCollectionInfo[],
    total: number,
    query: string,
    onQuery: (value: string) => void,
    picked: Set<string>,
  ) => (
    <section className={`${styles.transferColumn} ${side === 'right' ? styles.transferColumnOpen : ''}`}>
      <div className={styles.transferColumnHead}>
        <div className={styles.transferColumnHeadRow}>
          <strong>{title}</strong>
          <span>{query.trim() ? `${items.length}/${total}` : `${total}`}</span>
        </div>
        <input
          className={`form-input ${styles.transferSearch}`}
          value={query}
          placeholder="搜索表名"
          data-dialog-autofocus={side === 'left' ? true : undefined}
          onChange={(event) => onQuery(event.target.value)}
        />
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          disabled={saving || items.length === 0}
          onClick={() => moveNames(items.map((item) => item.name), side === 'left')}
        >
          {side === 'left'
            ? (query.trim() ? '加入当前结果' : '全部加入右侧')
            : (query.trim() ? '移出当前结果' : '全部移回左侧')}
        </button>
      </div>
      <div className={styles.transferList} role="listbox" aria-label={title} aria-multiselectable="true">
        {items.length === 0 ? (
          <div className={styles.transferEmpty}>{total === 0 ? hint : '没有匹配的表'}</div>
        ) : items.map((item) => {
          const active = picked.has(item.name);
          return (
            <button
              key={item.name}
              type="button"
              role="option"
              aria-selected={active}
              className={`${styles.transferItem} ${active ? styles.transferItemActive : ''}`}
              onClick={() => togglePick(side, item.name)}
              onDoubleClick={() => moveNames([item.name], side === 'left')}
            >
              <strong>{item.name}</strong>
              <span>{`${item.columns?.length || 0} 个字段`}</span>
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <div className={styles.transferOverlay} onClick={saving ? undefined : onClose}>
      <div
        ref={dialogRef}
        className={styles.transferDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.transferHeader}>
          <div>
            <strong id={titleId}>编辑开放表</strong>
            <span>左侧是未开放的表，右侧是已开放的表。保存后，DB API 与自然语言取数只能读取和写入右侧的表；右侧为空表示不限制。</span>
          </div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose} disabled={saving} aria-label="关闭">
            <Icons.X size={16} />
          </button>
        </div>
        <div className={styles.transferBody}>
          {renderColumn('left', '未开放', '全部表都已开放', visibleClosed, closed.length, leftQuery, setLeftQuery, leftPicked)}
          <div className={styles.transferMoves}>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={saving || leftPicked.size === 0}
              onClick={() => moveNames(Array.from(leftPicked), true)}
            >
              加入
              <Icons.ChevronRight size={14} />
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={saving || rightPicked.size === 0}
              onClick={() => moveNames(Array.from(rightPicked), false)}
            >
              <Icons.ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
              移出
            </button>
          </div>
          {renderColumn('right', '已开放', '还没有开放表', visibleOpened, opened.length, rightQuery, setRightQuery, rightPicked)}
        </div>
        <div className={styles.transferFooter}>
          <span>{draft.size === 0 ? '右侧为空：保存后不限制访问' : `已开放 ${draft.size} 张表`}</span>
          <div className={styles.transferFooterActions}>
            <button className="btn btn-secondary" type="button" onClick={onClose} disabled={saving}>取消</button>
            <button className="btn btn-primary" type="button" onClick={onSave} disabled={saving || !dirty}>
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DatabaseInstancesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // URL 约定：?edit=<id> 编辑面板、?detail=<id> 数据探查面板、?new=1 新建；选中/新建都 push，返回可回退
  const detailInstanceId = searchParams.get('detail');
  const editInstanceId = searchParams.get('edit');
  const isCreateParam = searchParams.get('new') === '1';
  const detailCollectionName = searchParams.get('collection');
  const [instances, setInstances] = useState<DatabaseInstanceSummary[]>([]);
  const [panelMode, setPanelMode] = useState<PanelMode>('overview');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detailInstance, setDetailInstance] = useState<DatabaseInstance | null>(null);
  const [draft, setDraft] = useState<EditableInstance>(createEmptyDraft);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [validationState, setValidationState] = useState<ValidationState>('idle');
  const [validationMessage, setValidationMessage] = useState(getDefaultValidationMessage('idle'));
  const [validatedSignature, setValidatedSignature] = useState<string | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaData, setSchemaData] = useState<DatabaseSchemaPayload | null>(null);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [isStructureCollapsed, setIsStructureCollapsed] = useState(false);
  /** 开放表编辑草稿：右侧列表保存后，DB API 与自然语言取数仅能访问这些表；为空 = 不限制 */
  const [enabledTablesDraft, setEnabledTablesDraft] = useState<Set<string>>(new Set());
  const [openTableEditor, setOpenTableEditor] = useState(false);
  const [savingEnabledTables, setSavingEnabledTables] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryResult, setQueryResult] = useState<DatabaseQueryPayload | null>(null);
  const [fieldSemanticFilter, setFieldSemanticFilter] = useState<FieldSemanticFilter>('all');
  const [mappedOnly, setMappedOnly] = useState(false);
  const [relatedOnly, setRelatedOnly] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  const [baselineSignature, setBaselineSignature] = useState(() => getDatabaseInstanceValidationSignature(sanitizeDatabaseInstanceInput(createEmptyDraft())));

  const activeInstance = useMemo(
    () => instances.find((item) => item.id === activeId) || null,
    [instances, activeId]
  );
  const activeDetail = useMemo(
    () => (detailInstance && detailInstance.id === activeId ? detailInstance : null),
    [detailInstance, activeId]
  );
  const engineCounts = useMemo(() => ({
    mysql: instances.filter((item) => item.type === 'mysql').length,
    pgsql: instances.filter((item) => item.type === 'pgsql').length,
    mongo: instances.filter((item) => item.type === 'mongo').length,
    redis: instances.filter((item) => item.type === 'redis').length,
  }), [instances]);
  const payload = useMemo<CreateDatabaseInstance>(() => {
    const base = sanitizeDatabaseInstanceInput({
      name: draft.name,
      type: draft.type,
      connectionUri: draft.connectionUri,
      username: draft.username,
      password: draft.password,
    });
    // 编辑已有实例：不携带 metricMappings（表单里没有该编辑项），避免后端 merge 用空对象覆盖存量映射
    if (panelMode === 'edit') {
      const { metricMappings: _mappings, ...rest } = base;
      void _mappings;
      return rest as CreateDatabaseInstance;
    }
    return base;
  }, [draft, panelMode]);
  const payloadSignature = useMemo(() => getDatabaseInstanceValidationSignature(payload), [payload]);
  const isDirty = payloadSignature !== baselineSignature;
  const isValidationFresh = validationState === 'success' && validatedSignature === payloadSignature;
  const selectedCollectionInfo = useMemo(
    () => schemaData?.collections.find((item) => item.name === selectedCollection) || null,
    [schemaData, selectedCollection]
  );
  const sanitizedMetricMappings = useMemo(
    () => getEffectiveDatabaseMetricMappings({
      metricMappings: activeDetail?.metricMappings,
      semanticModel: activeDetail?.semanticModel,
    }),
    [activeDetail]
  );
  const selectedSemanticDescription = useMemo(() => {
    if (!selectedCollection) return '';
    const fromSemanticModel = activeDetail?.semanticModel?.entities.find((entity) => entity.table === selectedCollection)?.description || '';
    const fromMetricMappings = sanitizedMetricMappings[selectedCollection]?.description || '';
    return fromSemanticModel || fromMetricMappings;
  }, [activeDetail?.semanticModel?.entities, sanitizedMetricMappings, selectedCollection]);
  const selectedMetricMappings = useMemo(
    () => (selectedCollection ? sanitizedMetricMappings[selectedCollection]?.fields || {} : {}),
    [sanitizedMetricMappings, selectedCollection]
  );
  const selectedMetricCount = useMemo(
    () => Object.keys(selectedMetricMappings).length,
    [selectedMetricMappings]
  );
  const selectedMetricTotal = selectedCollectionInfo?.columns?.length || 0;
  const filteredColumns = useMemo(() => {
    const columns = selectedCollectionInfo?.columns || [];
    return columns.filter((column) => {
      const metric = selectedMetricMappings[column.name];
      const semanticRole = inferFieldSemanticRole(column, metric);

      if (fieldSemanticFilter !== 'all' && semanticRole !== fieldSemanticFilter) {
        return false;
      }
      if (mappedOnly && !metric) {
        return false;
      }
      if (relatedOnly && !column.referencesTable) {
        return false;
      }
      return true;
    });
  }, [fieldSemanticFilter, mappedOnly, relatedOnly, selectedCollectionInfo?.columns, selectedMetricMappings]);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  }, []);

  const syncDetailState = useCallback((detail: DatabaseInstance | null) => {
    setDetailInstance(detail);
  }, []);

  // 开放表勾选草稿跟随详情数据（切实例/保存回填时重置）
  useEffect(() => {
    setEnabledTablesDraft(new Set(activeDetail?.enabledTables ?? []));
  }, [activeDetail?.id, activeDetail?.enabledTables]);

  const resetExplorerState = useCallback(() => {
    setSchemaData(null);
    setSelectedCollection(null);
    setFieldSemanticFilter('all');
    setMappedOnly(false);
    setRelatedOnly(false);
    setQueryResult(null);
    setQueryText('');
  }, []);

  const resetEditorState = useCallback((mode: PanelMode, instance?: DatabaseInstance | null) => {
    const nextDraft = instance ? toEditableInstance(instance) : createEmptyDraft();
    setPanelMode(mode);
    setActiveId(instance?.id || null);
    syncDetailState(instance || null);
    setDraft(nextDraft);
    setBaselineSignature(getDatabaseInstanceValidationSignature(sanitizeDatabaseInstanceInput(nextDraft)));
    setValidationState('idle');
    setValidationMessage(getDefaultValidationMessage('idle'));
    setValidatedSignature(null);
    resetExplorerState();
  }, [resetExplorerState, syncDetailState]);

  const fetchInstances = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/database-instances');
      if (!res.ok) {
        throw new Error('获取数据库实例失败');
      }
      const data = await res.json() as DatabaseInstanceSummary[];
      setInstances(data);
      return data;
    } catch (error) {
      showToast(error instanceof Error ? error.message : '获取数据库实例失败', 'error');
      return null;
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const data = await fetchInstances();
      if (!data || cancelled) return;

      if (isCreateParam) {
        resetEditorState('create');
        return;
      }

      const targetId = editInstanceId || detailInstanceId;
      if (!targetId) {
        resetEditorState('overview');
        return;
      }

      const matched = data.find((item) => item.id === targetId);
      if (!matched) {
        resetEditorState('overview');
        showToast('目标数据库实例不存在', 'error');
        return;
      }

      setActiveId(targetId);
      setDetailLoading(true);
      try {
        const res = await fetch(`/api/database-instances/${targetId}`);
        if (!res.ok) throw new Error('读取详情失败');
        const detail = await res.json() as DatabaseInstance;
        if (!cancelled) {
          resetEditorState(editInstanceId ? 'edit' : 'detail', detail);
        }
      } catch {
        if (!cancelled) {
          showToast('获取数据库实例详情失败', 'error');
          resetEditorState('overview');
        }
      } finally {
        if (!cancelled) {
          setDetailLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [detailInstanceId, editInstanceId, fetchInstances, isCreateParam, resetEditorState, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!validatedSignature) return;
    if (validatedSignature === payloadSignature) return;
    setValidationMessage('连接信息已变更，请重新验证后再保存。');
  }, [payloadSignature, validatedSignature]);

  const updateDraft = <K extends keyof EditableInstance>(key: K, value: EditableInstance[K]) => {
    setDraft((prev) => ({
      ...prev,
      [key]: value,
      ...(key === 'type'
        ? {
            connectionUri: '',
            username: '',
            password: '',
          } : {}),
      ...(prev.type === 'mongo' || value === 'mongo'
        ? {
            username: '',
            password: '',
          }
        : {}),
    }));
  };

  const validateDraft = useCallback(
    (): string | null => validateDatabaseInstanceInput(payload, { allowBlankConnectionUri: panelMode === 'edit' }),
    [panelMode, payload]
  );

  const applyCreateNew = useCallback(() => {
    resetEditorState('create');
  }, [resetEditorState]);

  const handleTestConnection = async () => {
    const validationError = validateDraft();
    if (validationError) {
      setValidationState('error');
      setValidationMessage(validationError);
      showToast(validationError, 'error');
      return;
    }

    setTesting(true);
    try {
      const res = await fetch('/api/database-instances/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 编辑已有实例时带上 id：密码留空表示沿用原凭据，由后端用存储凭据完成验证
        body: JSON.stringify(activeId ? { ...payload, id: activeId } : payload),
      });
      const data = await readApiJson<{ error?: string; message?: string; signature?: string }>(res, '连接验证失败');
      if (!res.ok) {
        setValidationState('error');
        const message = getApiErrorMessage(data, '连接验证失败');
        setValidationMessage(message);
        setValidatedSignature(data.signature || payloadSignature);
        throw new Error(message);
      }
      setValidationState('success');
      setValidationMessage(data.message || getDefaultValidationMessage('success'));
      setValidatedSignature(data.signature || payloadSignature);
      showToast(data.message || '连接验证通过');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '连接验证失败', 'error');
    } finally {
      setTesting(false);
    }
  };

  const savedEnabledTables = useMemo(() => new Set(activeDetail?.enabledTables ?? []), [activeDetail]);
  const enabledTablesDirty = useMemo(() => savedEnabledTables.size !== enabledTablesDraft.size || Array.from(enabledTablesDraft).some((name) => !savedEnabledTables.has(name)), [savedEnabledTables, enabledTablesDraft]);
  const openedCollections = useMemo(
    () => schemaData?.collections.filter((item) => savedEnabledTables.has(item.name)) ?? [],
    [schemaData, savedEnabledTables],
  );

  const closeEnabledTablesEditor = useCallback(() => {
    if (savingEnabledTables) return;
    setEnabledTablesDraft(new Set(activeDetail?.enabledTables ?? []));
    setOpenTableEditor(false);
  }, [activeDetail?.enabledTables, savingEnabledTables]);

  /** 保存开放表白名单：从「不限制」进入白名单模式时二次确认，避免误选锁死其余表 */
  const saveEnabledTables = async () => {
    if (!activeDetail || savingEnabledTables) return;
    if (savedEnabledTables.size === 0 && enabledTablesDraft.size > 0) {
      const confirmed = await confirm({
        title: '启用开放表白名单',
        message: `激活后将只允许 DB API 与自然语言取数访问右侧的 ${enabledTablesDraft.size} 张表，未开放的表将不可读取和写入。继续？`,
        confirmText: '启用并保存',
      });
      if (!confirmed) return;
    }
    setSavingEnabledTables(true);
    try {
      const res = await fetch(`/api/database-instances/${activeDetail.id}/enabled-tables`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tables: Array.from(enabledTablesDraft) }),
      });
      const detail = await readApiJson<DatabaseInstance & { error?: string }>(res, '保存开放表失败');
      if (!res.ok) throw new Error(getApiErrorMessage(detail, '保存开放表失败'));
      syncDetailState(detail);
      setInstances((prev) => prev.map((item) => (item.id === detail.id ? { ...item, enabledTables: detail.enabledTables } : item)));
      setOpenTableEditor(false);
      showToast(enabledTablesDraft.size ? `已保存：开放 ${enabledTablesDraft.size} 张表` : '已保存：未配置开放表（不限制）');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存开放表失败', 'error');
    } finally {
      setSavingEnabledTables(false);
    }
  };

  const loadSchema = useCallback(async (instanceId: string) => {    try {
      setSchemaLoading(true);
      const res = await fetch(`/api/database-instances/${instanceId}/schema`);
      const data = await readApiJson<DatabaseSchemaPayload & { error?: string }>(res, '读取数据库结构失败');
      if (!res.ok) {
        throw new Error(getApiErrorMessage(data, '读取数据库结构失败'));
      }
      setSchemaData(data);
      const preferredCollection = detailCollectionName && data.collections.some((item) => item.name === detailCollectionName)
        ? detailCollectionName
        : null;
      const firstCollection = preferredCollection || data.collections?.[0]?.name || null;
      setSelectedCollection(firstCollection);
      setQueryResult(null);
      if (activeInstance) {
        setQueryText(getDefaultQuery(activeInstance.type, firstCollection || undefined));
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : '读取数据库结构失败', 'error');
      setSchemaData(null);
      setSelectedCollection(null);
    } finally {
      setSchemaLoading(false);
    }
  }, [activeInstance, detailCollectionName, showToast]);

  useEffect(() => {
    if (!activeId || !panelMode || panelMode === 'overview' || panelMode === 'create') return;
    if (activeDetail) return;
    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch(`/api/database-instances/${activeId}`);
        if (!res.ok) throw new Error('读取详情失败');
        const detail = await res.json() as DatabaseInstance;
        if (!cancelled) {
          syncDetailState(detail);
        }
      } catch {
        if (!cancelled) {
          showToast('获取数据库实例详情失败', 'error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeDetail, activeId, panelMode, showToast, syncDetailState]);

  useEffect(() => {
    if (panelMode !== 'detail' || !activeId || !activeInstance) return;
    if (activeInstance.type === 'redis') {
      setSchemaData(null);
      setSelectedCollection(null);
      setQueryResult(null);
      setQueryText(getDefaultQuery(activeInstance.type));
      return;
    }
    void loadSchema(activeId);
  }, [panelMode, activeId, activeInstance, loadSchema]);

  useEffect(() => {
    setOpenTableEditor(false);
  }, [activeId, panelMode]);

  useEffect(() => {
    if (panelMode !== 'detail' || !schemaData || !activeInstance || activeInstance.type === 'redis') return;
    if (selectedCollection && savedEnabledTables.has(selectedCollection)) return;
    const preferred = detailCollectionName && savedEnabledTables.has(detailCollectionName)
      ? detailCollectionName
      : schemaData.collections.find((item) => savedEnabledTables.has(item.name))?.name ?? null;
    if (preferred === selectedCollection) return;
    setSelectedCollection(preferred);
    setQueryText(getDefaultQuery(activeInstance.type, preferred ?? undefined));
    setQueryResult(null);
  }, [activeInstance, detailCollectionName, panelMode, savedEnabledTables, schemaData, selectedCollection]);

  const unsavedGuard = useUnsavedChangesGuard({
    enabled: panelMode === 'create' || panelMode === 'edit',
    isDirty,
    onSave: () => saveCurrent(),
  });
  const { releaseHistory } = unsavedGuard;

  const saveCurrent = useCallback(async (): Promise<boolean> => {
    const validationError = validateDraft();
    if (validationError) {
      showToast(validationError, 'error');
      return false;
    }
    if (!isValidationFresh) {
      const nextMessage = validatedSignature && validatedSignature !== payloadSignature
        ? '连接信息已变更，请重新验证后再保存。'
        : '请先验证连接，确认实例可用后再保存。';
      setValidationState('idle');
      setValidationMessage(nextMessage);
      showToast(nextMessage, 'error');
      return false;
    }

    setSaving(true);
    try {
      const res = await fetch(activeId ? `/api/database-instances/${activeId}` : '/api/database-instances', {
        method: activeId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readApiJson<{ id?: string; error?: string }>(res, '保存数据库实例失败');
      if (!res.ok) {
        throw new Error(getApiErrorMessage(data, '保存数据库实例失败'));
      }

      await releaseHistory();
      const instancesData = await fetchInstances();
      if (instancesData) {
        if (activeId) {
          resetEditorState('edit', data as DatabaseInstance);
        } else {
          // 新建保存后面板回到概览，历史条目同步对齐（?new=1 → 无参数）
          router.replace('/database-instances');
          resetEditorState('overview');
        }
      }
      showToast(activeId ? '数据库实例已更新' : '数据库实例已创建');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存数据库实例失败', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeId, fetchInstances, isValidationFresh, payload, payloadSignature, releaseHistory, resetEditorState, router, showToast, validateDraft, validatedSignature]);

  const handleSave = useCallback(() => {
    void saveCurrent();
  }, [saveCurrent]);



  const handleCreateNew = useCallback(() => {
    unsavedGuard.confirmAction(() => {
      applyCreateNew();
      router.push('/database-instances?new=1');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyCreateNew, unsavedGuard]);

  const handleSelectInstance = useCallback((instance: DatabaseInstanceSummary) => {
    unsavedGuard.confirmAction(() => {
      // push 留历史记录，返回可回到上一个实例/概览；加载由 URL 导航 effect 统一处理
      router.push(`/database-instances?edit=${instance.id}`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsavedGuard]);

  const handleDelete = async () => {
    if (!activeId) return;
    if (!(await confirm({ message: '确认删除当前数据库实例吗？删除后引用它的接口与任务将无法运行。', danger: true, confirmText: '删除' }))) return;

    try {
      const res = await fetch(`/api/database-instances/${activeId}`, { method: 'DELETE' });
      const data = await readApiJson<{ error?: string }>(res, '删除数据库实例失败');
      if (!res.ok) {
        throw new Error(getApiErrorMessage(data, '删除数据库实例失败'));
      }
      await fetchInstances();
      router.replace('/database-instances');
      resetEditorState('overview');
      showToast('数据库实例已删除');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除数据库实例失败', 'error');
    }
  };

  const handleOpenDetail = () => {
    if (!activeInstance) return;
    // push 留历史记录，返回可回到编辑面板；加载由 URL 导航 effect 统一处理
    router.push(`/database-instances?detail=${activeInstance.id}`);
  };

  const handleRunQuery = async () => {
    if (!activeId) return;
    if (!queryText.trim()) {
      showToast('请输入查询语句', 'error');
      return;
    }

    setQueryLoading(true);
    try {
      const res = await fetch(`/api/database-instances/${activeId}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: queryText }),
      });
      const data = await readApiJson<DatabaseQueryPayload & { error?: string }>(res, '执行查询失败');
        if (!res.ok) {
          throw new Error(getApiErrorMessage(data, '执行查询失败'));
        }
        setQueryResult(data);
        showToast('查询执行完成');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '执行查询失败', 'error');
      setQueryResult(null);
    } finally {
      setQueryLoading(false);
    }
  };

  const validationBadgeClass = isValidationFresh
    ? `${styles.statusBadge} ${styles.success}`
    : (validationState === 'error' && validatedSignature === payloadSignature
      ? `${styles.statusBadge} ${styles.error}`
      : `${styles.statusBadge} ${styles.pending}`);

  return (
    <div className={styles.workspace}>
      <aside className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarEyebrow}>
            <Icons.Database size={14} /> Data Studio
          </div>
          <div className={styles.sidebarTitle}>
            <div className={styles.sidebarTitleText}>
              <strong>数据库实例</strong>
              <span>统一管理 MySQL / PostgreSQL / MongoDB / Redis 实例，先验证连接，再浏览结构与查询数据。</span>
            </div>
            <button className="btn btn-primary btn-icon" onClick={handleCreateNew} title="新增数据库实例">
              <Icons.Plus size={18} />
            </button>
          </div>
          <div className={styles.engineSummary}>
            <div className={styles.engineTotal}>{instances.length} 个实例</div>
            <div className={styles.engineGrid}>
              <span className={`${styles.engineChip} ${styles.mysql} ${engineCounts.mysql === 0 ? styles.engineChipEmpty : ''}`}>
                MySQL
                <strong>{engineCounts.mysql}</strong>
              </span>
              <span className={`${styles.engineChip} ${styles.pgsql} ${engineCounts.pgsql === 0 ? styles.engineChipEmpty : ''}`}>
                PgSQL
                <strong>{engineCounts.pgsql}</strong>
              </span>
              <span className={`${styles.engineChip} ${styles.mongo} ${engineCounts.mongo === 0 ? styles.engineChipEmpty : ''}`}>
                Mongo
                <strong>{engineCounts.mongo}</strong>
              </span>
              <span className={`${styles.engineChip} ${styles.redis} ${engineCounts.redis === 0 ? styles.engineChipEmpty : ''}`}>
                Redis
                <strong>{engineCounts.redis}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className={styles.profileList}>
          {loading ? (
            <div className={styles.emptyState}>
              <Icons.Activity size={36} />
              <strong>正在读取数据库实例</strong>
              <span>请稍候，马上完成。</span>
            </div>
          ) : instances.length === 0 ? (
            <div className={styles.emptyState}>
              <Icons.Database size={40} />
              <strong>先添加第一个数据库实例</strong>
              <span>保存后即可查看表结构、预览数据，并在页面内执行只读查询。</span>
            </div>
          ) : (
            instances.map((instance) => (
              <button
                key={instance.id}
                type="button"
                className={`${styles.instanceCard} ${panelMode === 'edit' && activeId === instance.id ? styles.active : ''}`}
                onClick={() => handleSelectInstance(instance)}
              >
                <div className={styles.instanceTypeRow}>
                  <span className={`${styles.typeBadge} ${styles[instance.type]}`}>{instance.type.toUpperCase()}</span>
                </div>
                <div className={styles.instanceName}>{instance.name}</div>
                <div className={styles.instanceUri}>{instance.connectionUriDisplay || maskConnectionUri(instance.connectionUri, instance.type)}</div>
              </button>
            ))
          )}
        </div>
      </aside>

      <section className={styles.main}>
        {panelMode === 'overview' && (
          <div className={styles.hero}>
            <div>
              <div className={styles.heroTitle}>数据库实例</div>
              <div className={styles.heroDesc}>
                配置并验证连接，浏览表结构、预览数据或执行只读查询。
              </div>
              <div className={styles.heroMeta}>
                <span className={styles.softBadge}><Icons.Check size={12} /> 保存前强制连接验证</span>
                <span className={styles.softBadge}><Icons.Layers size={12} /> 支持结构浏览与数据预览</span>
                <span className={styles.softBadge}><Icons.Code size={12} /> 支持页内只读查询</span>
              </div>
            </div>
            <div className={styles.statGrid}>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>实例总数</div>
                <div className={styles.statValue}>{instances.length}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>MySQL</div>
                <div className={styles.statValue}>{engineCounts.mysql}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>PostgreSQL</div>
                <div className={styles.statValue}>{engineCounts.pgsql}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>MongoDB</div>
                <div className={styles.statValue}>{engineCounts.mongo}</div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statLabel}>Redis</div>
                <div className={styles.statValue}>{engineCounts.redis}</div>
              </div>
            </div>
          </div>
        )}

        <div className={styles.panel}>
          {panelMode === 'overview' ? (
            <>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitle}>
                  <strong>实例总览</strong>
                  <span>选择左侧实例查看详情，或添加新的数据源。</span>
                </div>
              </div>

              <div className={styles.panelBody}>
                <div className={styles.overviewGrid}>
                  <div className={styles.overviewCard}>
                    <div className={styles.overviewLabel}>推荐顺序</div>
                    <div className={styles.overviewValue}>新增实例 → 验证连接 → 浏览结构 → 执行查询</div>
                    <div className={styles.inlineHint}>连接验证通过后才允许保存，避免把失效连接写进系统。</div>
                  </div>
                  <div className={styles.overviewCard}>
                    <div className={styles.overviewLabel}>支持连接示例</div>
                    <div className={styles.inlineHint}>
                      MySQL：{getConnectionPlaceholder('mysql')}
                      <br />
                      PgSQL：{getConnectionPlaceholder('pgsql')}
                      <br />
                      Mongo：{getConnectionPlaceholder('mongo')}
                      <br />
                      Redis：{getConnectionPlaceholder('redis')}
                    </div>
                  </div>
                  <div className={styles.overviewCard}>
                    <div className={styles.overviewLabel}>查询约束</div>
                    <div className={styles.inlineHint}>
                      SQL / Mongo 仅支持只读查询，Redis 仅支持只读命令，适合日常排查与数据核对。
                    </div>
                  </div>
                </div>

                <div className={styles.footerMainActions}>
                  <button className="btn btn-primary" type="button" onClick={handleCreateNew}>
                    <Icons.Plus size={16} /> 新建数据库实例
                  </button>
                </div>
              </div>
            </>
          ) : panelMode === 'detail' && activeInstance ? (
            <>
              <div className={styles.panelHeader}>
                  <div className={styles.panelTitle}>
                    <strong>实例详情</strong>
                    <span>查看结构对象并直接执行只读查询，适合日常联调、排障和结果核对。</span>
                  </div>
                <div className={styles.badgeRow}>
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => unsavedGuard.confirmAction(() => router.push(`/database-instances?edit=${activeInstance.id}`))}>
                    <Icons.ChevronRight size={14} /> 返回编辑
                  </button>
                  <span className={`${styles.typeBadge} ${styles[activeInstance.type]}`}>{activeInstance.type.toUpperCase()}</span>
                </div>
              </div>

              <div className={styles.detailHero}>
                  <div className={styles.detailMetaCard}>
                    <div className={styles.overviewLabel}>实例名称</div>
                    <div className={styles.detailPrimary}>{activeInstance.name}</div>
                    <div className={styles.inlineHint}>用于页面内浏览结构和执行只读查询。</div>
                  </div>
                <div className={styles.detailMetaCard}>
                  <div className={styles.overviewLabel}>连接信息</div>
                  <div className={styles.detailPrimaryMono}>{activeInstance.connectionUriDisplay || maskConnectionUri(activeInstance.connectionUri, activeInstance.type)}</div>
                  <div className={styles.inlineHint}>口令已脱敏展示，编辑时仍可修改原始值。</div>
                </div>
                <div className={styles.detailMetaCard}>
                  <div className={styles.overviewLabel}>{activeInstance.type === 'redis' ? '命令调试' : '已选对象'}</div>
                  <div className={styles.detailPrimary}>{activeInstance.type === 'redis' ? '只读查询' : (selectedCollection || '待选择')}</div>
                  <div className={styles.inlineHint}>{activeInstance.type === 'redis' ? '在下方控制台执行 GET、SCAN、HGETALL 等只读命令，结果会显示在命令下方。' : '从左侧选择一张表查看字段属性和样例数据。'}</div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitle}>
                  <strong>{panelMode === 'edit' ? '编辑数据库实例' : '新建数据库实例'}</strong>
                  <span>沿用现有 Studio 风格工作台，连接信息变更后需要重新验证才能保存。</span>
                </div>
                <div className={styles.badgeRow}>
                  <span className={styles.softBadge}>{draft.type.toUpperCase()}</span>
                </div>
              </div>

              <div className={styles.panelBody}>
                {detailLoading ? (
                  <div className={styles.emptyState} style={{ padding: '120px 0' }}>
                    <Icons.Activity size={32} className="spin" />
                    <span style={{ marginTop: 16 }}>正在读取数据库实例详情...</span>
                  </div>
                ) : (
                  <>
                    <div className={styles.formGrid}>
                  <label className={styles.formSpan2}>
                    <div className="form-label">实例名称</div>
                    <input
                      className="form-input"
                      value={draft.name}
                      placeholder="例如：本地 MySQL / 客服中心 PgSQL / 本地 Redis"
                      onChange={(e) => updateDraft('name', e.target.value)}
                    />
                  </label>

                  <div className={styles.formSpan2}>
                    <div className="form-label">实例类型</div>
                    <div className={styles.segmented}>
                      {([
                        ['mysql', 'MySQL'],
                        ['pgsql', 'PostgreSQL'],
                        ['mongo', 'MongoDB'],
                        ['redis', 'Redis'],
                      ] as Array<[DatabaseInstanceType, string]>).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={draft.type === value ? styles.active : ''}
                          onClick={() => updateDraft('type', value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className={styles.formSpan2}>
                    <div className="form-label">连接地址</div>
                    <input
                      className="form-input"
                      value={draft.connectionUri}
                      placeholder={getConnectionPlaceholder(draft.type)}
                      onChange={(e) => updateDraft('connectionUri', e.target.value)}
                    />
                    <div className={styles.inlineHint} style={{ marginTop: 8 }}>
                      {panelMode === 'edit' && draft.type === 'mongo'
                        ? '口令已打码展示；未修改连接地址直接保存时，沿用存储的原地址与口令。'
                        : getConnectionExample(draft.type)}
                    </div>
                  </label>

                  {draft.type === 'mongo' && (
                    <div className={styles.formSpan2}>
                      <div className="form-label">认证方式</div>
                      <div className={styles.inlineHint}>
                        Mongo 账号密码请直接写在连接地址中，不再单独填写用户名和密码。
                      </div>
                    </div>
                  )}

                  {draft.type !== 'redis' && draft.type !== 'mongo' && (
                    <>
                      <label>
                        <div className="form-label">用户名</div>
                        <input
                          className="form-input"
                          value={draft.username}
                          placeholder="root"
                          onChange={(e) => updateDraft('username', e.target.value)}
                        />
                      </label>
                      <label>
                        <div className="form-label">密码</div>
                        <input
                          className="form-input"
                          type="password"
                          value={draft.password}
                          placeholder="留空表示不修改密码"
                          onChange={(e) => updateDraft('password', e.target.value)}
                        />
                      </label>
                    </>
                  )}

                  {draft.type === 'redis' && (
                    <label className={styles.formSpan2}>
                      <div className="form-label">Redis 密码（可选）</div>
                      <input
                        className="form-input"
                        type="password"
                        value={draft.password}
                        placeholder="留空表示不修改密码，无鉴权可留空"
                        onChange={(e) => updateDraft('password', e.target.value)}
                      />
                    </label>
                  )}
                </div>

                <div className={styles.validationCard}>
                  <div className={styles.sectionTitle}>
                    <div>
                      <strong>连接验证</strong>
                      <span>新增或修改连接信息后，需要重新验证通过才能保存。</span>
                    </div>
                    <span className={validationBadgeClass}>
                      {isValidationFresh
                        ? '已通过'
                        : (validationState === 'error' && validatedSignature === payloadSignature ? '未通过' : '待验证')}
                    </span>
                  </div>
                  <div className={styles.validationBox}>
                    <div className={styles.validationMessage}>{validationMessage}</div>
                    <button className="btn btn-secondary" type="button" onClick={handleTestConnection} disabled={testing}>
                      <Icons.Activity size={16} />
                      {testing ? '验证中...' : '测试连接'}
                    </button>
                  </div>
                </div>

                <div className={styles.footerActions}>
                  <div className={styles.footerMainActions}>
                    <button className="btn btn-primary" type="button" onClick={handleSave} disabled={saving || testing || !isValidationFresh}>
                      <Icons.Check size={16} />
                      {saving ? '保存中...' : (panelMode === 'edit' ? '保存' : '创建实例')}
                    </button>
                    <button className="btn btn-secondary" type="button" onClick={() => unsavedGuard.confirmAction(() => resetEditorState('overview'))}>
                      <Icons.ChevronRight size={16} /> 返回总览
                    </button>
                    {panelMode === 'edit' && activeId && (
                      <button className="btn btn-secondary" type="button" onClick={handleOpenDetail}>
                        <Icons.Database size={16} /> 实例详情
                      </button>
                    )}
                  </div>

                  {panelMode === 'edit' && activeId && (
                    <button className="btn btn-danger-ghost" type="button" onClick={handleDelete}>
                      <Icons.Trash size={16} /> 删除当前实例
                    </button>
                  )}
                </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {panelMode === 'detail' && activeInstance && (
          <div className={activeInstance.type === 'redis' ? styles.consoleOnly : styles.explorerGrid}>
            {activeInstance.type !== 'redis' && (
              <div className={styles.panel}>
                <div className={`${styles.panelHeader} ${styles.schemaPanelHeader}`}>
                  <div className={styles.panelTitle}>
                    <strong>结构浏览</strong>
                    <span>
                      {savedEnabledTables.size === 0
                        ? '未配置开放表，访问不限制'
                        : `已开放 ${savedEnabledTables.size}/${schemaData?.collections.length || 0}`}
                    </span>
                  </div>
                  <div className={styles.panelHeaderActions}>
                    {schemaData && schemaData.collections.length > 0 && (
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        onClick={() => {
                          setEnabledTablesDraft(new Set(savedEnabledTables));
                          setOpenTableEditor(true);
                        }}
                      >
                        编辑开放表
                      </button>
                    )}
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => void loadSchema(activeInstance.id)} disabled={schemaLoading}>
                      <Icons.Refresh size={14} /> {schemaLoading ? '刷新中...' : '刷新结构'}
                    </button>
                  </div>
                </div>
                <div className={`${styles.panelBody} ${styles.schemaBody}`}>
                  {schemaLoading ? (
                    <div className={styles.inlineHint}>正在读取结构信息...</div>
                  ) : !schemaData || schemaData.collections.length === 0 ? (
                    <div className={styles.emptyStateCompact}>
                      <strong>还没有读取到结构数据</strong>
                      <span>请确认实例内已有表，并尝试刷新结构。</span>
                    </div>
                  ) : openedCollections.length === 0 ? (
                    <div className={styles.emptyStateCompact}>
                      <strong>还没有开放表</strong>
                      <span>当前未指定开放表，DB API 与自然语言取数不限制访问。点击「编辑开放表」选择要开放的表后，这里只展示已开放的表。</span>
                    </div>
                  ) : (
                    <>
                      <div className={styles.inlineHint}>
                        以下为已开放的表。DB API 与自然语言取数仅能读取/写入这些表。
                      </div>
                      <div className={styles.collectionList}>
                        {openedCollections.map((collection: DatabaseCollectionInfo) => (
                          <button
                            key={collection.name}
                            type="button"
                            className={`${styles.collectionItem} ${selectedCollection === collection.name ? styles.selected : ''}`}
                            onClick={() => {
                              setSelectedCollection(collection.name);
                              setIsStructureCollapsed(false);
                              setQueryText(getDefaultQuery(activeInstance.type, collection.name));
                              setQueryResult(null);
                            }}
                          >
                            <div className={styles.collectionName}>{collection.name}</div>
                            <div className={styles.collectionDetail}>{`${collection.columns?.length || 0} 个字段`}</div>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className={styles.consoleStack}>
              <div className={styles.consoleScroll}>
              {activeInstance.type !== 'redis' && (
                <div className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <div className={styles.panelTitle}>
                      <strong>表结构属性</strong>
                      <span>{`${getStructurePanelSubtitle(activeInstance.type, selectedCollectionInfo, selectedCollection)}${selectedMetricTotal ? ` · 已映射 ${selectedMetricCount}/${selectedMetricTotal} 个字段` : ''}${selectedSemanticDescription ? ` · 表说明：${selectedSemanticDescription}` : ''}`}</span>
                    </div>
                    <div className={styles.panelHeaderActions}>
                      {selectedCollectionInfo?.category === 'table' && selectedMetricTotal > 0 && (
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          onClick={() => {
                            if (!activeInstance || !selectedCollectionInfo) return;
                            const nextHref = `/database-instances/metrics?instanceId=${activeInstance.id}&collection=${encodeURIComponent(selectedCollectionInfo.name)}`;
                            unsavedGuard.confirmNavigation(nextHref, () => {
                              router.push(nextHref);
                            });
                          }}
                        >
                          <Icons.Activity size={14} /> 语义配置
                        </button>
                      )}
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        onClick={() => setIsStructureCollapsed((prev) => !prev)}
                        aria-expanded={!isStructureCollapsed}
                      >
                        <Icons.ChevronRight
                          size={14}
                          style={{ transform: isStructureCollapsed ? 'rotate(90deg)' : 'rotate(-90deg)' }}
                        />
                        {isStructureCollapsed ? '展开' : '折叠'}
                      </button>
                    </div>
                  </div>
                  {!isStructureCollapsed && (
                    <div className={styles.panelBody}>
                      {selectedSemanticDescription && (
                        <div className={styles.inlineNotice} style={{ marginBottom: 14 }}>
                          <div className={styles.inlineNoticeTitle}>
                            <Icons.Sparkles size={16} />
                            当前表语义说明
                          </div>
                          <div className={styles.inlineNoticeText}>
                            {selectedSemanticDescription}
                          </div>
                        </div>
                      )}
                      {selectedCollectionInfo?.category === 'table' && selectedCollectionInfo.columns && selectedCollectionInfo.columns.length > 0 ? (
                        <>
                          <div className={styles.structureFilterBar}>
                            <label className={styles.structureFilterGroup}>
                              <span>语义筛选</span>
                              <FormSelect
                                className="form-select"
                                value={fieldSemanticFilter}
                                onChange={(event) => setFieldSemanticFilter(event.target.value as FieldSemanticFilter)}
                              >
                                <option value="all">全部字段</option>
                                <option value="metric">度量</option>
                                <option value="dimension">维度</option>
                                <option value="time">时间</option>
                                <option value="identifier">标识</option>
                                <option value="attribute">属性</option>
                              </FormSelect>
                            </label>
                            <label className={styles.structureToggle}>
                              <input
                                type="checkbox"
                                checked={mappedOnly}
                                onChange={(event) => setMappedOnly(event.target.checked)}
                              />
                              <span>只看已映射字段</span>
                            </label>
                            <label className={styles.structureToggle}>
                              <input
                                type="checkbox"
                                checked={relatedOnly}
                                onChange={(event) => setRelatedOnly(event.target.checked)}
                              />
                              <span>只看有关联字段</span>
                            </label>
                            <div className={styles.structureFilterMeta}>
                              当前展示 {filteredColumns.length} / {selectedCollectionInfo.columns.length} 个字段
                            </div>
                          </div>

                          <div className={styles.tableShell}>
                          <table className={styles.dataTable}>
                            <thead>
                              <tr>
                                <th>字段名</th>
                                <th>类型</th>
                                <th>结构属性</th>
                                <th>目录关系</th>
                                <th>语义映射</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredColumns.map((column) => {
                                const metric = selectedMetricMappings[column.name];
                                const relationText = column.referencesTable
                                  ? `${column.referencesTable}.${column.referencesColumn || 'id'}`
                                  : '无外键关联';
                                const semanticRole = inferFieldSemanticRole(column, metric);

                                return (
                                  <tr key={column.name}>
                                    <td><pre>{column.name}</pre></td>
                                    <td><pre>{column.type}</pre></td>
                                    <td>
                                      <ColumnStructureCell column={column} />
                                    </td>
                                    <td>
                                      <div className={styles.cellStack}>
                                        <div className={styles.cellLine}>关系：{relationText}</div>
                                        <div className={styles.cellLine}>实体：{selectedCollectionInfo.name}</div>
                                      </div>
                                    </td>
                                    <td>
                                      {metric ? (
                                        <div className={styles.cellStack}>
                                          <div className={styles.cellLine}>角色：{semanticRole}</div>
                                          <div className={styles.cellLine}>业务名：{metric.metricName || '-'}</div>
                                          <div className={styles.cellLine}>别名：{formatMetricAliases(metric.aliases)}</div>
                                          <div className={styles.cellLine}>类型：{metric.metricType || '-'}</div>
                                          <div className={styles.cellLine}>计算：{metric.calcMode || '-'}</div>
                                          <div className={styles.cellLine}>NER：{metric.enableForNer ? '启用' : '关闭'}</div>
                                          <div className={styles.cellLine}>描述：{metric.description || '-'}</div>
                                        </div>
                                      ) : (
                                        <div className={styles.cellStack}>
                                          <div className={styles.cellLine}>角色：{semanticRole}</div>
                                          <div className={styles.cellMuted}>未配置语义映射</div>
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          </div>
                          {filteredColumns.length === 0 ? (
                            <div className={styles.inlineHint}>当前筛选条件下没有字段，请放宽语义或关联条件。</div>
                          ) : null}
                        </>
                      ) : (
                        <div className={styles.emptyStateCompact}>
                          <strong>当前对象没有可展示的字段属性</strong>
                          <span>请先从左侧选择一张表。</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className={styles.panel}>
                <div className={styles.panelHeader}>
                  <div className={styles.panelTitle}>
                    <strong>查询控制台</strong>
                    <span>{selectedCollection ? `当前对象：${selectedCollection} · ${getQueryHint(activeInstance.type)}` : getQueryHint(activeInstance.type)}</span>
                  </div>
                  <button className="btn btn-primary btn-sm" type="button" onClick={handleRunQuery} disabled={queryLoading}>
                    <Icons.Send size={14} /> {queryLoading ? '执行中...' : '执行查询'}
                  </button>
                </div>
                <div className={styles.panelBody}>
                  {activeInstance.type === 'redis' && (
                    <div className={styles.redisCommands}>
                      {REDIS_DEBUG_COMMANDS.map((command) => (
                        <button
                          key={command.label}
                          className={styles.redisCommand}
                          type="button"
                          onClick={() => {
                            setQueryText(command.query);
                            setQueryResult(null);
                          }}
                        >
                          {command.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    className={styles.queryEditor}
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    onKeyDown={(event) => {
                      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                        event.preventDefault();
                        void handleRunQuery();
                      }
                    }}
                    spellCheck={false}
                    placeholder={getDefaultQuery(activeInstance.type)}
                  />

                  {queryResult ? (
                    <>
                      {queryResult.summary && <div className={styles.inlineHint}>{queryResult.summary}</div>}
                      {queryResult.columns.length > 0 ? (
                        <div className={styles.tableShell}>
                          <table className={styles.dataTable}>
                            <thead>
                              <tr>
                                {queryResult.columns.map((column) => (
                                  <th key={column}>{column}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {queryResult.rows.length > 0 ? queryResult.rows.map((row, index) => (
                                <tr key={`query-row-${index}`}>
                                  {queryResult.columns.map((column) => (
                                    <td key={column}>
                                      <pre>{renderCellValue(row[column])}</pre>
                                    </td>
                                  ))}
                                </tr>
                              )) : (
                                <tr>
                                  <td colSpan={Math.max(queryResult.columns.length, 1)}>
                                    <div className={styles.inlineHint}>查询执行成功，但没有返回结果。</div>
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className={styles.emptyStateCompact}>
                          <strong>查询已执行</strong>
                          <span>当前语句没有返回结构化字段结果，请查看上方提示文案确认执行情况。</span>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className={styles.emptyStateCompact}>
                      <strong>还没有执行查询</strong>
                      <span>可以先点左侧某个表 / Key 自动填充查询模板，再执行只读查询。</span>
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {openTableEditor && schemaData && (
        <OpenTablesEditor
          collections={schemaData.collections}
          draft={enabledTablesDraft}
          dirty={enabledTablesDirty}
          saving={savingEnabledTables}
          onDraftChange={setEnabledTablesDraft}
          onClose={closeEnabledTablesEditor}
          onSave={() => void saveEnabledTables()}
        />
      )}

      {toast && <div className={`${styles.toast} ${toast.type === 'error' ? styles.error : ''}`}>{toast.message}</div>}

      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      {confirmDialog}    </div>
  );
}

export default function DatabaseInstancesPage() {
  return (
    <Suspense fallback={null}>
      <DatabaseInstancesPageContent />
    </Suspense>
  );
}
