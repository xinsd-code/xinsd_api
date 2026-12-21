'use client';

import FormSelect from '@/components/FormSelect';
import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { MockAPI, MockScenario, MockScenarioWire, KeyValuePair, StreamConfig } from '@/lib/types';
import KeyValueEditor from './KeyValueEditor';
import ScenarioListEditor from './ScenarioListEditor';
import StreamConfigEditor from './StreamConfigEditor';
import JsonEditor from './JsonEditor';
import JsonBodyEditor from './JsonBodyEditor';
import { Icons } from './Icons';
import { parseJsonBody } from '@/lib/json-body';

/** 保存载荷：其余字段同 Partial<MockAPI>，scenarios 为后端 wire 形态 */
export type MockEditorSavePayload = Omit<Partial<MockAPI>, 'scenarios'> & { scenarios?: MockScenarioWire[] };

interface MockEditorProps {
  mock?: MockAPI | null;
  onSave: (data: MockEditorSavePayload) => void;
  /** 保存进行中：禁用提交/取消，防止双击产生重复记录 */
  saving?: boolean;
  onClose: () => void;
  /** 内嵌模式：嵌入工作台主面板（无遮罩弹窗外壳） */
  embedded?: boolean;
  /** 表单相对初始值是否被修改（脏状态上抛给页面做未保存守卫） */
  onDirtyChange?: (dirty: boolean) => void;
}

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'];

const DEFAULT_RESPONSE_BODY = JSON.stringify(
  {
    code: 200,
    message: 'success',
    data: {},
  },
  null,
  2
);

/** wire 的 match.headers/params 是 {k:v} map；编辑态是行数组（保留空 key 行） */
function normalizeScenarios(list?: MockScenario[]): MockScenario[] {
  const rowsOf = (value: unknown): KeyValuePair[] =>
    Array.isArray(value)
      ? value.map((item) => ({ key: String(item?.key ?? ''), value: String(item?.value ?? '') }))
      : Object.entries(value || {}).map(([key, val]) => ({ key, value: String(val ?? '') }));
  return (list || []).map((scenario) => ({
    ...scenario,
    priority: scenario.priority ?? 0,
    match: {
      headers: rowsOf(scenario.match?.headers),
      params: rowsOf(scenario.match?.params),
      bodyContains: scenario.match?.bodyContains || '',
    },
    body: scenario.body ?? '',
  }));
}

/** 保存载荷：行数组转 {k:v} map（空 key 行丢弃） */
function scenarioRowsToMap(rows: KeyValuePair[]): Record<string, string> {
  const map: Record<string, string> = {};
  rows.filter((row) => row.key.trim()).forEach((row) => {
    map[row.key.trim()] = row.value;
  });
  return map;
}

type TabKey = 'basic' | 'request' | 'response' | 'scenarios' | 'stream';

export interface MockEditorHandle {
  /** 触发表单校验并回调 onSave（供嵌入模式标题栏的保存按钮调用） */
  submit: () => void;
  /** 仅校验当前表单：失败时切到对应 tab 并返回 false（供页面「保存后离开」复用） */
  validate: () => boolean;
  /** 当前表单归一化后的保存载荷（与 onSave 回调参数一致） */
  getValues: () => MockEditorSavePayload;
  /** 保存成功后把脏基线重置为当前表单值（保存后编辑器保持打开时由页面调用） */
  resetBaseline: () => void;
}

