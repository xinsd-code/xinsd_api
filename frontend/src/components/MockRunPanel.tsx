'use client';

import FormSelect from '@/components/FormSelect';
import { copyTextToClipboard } from '@/lib/clipboard';
import { useMemo, useState } from 'react';
import { MockAPI } from '@/lib/types';
import JsonBodyEditor from './JsonBodyEditor';
import JsonEditor from './JsonEditor';
import { Icons } from './Icons';

interface RunResponse {
  status: number;
  statusText: string;
  time: number;
  data: string;
  contentType: string;
  error?: string;
}

/** Mock 运行调试：顶栏方法+URL+发送请求，下方左参数/右响应双栏（与 API 接入运行调试同布局） */
export default function MockRunPanel({ mock }: { mock: MockAPI }) {
  const declaredParams = useMemo(() => (mock.requestParams || []).filter((p) => p.key), [mock.requestParams]);
  const pathParamNames = useMemo(
    () => (mock.path.match(/:[A-Za-z0-9_]+/g) || []).map((token) => token.slice(1)),
    [mock.path],
  );
  const hasBody = !['GET', 'HEAD'].includes(mock.method.toUpperCase());

  const [baseUrl, setBaseUrl] = useState(
    typeof window === 'undefined' ? `/mock${mock.path}` : `${window.location.origin}/mock${mock.path}`,
  );
  const [pathParamValues, setPathParamValues] = useState<Record<string, string>>({});
  const [runParams, setRunParams] = useState<Record<string, string>>({});
  const [runRequestBody, setRunRequestBody] = useState(mock.requestBody || '');
  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<RunResponse | null>(null);

  const applyPathParam = (name: string, value: string) => {
    setPathParamValues((prev) => ({ ...prev, [name]: value }));
    setBaseUrl((prev) => prev.replace(`:${name}`, value || `:${name}`));
  };

  const send = async () => {
    setSending(true);
    const started = performance.now();
    try {
      const query = declaredParams
        .map((p) => {
          const value = runParams[p.key] !== undefined ? runParams[p.key] : p.value;
          return `${encodeURIComponent(p.key)}=${encodeURIComponent(value ?? '')}`;
        })
        .join('&');
      const target = query ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}${query}` : baseUrl;
      const body = hasBody && runRequestBody.trim() ? runRequestBody : undefined;
      // 平台内试运行走后端代理：目标是本平台运行时端点时不需要 api-forge-key
      const res = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: target,
          method: mock.method.toUpperCase(),
          headers: body ? { 'Content-Type': 'application/json' } : {},
          requestBody: body,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data.status !== 'number') {
        const message = data && typeof data === 'object' && 'error' in data ? String(data.error) : '请求执行失败';
        setResponse({
          status: 0,
          statusText: '',
          time: Math.round(performance.now() - started),
          data: '',
          contentType: '',
          error: message,
        });
        return;
      }
      setResponse({
        status: data.status,
        statusText: '',
        time: typeof data.time === 'number' ? data.time : Math.round(performance.now() - started),
        data: typeof data.data === 'string' ? data.data : JSON.stringify(data.data, null, 2),
        contentType: data.headers && typeof data.headers['content-type'] === 'string' ? data.headers['content-type'] : '',
      });
    } catch (err) {
      setResponse({
        status: 0,
        statusText: '',
        time: Math.round(performance.now() - started),
        data: '',
        contentType: '',
        error: err instanceof Error ? err.message : '请求失败',
      });
    } finally {
      setSending(false);
    }
  };

  const formatBody = (body: string, contentType: string): string => {
    if (contentType.includes('json')) {
      try {
        return JSON.stringify(JSON.parse(body), null, 2);
      } catch {
        return body;
      }
    }
    return body;
  };

  const copyResponse = async () => {
    if (!response) return;
    try {
      await copyTextToClipboard(formatBody(response.data, response.contentType));
    } catch {
      // 剪贴板不可用时静默忽略
    }
  };

  const ok = !!response && !response.error && response.status >= 200 && response.status < 300;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* 请求地址栏 */}
      <div style={{ padding: 24, borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ display: 'flex', flex: 1, background: 'white', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
            <FormSelect
              className="form-select"
              value={mock.method}
              onChange={() => {}}
              disabled
              style={{ width: 110, border: 'none', borderRight: '1px solid var(--color-border)', borderRadius: 0, fontWeight: 700, fontSize: 13, height: '42px' }}
            >
              <option value={mock.method}>{mock.method}</option>
            </FormSelect>
            <input
              className="form-input"
              style={{ flex: 1, border: 'none', fontFamily: 'var(--font-mono)', fontSize: 13 }}
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </div>
          <button
            className="btn btn-primary"
            style={{ width: 120, height: 42 }}
            onClick={() => void send()}
            disabled={sending}
          >
            {sending ? <div style={{ width: 16, height: 16, border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }} /> : <Icons.Zap size={18} />}
            {sending ? '' : '发送请求'}
          </button>
        </div>
      </div>

      {/* 左参数 / 右响应 */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--color-border)', overflowY: 'auto' }}>
          <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
            {pathParamNames.length === 0 && declaredParams.length === 0 && !hasBody && (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-text-muted)' }}>该接口未定义自定义参数。</p>
            )}
            {pathParamNames.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-muted)' }}>
                  路径包含 RESTful 占位符，填写后自动替换上方地址中的对应段。
                </p>
                {pathParamNames.map((name) => (
                  <div key={name} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ fontSize: 13, fontWeight: 700 }}>{name}</label>
                    <input
                      className="form-input"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
                      placeholder={`:${name}`}
                      value={pathParamValues[name] || ''}
                      onChange={(event) => applyPathParam(name, event.target.value)}
                    />
                  </div>
                ))}
              </div>
            )}
            {declaredParams.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {declaredParams.map((p, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: 13, fontWeight: 700 }}>{p.key}</label>
                      <span style={{ fontSize: 10, fontWeight: 700, background: 'var(--color-bg-hover)', padding: '2px 8px', borderRadius: 4, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>{p.type || 'string'}</span>
                    </div>
                    <input
                      className="form-input"
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
                      placeholder={p.value || `请输入 ${p.key} 的值`}
                      value={runParams[p.key] !== undefined ? runParams[p.key] : p.value}
                      onChange={(event) => setRunParams((prev) => ({ ...prev, [p.key]: event.target.value }))}
                    />
                  </div>
                ))}
              </div>
            )}
            {hasBody && (
              <JsonBodyEditor
                value={runRequestBody}
                onChange={setRunRequestBody}
                mode="run"
                title="JSON Body"
                emptyHint="当前请求体还是空对象。可以切到「配置设计 → 请求参数」预先定义结构，或直接在原始 JSON 中输入。"
                height={260}
              />
            )}
          </div>
        </div>

        <div style={{ flex: 1, background: 'var(--color-bg-subtle)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {response ? (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white' }}>
                <div style={{ display: 'flex', gap: 16 }}>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>响应状态</span>
                    <span style={{ fontSize: 14, fontWeight: 800, color: ok ? 'var(--color-success)' : 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      {ok ? <Icons.Check size={14} /> : <Icons.Info size={14} />}
                      {response.error ? '请求失败' : `${response.status} ${response.statusText}`}
                    </span>
                  </div>
                  <div style={{ width: 1, height: 24, background: 'var(--color-border)', alignSelf: 'center' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>耗时</span>
                    <span style={{ fontSize: 14, fontWeight: 800 }}>{response.time} ms</span>
                  </div>
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setResponse(null)}>
                  清除结果
                </button>
              </div>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {response.error ? (
                  <div style={{ padding: 24, overflowY: 'auto' }}>
                    <div style={{ padding: 20, background: 'var(--color-danger-soft)', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-danger)', color: 'var(--color-danger)', fontSize: 13 }}>
                      <div style={{ fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Icons.Info size={16} />
                        请求执行失败
                      </div>
                      {response.error}
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', background: 'white', borderBottom: '1px solid var(--color-border)' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>响应内容</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void copyResponse()}
                        title="复制响应结果"
                        style={{ height: 24, fontSize: 11, fontWeight: 700, padding: '0 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Icons.Copy size={13} />
                        复制
                      </button>
                    </div>
                    <JsonEditor
                      value={formatBody(response.data, response.contentType) || ''}
                      onChange={() => {}}
                      bare
                      hideToolbar
                    />
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mock-run-empty">
              <div style={{ color: 'var(--color-text-muted)', marginBottom: 16 }}>
                <Icons.Monitor size={48} strokeWidth={1} />
              </div>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-muted)' }}>响应结果将在此处显示</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
