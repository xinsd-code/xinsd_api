'use client';

import FormSelect from '@/components/FormSelect';
import FormSuggest from '@/components/FormSuggest';
import ApiVersionSelect from '@/components/ApiVersionSelect';
import JsonTree from './JsonTree';
import { useEffect, useMemo, useState } from 'react';
import {
  CustomParamDef,
  DbApiConfig,
  FetchNodeConfig,
  FetchSourceType,
  KeyValuePair,
  ParamBinding,
} from '@/lib/types';
import { Icons } from '../Icons';
import styles from '../orchestration.module.css';

const SOURCE_TYPE_OPTIONS: { value: FetchSourceType; label: string }[] = [
  { value: 'api-client', label: 'API 接入 (第三方接口)' },
  { value: 'mock', label: 'Mock 接口 (内部模拟)' },
  { value: 'db-api', label: 'DB API (数据库接口)' },
  { value: 'http', label: '自由 HTTP' },
];

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

interface TargetOption {
  id: string;
  name: string;
  apiGroup?: string;
  isStream?: boolean;
}

interface TargetParam {
  key: string;
  type?: string;
}

function bindingMode(binding: ParamBinding | undefined): 'param' | 'static' | 'data' | '' {
  if (!binding) return '';
  if (binding.dataPath !== undefined) return 'data';
  if (binding.staticValue !== undefined && !binding.customParamKey) return 'static';
  if (binding.customParamKey) return 'param';
  return '';
}

/** 请求头 KV 行编辑：值支持 {{上游字段}}/{{$param.入参}}/{{$source.变量}} 模板，自由 HTTP 与注册目标共用 */
function HeaderRowsEditor({ headers, onHeadersChange }: { headers: KeyValuePair[]; onHeadersChange: (headers: KeyValuePair[]) => void }) {
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {headers.map((header, index) => (
          <div key={index} className={styles.configRow}>
            <input
              type="text"
              value={header.key}
              onChange={(event) => onHeadersChange(headers.map((item, itemIndex) => itemIndex === index ? { ...item, key: event.target.value } : item))}
              className="form-input"
              placeholder="Header 名"
              style={{ flex: 1, fontSize: 13 }}
            />
            <input
              type="text"
              value={header.value}
              onChange={(event) => onHeadersChange(headers.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))}
              className="form-input"
              placeholder="Header 值"
              style={{ flex: 1, fontSize: 13 }}
            />
            <button
              type="button"
              className={styles.configRemoveBtn}
              onClick={() => onHeadersChange(headers.filter((_, itemIndex) => itemIndex !== index))}
              title="删除请求头"
            >
              <Icons.Trash size={16} />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className={styles.configAddBtn}
        onClick={() => onHeadersChange([...headers, { key: '', value: '' }])}
      >
        <Icons.Plus size={16} />
        添加请求头
      </button>
    </>
  );
}

/** 请求体模板编辑：渲染结果为 JSON 对象时按字段路径合并进目标请求体 */
function BodyTemplateInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className={styles.formGroup}>
      <label className={styles.formLabel}>请求体</label>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="form-input"
        placeholder={'{"userId":"{{$param.userId}}"}'}
        style={{ fontSize: 13, minHeight: 88, fontFamily: 'inherit' }}
      />
    </div>
  );
}