function MockEditorInner(
  { mock, onSave, onClose, saving = false, embedded = false, onDirtyChange }: MockEditorProps,
  ref: React.Ref<MockEditorHandle>
) {
  const [activeTab, setActiveTab] = useState<TabKey>('basic');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [name, setName] = useState(mock?.name || '');
  const [path, setPath] = useState(mock?.path || '');
  const [method, setMethod] = useState(mock?.method || 'GET');
  const [description, setDescription] = useState(mock?.description || '');
  const [apiGroup, setApiGroup] = useState(mock?.apiGroup || '未分组');
  const [enabled, setEnabled] = useState(mock?.enabled ?? true);

  const [requestHeaders, setRequestHeaders] = useState<KeyValuePair[]>(mock?.requestHeaders || []);
  const [requestParams, setRequestParams] = useState<KeyValuePair[]>(mock?.requestParams || []);
  const [requestBody, setRequestBody] = useState(mock?.requestBody || '{\n  \n}');

  const [responseStatus, setResponseStatus] = useState(mock?.responseStatus || 200);
  const [responseHeaders, setResponseHeaders] = useState<KeyValuePair[]>(mock?.responseHeaders || []);
  const [responseBody, setResponseBody] = useState(mock?.responseBody || DEFAULT_RESPONSE_BODY);
  const [responseDelay, setResponseDelay] = useState(mock?.responseDelay || 0);

  const [isStream, setIsStream] = useState(mock?.isStream || false);
  const [streamConfig, setStreamConfig] = useState<StreamConfig>(mock?.streamConfig || {
    chunkDelay: 100,
    chunks: [],
  });
  const [scenarios, setScenarios] = useState<MockScenario[]>(normalizeScenarios(mock?.scenarios));

  /** 表单归一化保存载荷：提交与脏检查共用同一套转换，保证「改了什么」与「存了什么」一致 */
  const collectPayload = (): MockEditorSavePayload => ({
    name: name.trim(),
    path: path.trim().startsWith('/') ? path.trim() : '/' + path.trim(),
    method,
    description: description.trim(),
    apiGroup: apiGroup.trim() || '未分组',
    enabled,
    requestHeaders: requestHeaders.filter((h) => h.key),
    requestParams: requestParams.filter((p) => p.key),
    requestBody,
    responseStatus,
    responseHeaders: responseHeaders.filter((h) => h.key),
    responseBody,
    responseDelay,
    isStream,
    streamConfig,
    scenarios: scenarios.map((scenario) => ({
      ...scenario,
      match: {
        headers: scenarioRowsToMap(scenario.match.headers),
        params: scenarioRowsToMap(scenario.match.params),
        bodyContains: scenario.match.bodyContains,
      },
    })),
  });

  // 首次渲染时的载荷签名即基线（此时表单值就是 mock/默认值的展开）
  const [baselineSignature, setBaselineSignature] = useState(() => JSON.stringify(collectPayload()));
  const isDirty = JSON.stringify(collectPayload()) !== baselineSignature;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!name.trim()) newErrors.name = '请输入接口名称';
    if (!path.trim()) newErrors.path = '请输入接口路径';
    if (!['GET', 'HEAD'].includes(method)) {
      const parsedRequestBody = parseJsonBody(requestBody);
      if (parsedRequestBody.error) {
        newErrors.requestBody = '请求体 JSON 格式有误，请先修复。';
      }
    }
    setErrors(newErrors);
    const valid = Object.keys(newErrors).length === 0;
    if (!valid) {
      setActiveTab(newErrors.requestBody ? 'request' : 'basic');
    }
    return valid;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    onSave(collectPayload());
  };

  useImperativeHandle(ref, () => ({ submit: handleSubmit, validate, getValues: collectPayload, resetBaseline: () => setBaselineSignature(JSON.stringify(collectPayload())) }));

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'basic', label: '基本信息', icon: <Icons.Info size={14} /> },
    { key: 'request', label: '请求参数', icon: <Icons.Zap size={14} /> },
    { key: 'response', label: '响应配置', icon: <Icons.Code size={14} /> },
    { key: 'scenarios', label: '场景响应', icon: <Icons.Layers size={14} /> },
    { key: 'stream', label: '流式响应', icon: <Icons.Activity size={14} /> },
  ];

  return (
    <div
      className={embedded ? 'mock-editor-embedded' : 'modal-overlay'}
      onClick={embedded ? undefined : (e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={embedded ? undefined : 'modal-content'}
        style={embedded ? { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: '#ffffff', borderRadius: 'var(--radius-lg)' } : undefined}
      >
        {!embedded && (
        <div className="modal-header">
          <div>
            <h2 className="modal-title">{mock ? '编辑 Mock 接口' : '新建 Mock 接口'}</h2>
            <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              配置 Mock 端点的属性、匹配规则及返回行为。
            </p>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <Icons.X size={20} />
          </button>
        </div>
        )}

        <div className="modal-body" style={embedded ? { flex: 1, minHeight: 0, overflow: 'auto', padding: '20px 28px' } : undefined}>
          <div className="tabs">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                className={`tab ${activeTab === tab.key ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.icon}
                <span style={{ marginLeft: '8px' }}>{tab.label}</span>
              </button>
            ))}
          </div>

          <div style={{ minHeight: '400px' }}>
            {activeTab === 'basic' && (
              <div className="stagger-in">
                <div className="form-group">
                  <label className="form-label">接口名称</label>
                  <input
                    className={`form-input ${errors.name ? 'error' : ''}`}
                    placeholder="例如: 获取用户资料"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errors.name) setErrors({ ...errors, name: '' });
                    }}
                  />
                  {errors.name && <p style={{ color: 'var(--color-danger)', fontSize: '12px', marginTop: '4px' }}>{errors.name}</p>}
                </div>

                <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">请求方法</label>
                    <FormSelect
                      className="form-select"
                      style={{ height: '38px' }}
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      {HTTP_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </FormSelect>
                  </div>
                  <div className="form-group">
                    <label className="form-label">HTTP 状态码</label>
                    <input
                      type="number"
                      className="form-input"
                      value={responseStatus}
                      onChange={(e) => setResponseStatus(parseInt(e.target.value) || 200)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    接口路径 <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>(支持 :id 等路径参数)</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '14px', color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)' }}>/mock</span>
                    <input
                      className={`form-input ${errors.path ? 'error' : ''}`}
                      style={{ paddingLeft: '60px', fontFamily: 'var(--font-mono)' }}
                      placeholder="/api/v1/users/:id"
                      value={path}
                      onChange={(e) => {
                        setPath(e.target.value);
                        if (errors.path) setErrors({ ...errors, path: '' });
                      }}
                    />
                  </div>
                  {errors.path && <p style={{ color: 'var(--color-danger)', fontSize: '12px', marginTop: '4px' }}>{errors.path}</p>}
                </div>

                <div className="form-group">
                  <label className="form-label">功能描述</label>
                  <input
                    className="form-input"
                    placeholder="可选的接口用途说明..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="form-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div className="form-group">
                    <label className="form-label">所属分组</label>
                    <input
                      className="form-input"
                      placeholder="例如: 用户模块"
                      value={apiGroup}
                      onChange={(e) => setApiGroup(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">响应延迟 (ms)</label>
                    <input
                      type="number"
                      className="form-input"
                      value={responseDelay}
                      onChange={(e) => setResponseDelay(parseInt(e.target.value) || 0)}
                      min={0}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px', background: 'var(--color-bg-subtle)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)' }}>
                  <div>
                    <label className="form-label" style={{ marginBottom: '2px' }}>启用接口</label>
                    <p style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>禁用后，该 Mock 路径将返回 404。</p>
                  </div>
                  <button
                    className={`status-toggle ${enabled ? 'active' : ''}`}
                    onClick={() => setEnabled(!enabled)}
                  />
                </div>
              </div>
            )}

            {activeTab === 'request' && (
              <div className="stagger-in">
                <div className="form-group">
                  <label className="form-label">请求头匹配</label>
                  <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
                    配置此 Mock 接口需要匹配的特定请求头。
                  </p>
                  <KeyValueEditor
                    items={requestHeaders}
                    onChange={setRequestHeaders}
                    keyPlaceholder="Header Key"
                    valuePlaceholder="期望的值 (可选)"
                  />
                </div>

                <div className="form-group" style={{ marginTop: '32px' }}>
                  <label className="form-label">参数匹配</label>
                  <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
                    匹配特定的 Query 或 Body 参数。
                  </p>
                  <KeyValueEditor
                    items={requestParams}
                    onChange={setRequestParams}
                    keyPlaceholder="参数名"
                    valuePlaceholder="期望的值 (可选)"
                  />
                </div>

                <div className="form-group" style={{ marginTop: '32px' }}>
                  <label className="form-label">JSON 请求体匹配</label>
                  <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
                    更适合 `POST application/json` 场景。支持表单视图与原始 JSON 双向编辑；空字符串字段会在匹配时自动忽略。
                  </p>
                  {['GET', 'HEAD'].includes(method) ? (
                    <div style={{ padding: '20px', borderRadius: 'var(--radius-lg)', background: 'var(--color-bg-subtle)', border: '1px dashed var(--color-border)', color: 'var(--color-text-muted)', fontSize: 13 }}>
                      当前请求方法通常不需要 JSON Body。如需切换，请先调整请求方法。
                    </div>
                  ) : (
                    <>
                      <JsonBodyEditor
                        value={requestBody}
                        onChange={(nextValue) => {
                          setRequestBody(nextValue);
                          if (errors.requestBody) {
                            setErrors((prev) => ({ ...prev, requestBody: '' }));
                          }
                        }}
                        title="请求体匹配器"
                        height={260}
                      />
                      {errors.requestBody && (
                        <p style={{ color: 'var(--color-danger)', fontSize: '12px', marginTop: '8px' }}>{errors.requestBody}</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'response' && (
              <div className="stagger-in">
                <div className="form-group">
                  <label className="form-label">自定义响应头</label>
                  <KeyValueEditor
                    items={responseHeaders}
                    onChange={setResponseHeaders}
                    keyPlaceholder="Header Key"
                    valuePlaceholder="Header Value"
                  />
                </div>

                <div className="form-group" style={{ marginTop: '24px' }}>
                  <label className="form-label">
                    响应体内容 <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>(支持变量注入)</span>
                  </label>
                  <div className="editor-container" style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                    <JsonEditor
                      value={responseBody}
                      onChange={setResponseBody}
                      height={280}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'scenarios' && (
              <div className="stagger-in">
                <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '16px' }}>
                  同一接口按条件返回不同响应：运行时按优先级升序评估，首个命中的场景生效；全部未命中回落「响应配置」的默认响应。场景在 /mock 与正式接口运行时均生效。
                </p>
                <ScenarioListEditor scenarios={scenarios} onChange={setScenarios} />
              </div>
            )}

            {activeTab === 'stream' && (
              <div className="stagger-in">
                <div className="form-group" style={{ background: 'var(--color-bg-subtle)', padding: '20px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <h4 style={{ fontSize: '14px', fontWeight: 700 }}>开启流式响应 (SSE)</h4>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                        模拟 Server-Sent Events，以分块方式逐条返回数据。
                      </p>
                    </div>
                    <button
                      className={`status-toggle ${isStream ? 'active' : ''}`}
                      onClick={() => setIsStream(!isStream)}
                    />
                  </div>
                </div>

                {isStream && (
                  <div style={{ marginTop: '24px' }}>
                    <StreamConfigEditor
                      config={streamConfig}
                      onChange={setStreamConfig}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {!embedded && (
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={saving}>
            {saving ? '保存中…' : mock ? '保存' : '创建接口'}
          </button>
        </div>
        )}
      </div>
      <style jsx>{`
        .mock-editor-embedded {
          display: flex;
          flex-direction: column;
          height: 100%;
          min-height: 0;
        }
        .form-input.error {
          border-color: var(--color-danger);
          background-color: var(--color-danger-soft);
        }
      `}</style>
    </div>
  );
}

const MockEditor = forwardRef(MockEditorInner);
export default MockEditor;