/** 按点分路径（支持 a[0].b 下标与 $. 前缀）从数据中取值；取不到返回 undefined */
function resolveDataPath(data: unknown, path: string): unknown {
  if (path === '$') return data;
  const normalized = path.startsWith('$.') ? path.slice(2) : path;
  let current: unknown = data;
  for (const segment of normalized.split('.').filter(Boolean)) {
    const match = segment.match(/^(.+)\[(\d+)\]$/);
    const key = match ? match[1] : segment;
    if (current === null || Array.isArray(current) || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
    if (match && Array.isArray(current)) {
      current = current[Number(match[2])];
    }
  }
  return current;
}

/** 目标参数绑定卡片：来源可选原始接口入参、固定值或 JSONPath 数据字段 */
function ParamBindingCard({
  param,
  binding,
  customParams,
  fieldOptions,
  onChange,
}: {
  param: TargetParam;
  binding: ParamBinding | undefined;
  customParams: CustomParamDef[];
  fieldOptions: string[];
  onChange: (next: ParamBinding | null) => void;
}) {
  const mode = bindingMode(binding);

  const handleModeChange = (value: string) => {
    if (!value) {
      onChange(null);
    } else if (value === '__static__') {
      onChange({ targetParamKey: param.key, staticValue: binding?.staticValue || '' });
    } else if (value === '__data__') {
      onChange({ targetParamKey: param.key, dataPath: binding?.dataPath || '' });
    } else {
      onChange({ targetParamKey: param.key, customParamKey: value });
    }
  };

  return (
    <div className={styles.bindingCard}>
      <div className={styles.bindingCardHead}>
        <span className={styles.bindingCardKey}>{param.key}</span>
        {param.type && <span className={styles.bindingCardType}>{param.type}</span>}
      </div>
      <div className={styles.bindingRow}>
        <FormSelect
          value={mode === 'param' ? binding?.customParamKey || '' : mode === 'static' ? '__static__' : mode === 'data' ? '__data__' : ''}
          onChange={(event) => handleModeChange(event.target.value)}
          className="form-select"
          style={{ width: 150, flex: 'none', fontSize: 12.5 }}
        >
          <option value="">未绑定</option>
          <optgroup label="原始接口入参">
            {customParams.map((item) => (
              <option key={item.key} value={item.key}>{item.key} ({item.type})</option>
            ))}
          </optgroup>
          <option value="__static__">固定值</option>
          <option value="__data__">数据字段 (JSONPath)</option>
        </FormSelect>
        {mode === 'static' && (
          <input
            type="text"
            value={binding?.staticValue || ''}
            onChange={(event) => onChange({ targetParamKey: param.key, staticValue: event.target.value })}
            className="form-input"
            placeholder="固定值，如 42"
            style={{ flex: 1, fontSize: 13 }}
          />
        )}
        {mode === 'data' && (
          <FormSuggest
            value={binding?.dataPath || ''}
            options={fieldOptions}
            onChange={(event) => onChange({ targetParamKey: param.key, dataPath: event.target.value })}
            className="form-input"
            placeholder="$.data2[0].name"
            style={{ flex: 1, fontSize: 13 }}
          />
        )}
      </div>
      {mode === 'data' && (
        <div className={styles.formHelperText}>
          支持 JSONPath（<code>$.data2[0].name</code>、<code>$</code> 取全量）与简单路径（<code>data2[].name</code>）、<code>{'$source.变量.路径'}</code>。
        </div>
      )}
      {mode === 'param' && binding?.customParamKey && !customParams.some((item) => item.key === binding.customParamKey) && (
        <div className={styles.formHelperText} style={{ color: '#b91c1c' }}>
          入参 {binding.customParamKey} 尚未在「输入参数定义」中创建，保存编排前请先添加。
        </div>
      )}
    </div>
  );
}

export default function FetchConfigEditor({
  config,
  onChange,
  customParams,
  fieldOptions,
  onDebugFetch,
  previewParams,
  upstreamData,
}: {
  config: FetchNodeConfig;
  onChange: (config: FetchNodeConfig) => void;
  customParams: CustomParamDef[];
  fieldOptions: string[];
  /** 由编排工作流提供：按当前连线运行到本节点，取回该节点写入 $source 的取数结果与合并后的节点输出 */
  onDebugFetch?: () => Promise<{ ok: boolean; fetched?: unknown; merged?: unknown; error?: string }>;
  /** 当前转发的入参生效值：调试获取时实际使用的入参 */
  previewParams?: Record<string, string>;
  /** 本节点的上游输入数据：解析数据字段绑定（dataPath）的实际取值 */
  upstreamData?: unknown;
}) {
  const [targets, setTargets] = useState<Record<Exclude<FetchSourceType, 'http'>, TargetOption[]>>({
    mock: [],
    'api-client': [],
    'db-api': [],
  });
  const [loadedParams, setLoadedParams] = useState<{ key: string; params: TargetParam[] }>({ key: '', params: [] });
  const bindings = config.paramBindings || [];
  const targetKey = config.sourceType === 'http' || !config.targetId ? '' : `${config.sourceType}:${config.targetId}`;
  const targetParams = targetKey && loadedParams.key === targetKey ? loadedParams.params : [];
  const headers = config.headers || [];

  const [hasStreamingMock, setHasStreamingMock] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/mocks'),
      fetch('/api/api-client'),
      fetch('/api/db-apis'),
    ]).then(async ([mockRes, clientRes, dbRes]) => {
      if (cancelled) return;
      const mockList = mockRes.ok ? await mockRes.json() as TargetOption[] : [];
      const next = {
        // 流式接口暂不支持接入编排，目标下拉直接过滤
        mock: mockList.filter((item) => !item.isStream),
        'api-client': clientRes.ok ? await clientRes.json() as TargetOption[] : [],
        'db-api': dbRes.ok ? await dbRes.json() as TargetOption[] : [],
      };
      if (!cancelled) {
        setHasStreamingMock(mockList.some((item) => item.isStream));
        setTargets(next);
      }
    }).catch(() => {
      if (!cancelled) setTargets({ mock: [], 'api-client': [], 'db-api': [] });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!targetKey) return;
    const endpoint = config.sourceType === 'mock'
      ? `/api/mocks/${config.targetId}`
      : config.sourceType === 'api-client'
        ? `/api/api-client/${config.targetId}`
        : `/api/db-apis/${config.targetId}`;
    let cancelled = false;
    fetch(endpoint)
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setLoadedParams({ key: targetKey, params: [] });
          return;
        }
        if (config.sourceType === 'db-api') {
          const detail = data as DbApiConfig;
          setLoadedParams({
            key: targetKey,
            params: (detail.customParams || []).map((param) => ({ key: param.key, type: param.type })),
          });
          return;
        }
        const params = Array.isArray(data.requestParams) ? data.requestParams as TargetParam[] : [];
        setLoadedParams({ key: targetKey, params: params.filter((param) => param.key) });
      })
      .catch(() => {
        if (!cancelled) setLoadedParams({ key: targetKey, params: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [config.sourceType, config.targetId, targetKey]);

  const updateBinding = (targetKey: string, next: ParamBinding | null) => {
    const rest = bindings.filter((binding) => binding.targetParamKey !== targetKey);
    onChange({ ...config, paramBindings: next ? [...rest, next] : rest });
  };

  const [debugRunning, setDebugRunning] = useState(false);
  const [debugPreview, setDebugPreview] = useState<{ ok: boolean; fetched?: unknown; merged?: unknown; error?: string } | null>(null);

  const handleDebug = async () => {
    if (!onDebugFetch || debugRunning) return;
    setDebugRunning(true);
    setDebugPreview(null);
    try {
      setDebugPreview(await onDebugFetch());
    } finally {
      setDebugRunning(false);
    }
  };

  /** 合并调试：与调试获取同一执行链路，但仅在其后展示并入主数据的节点输出 */
  const [mergedShown, setMergedShown] = useState(false);
  const handleMergeDebug = async () => {
    setMergedShown(true);
    await handleDebug();
  };

  const updateMergeMapping = (index: number, patch: Partial<{ from: string; to: string }>) => {
    onChange({
      ...config,
      mergeMappings: (config.mergeMappings || []).map((mapping, itemIndex) => itemIndex === index ? { ...mapping, ...patch } : mapping),
    });
  };

  // 调试预览取到样本后，提取返回数据的字段路径作为「返回字段」建议
  const fetchedFieldOptions = useMemo(() => {
    if (!debugPreview?.ok || debugPreview.fetched == null) return [];
    const paths: string[] = [];
    const walk = (value: unknown, prefix: string) => {
      if (value == null || paths.length > 200) return;
      if (Array.isArray(value)) {
        if (value.length > 0) walk(value[0], prefix ? `${prefix}[]` : '[]');
        return;
      }
      if (typeof value === 'object') {
        for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
          const path = prefix ? `${prefix}.${key}` : key;
          if (item != null && typeof item === 'object') {
            paths.push(path);
            walk(item, path);
          } else {
            paths.push(path);
          }
        }
      }
    };
    walk(debugPreview.fetched, '');
    return paths;
  }, [debugPreview]);

  const registeredTargets = config.sourceType === 'http' ? [] : targets[config.sourceType];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: onDebugFetch ? 'minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 20, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
      <div className={styles.configSection}>
        <div className={styles.configSectionTitle}>数据源类型</div>
        <FormSelect
          value={config.sourceType}
          onChange={(event) => onChange({
            ...config,
            sourceType: event.target.value as FetchSourceType,
            targetId: '',
            targetVersion: null,
            paramBindings: [],
          })}
          className="form-select"
          style={{ fontSize: 13 }}
        >
          {SOURCE_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </FormSelect>
      </div>

      {config.sourceType === 'http' ? (
        <div className={styles.configSection}>
          <div className={styles.configSectionTitle}>HTTP 请求</div>
          <div className={styles.configRow}>
            <FormSelect
              value={config.method || 'GET'}
              onChange={(event) => onChange({ ...config, method: event.target.value })}
              className="form-select"
              style={{ width: 110, fontSize: 13 }}
            >
              {HTTP_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
            </FormSelect>
            <input
              type="text"
              value={config.url || ''}
              onChange={(event) => onChange({ ...config, url: event.target.value })}
              className="form-input"
              placeholder="https://example.com/users/{{$param.userId}}"
              style={{ flex: 1, fontSize: 13 }}
            />
          </div>
          <div className={styles.formHelperText}>
            URL、Header、Body 支持 <code>{'{{字段}}'}</code>、<code>{'{{$param.入参}}'}</code>、<code>{'{{$source.变量.路径}}'}</code>。
          </div>
          <div style={{ marginTop: 12 }}>
            <HeaderRowsEditor headers={headers} onHeadersChange={(next) => onChange({ ...config, headers: next })} />
          </div>
          {(config.method || 'GET') !== 'GET' && (
            <div style={{ marginTop: 12 }}>
              <BodyTemplateInput value={config.body || ''} onChange={(next) => onChange({ ...config, body: next })} />
            </div>
          )}
        </div>
      ) : (
        <div className={styles.configSection}>
          <div className={styles.configSectionTitle}>目标接口</div>
          <FormSelect
            value={config.targetId || ''}
            onChange={(event) => onChange({ ...config, targetId: event.target.value, targetVersion: null, paramBindings: [] })}
            className="form-select"
            style={{ fontSize: 13 }}
          >
            <option value="">-- 选择目标端点 --</option>
            {registeredTargets.map((target) => (
              <option key={target.id} value={target.id}>[{target.apiGroup || '未分组'}] {target.name}</option>
            ))}
          </FormSelect>
          {config.sourceType === 'mock' && hasStreamingMock && (
            <div className={styles.formHelperText}>流式接口暂不支持接入编排</div>
          )}
          {(config.sourceType === 'api-client' || config.sourceType === 'db-api') && config.targetId && (
            <div style={{ marginTop: 10 }}>
              <div className={styles.configSectionTitle}>接口版本</div>
              <ApiVersionSelect
                module={config.sourceType === 'db-api' ? 'db-apis' : 'api-client'}
                apiId={config.targetId}
                value={config.targetVersion ?? null}
                onChange={(version) => onChange({ ...config, targetVersion: version })}
              />
            </div>
          )}
          {config.targetId && targetParams.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              {targetParams.map((param) => (
                <ParamBindingCard
                  key={param.key}
                  param={param}
                  binding={bindings.find((item) => item.targetParamKey === param.key)}
                  customParams={customParams}
                  fieldOptions={fieldOptions}
                  onChange={(next) => updateBinding(param.key, next)}
                />
              ))}
            </div>
          )}
          {config.targetId && targetParams.length === 0 && (
            <div className={styles.formHelperText}>该接口没有可绑定的参数，将直接使用当前入参。</div>
          )}
        </div>
      )}

      {config.sourceType !== 'http' && config.targetId && (config.sourceType === 'mock' || config.sourceType === 'api-client') && (
        <>
          <div className={styles.configSection}>
            <div className={styles.configSectionTitle}>追加请求头</div>
            <HeaderRowsEditor headers={headers} onHeadersChange={(next) => onChange({ ...config, headers: next })} />
            <div className={styles.formHelperText}>
              值支持 <code>{'{{上游字段}}'}</code>、<code>{'{{$param.入参}}'}</code>、<code>{'{{$source.变量.路径}}'}</code> 模板；同名请求头会覆盖目标接口的配置。
            </div>
          </div>
          <div className={styles.configSection}>
            <div className={styles.configSectionTitle}>追加请求体</div>
            <BodyTemplateInput value={config.body || ''} onChange={(next) => onChange({ ...config, body: next })} />
            <div className={styles.formHelperText}>
              模板渲染为 JSON 对象后按字段路径合并进目标请求体（同名覆盖）；仅 POST/PUT/PATCH/DELETE 请求生效。
            </div>
          </div>
        </>
      )}
      </div>

      {onDebugFetch && (
        <div className={styles.configSection} style={{ display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, minWidth: 0 }}>
          <div className={styles.configSectionTitle}>取数结果</div>
          <div className={styles.formHelperText}>
            按当前连线运行到本节点，预览接口返回的原始数据。
          </div>
          {previewParams && (
            <div className={styles.debugParamsBox}>
              <div className={styles.debugParamsTitle}>调试入参</div>
              {bindings.length === 0 ? (
                <div className={styles.formHelperText}>未绑定入参，按接口默认行为调用。</div>
              ) : (
                bindings.map((binding) => {
                  const key = binding.targetParamKey;
                  let source = '';
                  let value: string | undefined;
                  let tag = '';
                  if (binding.customParamKey) {
                    const raw = previewParams[binding.customParamKey];
                    const usingDefault = raw === undefined || raw === '';
                    value = usingDefault ? (customParams.find((item) => item.key === binding.customParamKey)?.defaultValue || '') : raw;
                    tag = usingDefault && value ? '默认' : '入参';
                    source = `$param.${binding.customParamKey}`;
                  } else if (binding.staticValue !== undefined) {
                    value = binding.staticValue;
                    tag = '固定值';
                  } else if (binding.dataPath) {
                    source = binding.dataPath;
                    if (!binding.dataPath.startsWith('$')) {
                      const resolved = resolveDataPath(upstreamData, binding.dataPath);
                      if (resolved !== undefined && resolved !== null) {
                        value = typeof resolved === 'object' ? JSON.stringify(resolved).slice(0, 80) : String(resolved);
                      }
                    }
                  }
                  return (
                    <div key={key} className={styles.debugParamsItem}>
                      <span className={styles.debugParamsKey}>{key}</span>
                      <span>=</span>
                      <span className={styles.debugParamsValue}>{value === undefined || value === '' ? `（未取到 ${source}）` : value}</span>
                      {tag && <span className={styles.debugParamsDefault}>{tag}</span>}
                    </div>
                  );
                })
              )}
            </div>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDebug}
            disabled={debugRunning}
            style={{ marginTop: 10 }}
          >
            <Icons.Activity size={12} style={{ marginRight: 6 }} />
            {debugRunning ? '正在调试...' : '调试获取'}
          </button>
          {debugPreview && (debugPreview.ok ? (
            <div className={styles.jsonTreeCard}>
              <JsonTree data={debugPreview.fetched} />
            </div>
          ) : (
            <div className={styles.trialErrorBox} style={{ marginTop: 10 }}>
              <Icons.AlertTriangle size={15} />
              <span>{debugPreview.error}</span>
            </div>
          ))}
        </div>
      )}

      {onDebugFetch && (
        <div className={styles.configSection} style={{ display: 'flex', flexDirection: 'column', position: 'sticky', top: 0, minWidth: 0 }}>
          <div className={styles.configSectionTitle}>合并到主数据</div>
          <div className={styles.formHelperText}>
            取数结果默认并入上一节点传递的主数据：未配置关联字段时按顶层全量并入（同名覆盖、新字段追加）；配置关联字段后仅按映射逐条写入。添加字段后点击「合并调试」预览结果。
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {(config.mergeMappings || []).map((mapping, index) => (
              <div key={index} className={styles.configRow}>
                <FormSuggest
                  value={mapping.from}
                  options={fetchedFieldOptions}
                  onChange={(event) => updateMergeMapping(index, { from: event.target.value })}
                  className="form-input"
                  placeholder="返回字段，如 data.items[0].id"
                  style={{ flex: 1, fontSize: 13 }}
                />
                <span style={{ color: 'var(--color-text-muted)', fontSize: 12, flexShrink: 0 }}>→</span>
                <FormSuggest
                  value={mapping.to}
                  options={fieldOptions}
                  onChange={(event) => updateMergeMapping(index, { to: event.target.value })}
                  className="form-input"
                  placeholder="主数据字段（同名覆盖/新字段）"
                  style={{ flex: 1, fontSize: 13 }}
                />
                <button
                  type="button"
                  className={styles.configRemoveBtn}
                  onClick={() => onChange({ ...config, mergeMappings: (config.mergeMappings || []).filter((_, itemIndex) => itemIndex !== index) })}
                  title="删除关联字段"
                >
                  <Icons.Trash size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className={styles.configAddBtn}
              onClick={() => onChange({ ...config, mergeMappings: [...(config.mergeMappings || []), { from: '', to: '' }] })}
            >
              <Icons.Plus size={16} />
              添加关联字段
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleMergeDebug}
            disabled={debugRunning}
            style={{ marginTop: 10 }}
          >
            <Icons.Activity size={12} style={{ marginRight: 6 }} />
            {debugRunning ? '正在调试...' : '合并调试'}
          </button>
          <div className={styles.configSectionTitle} style={{ marginTop: 14 }}>处理后返回结果</div>
          <div className={styles.formHelperText}>
            并入主数据后传给后续节点的内容。
          </div>
          {mergedShown && debugPreview && (debugPreview.ok ? (
            <div className={styles.jsonTreeCard}>
              <JsonTree data={debugPreview.merged ?? null} />
            </div>
          ) : (
            <div className={styles.trialErrorBox} style={{ marginTop: 10 }}>
              <Icons.AlertTriangle size={15} />
              <span>{debugPreview.error}</span>
            </div>
          ))}
          {!mergedShown && (
            <div className={styles.formHelperText} style={{ marginTop: 10 }}>点击「合并调试」后展示并入主数据的结果。</div>
          )}
        </div>
      )}
    </div>
  );
}
