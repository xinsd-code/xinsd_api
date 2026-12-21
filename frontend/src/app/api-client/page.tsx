'use client';

import FormSelect from '@/components/FormSelect';
import { copyTextToClipboard } from '@/lib/clipboard';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import ErrorDialog from '@/components/ErrorDialog';
import { ApiClientConfig, ApiClientSample, ApiClientSummary, KeyValuePair } from '@/lib/types';
import { resolveVariables } from '@/lib/utils';
import { canonicalJson } from '@/lib/canonical-json';
import KeyValueEditor from '@/components/KeyValueEditor';
import ApiParamEditor from '@/components/ApiParamEditor';
import JsonEditor from '@/components/JsonEditor';
import JsonBodyEditor from '@/components/JsonBodyEditor';
import GroupVarsModal from '@/components/GroupVarsModal';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import DependencyPanel from '@/components/DependencyPanel';
import VersionHistoryPanel from '@/components/VersionHistoryPanel';
import PublishVersionDialog from '@/components/PublishVersionDialog';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { isJsonBodyStructurallyValid, parseJsonBody } from '@/lib/json-body';
import styles from './page.module.css';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'];

/** 样例入参键值小节：空列表不渲染 */
function SampleRows({ title, rows }: { title: string; rows: [string, string][] }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>{title}</div>
      <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
        {rows.map(([key, value], i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              gap: 12,
              padding: '6px 12px',
              background: i % 2 ? 'var(--color-bg-subtle)' : 'white',
              borderBottom: i < rows.length - 1 ? '1px solid var(--color-border)' : undefined,
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
            }}
          >
            <span style={{ fontWeight: 700, flexShrink: 0, maxWidth: '40%', overflowWrap: 'anywhere' }}>{key}</span>
            <span style={{ color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' }}>{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 配置设计右侧的样例面板：展示保存时实际发送的入参（查询参数/请求体/请求头）与响应内容 */
function SamplePanel({ sample }: { sample: ApiClientSample }) {
  let query: [string, string][] = [];
  try {
    query = Array.from(new URL(sample.request.url).searchParams.entries());
  } catch {
    query = [];
  }
  const headerRows: [string, string][] = Object.entries(sample.request.headers || {});
  const rawBody = sample.request.body?.trim();
  let bodyText = '';
  if (rawBody) {
    try {
      bodyText = JSON.stringify(JSON.parse(rawBody), null, 2);
    } catch {
      bodyText = rawBody;
    }
  }
  const hasInput = query.length > 0 || headerRows.length > 0 || Boolean(bodyText);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--color-border)', background: 'white' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>样例状态</span>
              <span style={{
                fontSize: 14,
                fontWeight: 800,
                color: sample.response.status >= 200 && sample.response.status < 300 ? 'var(--color-success)' : 'var(--color-danger)',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}>
                {sample.response.status >= 200 && sample.response.status < 300 ? <Icons.Check size={14} /> : <Icons.Info size={14} />}
                {sample.response.status} {sample.response.statusText}
              </span>
            </div>
            <div style={{ width: 1, height: 24, background: 'var(--color-border)', alignSelf: 'center' }}></div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>耗时</span>
              <span style={{ fontSize: 14, fontWeight: 800 }}>{sample.response.time} ms</span>
            </div>
          </div>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }} title={sample.savedAt}>
            保存于 {new Date(sample.savedAt).toLocaleString()}
          </span>
        </div>
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span className={`method-badge method-${sample.request.method.toLowerCase()}`} style={{ transform: 'scale(0.85)', transformOrigin: 'left', flexShrink: 0 }}>
            {sample.request.method}
          </span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={sample.request.url}>
            {sample.request.url}
          </span>
        </div>
      </div>

      <div style={{ borderBottom: '1px solid var(--color-border)', background: 'white', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px 8px' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>请求入参</span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>保存样例时实际发送的值</span>
        </div>
        <div style={{ padding: '0 16px 12px', display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 260, overflowY: 'auto' }}>
          {!hasInput ? (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-muted)' }}>本次请求没有查询参数、请求头或请求体。</p>
          ) : (
            <>
              <SampleRows title="查询参数" rows={query} />
              {bodyText && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>请求体</div>
                  <pre style={{ margin: 0, padding: '10px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', background: 'var(--color-bg-subtle)', fontFamily: 'var(--font-mono)', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 160, overflowY: 'auto' }}>{bodyText}</pre>
                </div>
              )}
              <SampleRows title="请求头" rows={headerRows} />
            </>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', background: 'white', borderBottom: '1px solid var(--color-border)' }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>样例响应内容</span>
        <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>来自「运行调试」保存的样例</span>
      </div>
      <JsonEditor
        value={typeof sample.response.data === 'string' ? sample.response.data : JSON.stringify(sample.response.data, null, 2)}
        onChange={() => {}}
        bare
        hideToolbar
      />
    </div>
  );
}

/** 样例覆盖确认的紧凑预览卡：状态/耗时/保存时间 + 请求行 + 响应内容（限高滚动） */
function SamplePreviewCard({ badge, badgeTone, sample }: { badge: string; badgeTone: 'muted' | 'accent'; sample: ApiClientSample }) {
  const dataText = typeof sample.response.data === 'string' ? sample.response.data : JSON.stringify(sample.response.data, null, 2);
  const ok = sample.response.status >= 200 && sample.response.status < 300;
  return (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', background: 'white' }}>
      <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 11, fontWeight: 800, padding: '2px 9px', borderRadius: 999, flexShrink: 0,
            color: badgeTone === 'accent' ? 'var(--color-primary)' : 'var(--color-text-muted)',
            background: badgeTone === 'accent' ? 'color-mix(in srgb, var(--color-primary) 10%, white)' : 'var(--color-bg-hover)',
            border: `1px solid ${badgeTone === 'accent' ? 'color-mix(in srgb, var(--color-primary) 30%, transparent)' : 'var(--color-border)'}`,
          }}>{badge}</span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }} title={sample.savedAt}>
            {new Date(sample.savedAt).toLocaleString()}
          </span>
        </div>
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: ok ? 'var(--color-success)' : 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 5 }}>
            {ok ? <Icons.Check size={13} /> : <Icons.Info size={13} />}
            {sample.response.status} {sample.response.statusText}
          </span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)', flexShrink: 0 }}>{sample.response.time} ms</span>
        </div>
        <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className={`method-badge method-${sample.request.method.toLowerCase()}`} style={{ transform: 'scale(0.8)', transformOrigin: 'left', flexShrink: 0 }}>
            {sample.request.method}
          </span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={sample.request.url}>
            {sample.request.url}
          </span>
        </div>
      </div>
      <pre style={{ flex: 1, minHeight: 0, margin: 0, padding: '10px 14px', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-all', overflowY: 'auto' }}>{dataText}</pre>
    </div>
  );
}

export default function ApiClientPage() {
  const router = useRouter();
  const [clients, setClients] = useState<ApiClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // 当前编辑器状态
  const [activeClient, setActiveClient] = useState<ApiClientConfig | null>(null);
  const [isEditingNew, setIsEditingNew] = useState(false);
  const [viewMode, setViewMode] = useState<'design' | 'run' | 'dep' | 'versions'>('design');
  
  // 表单状态
  const [name, setName] = useState('');
  const [apiGroup, setApiGroup] = useState('未分组');
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState('GET');
  const [description, setDescription] = useState('');
  const [requestHeaders, setRequestHeaders] = useState<KeyValuePair[]>([]);
  const [requestParams, setRequestParams] = useState<KeyValuePair[]>([]);
  const [requestBody, setRequestBody] = useState('{\n  \n}');

  // 运行模式状态
  const [runParams, setRunParams] = useState<Record<string, string>>({});
  const [runRequestBody, setRunRequestBody] = useState('{\n  \n}');

  // 样例状态：sample 为已持久化的样例（配置设计右侧展示），lastRunSample 为最近一次调试的快照（待保存）
  const [sample, setSample] = useState<ApiClientSample | null>(null);
  const [lastRunSample, setLastRunSample] = useState<ApiClientSample | null>(null);
  const [savingSample, setSavingSample] = useState(false);
  /** 已有样例时的覆盖确认弹框（左右对比原样例与本次调试结果） */
  const [sampleConfirmOpen, setSampleConfirmOpen] = useState(false);

  // 环境变量弹窗状态
  const [showGroupVars, setShowGroupVars] = useState(false);
  const [editingGroup, setEditingGroup] = useState('');

  // 响应状态
  const [isSending, setIsSending] = useState(false);
  const [response, setResponse] = useState<{
    status: number;
    statusText: string;
    time: number;
    headers: Record<string, string>;
    data: unknown;
    error?: string;
  } | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** 调试请求序号：切换接口/再次发送后丢弃在途响应，防止旧响应回写甚至把 A 的样例存进 B */
  const sendSeqRef = useRef(0);
  const [baselineSignature, setBaselineSignature] = useState(() => JSON.stringify({
    name: '',
    apiGroup: '未分组',
    url: '',
    method: 'GET',
    description: '',
    requestHeaders: [],
    requestParams: [],
    requestBody: '{\n  \n}',
  }));

  const currentSignature = useMemo(() => JSON.stringify({
    name,
    apiGroup,
    url,
    method,
    description,
    // 与保存 payload、基线签名使用同一套过滤口径，避免空行导致保存后仍判脏
    requestHeaders: requestHeaders.filter(h => h.key),
    requestParams: requestParams.filter(p => p.key),
    requestBody,
  }), [apiGroup, description, method, name, requestBody, requestHeaders, requestParams, url]);
  const isDirty = currentSignature !== baselineSignature;

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch('/api/api-client');
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data)) {
        throw new Error(`Failed to fetch api clients: ${res.status}`);
      }
      setClients(data);
    } catch (error) {
      console.error('Failed to fetch api clients:', error);
      setClients([]);
      showToast('获取接口列表失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  useEffect(() => {
    if (viewMode === 'run') {
      setRunRequestBody(requestBody);
    }
  }, [requestBody, viewMode]);

  const applyNewDraft = useCallback(() => {
    setDraftStatus('none');
    savedClientRef.current = null;
    const nextBaseline = JSON.stringify({
      name: '未命名接口',
      apiGroup: '未分组',
      url: 'https://api.example.com/data',
      method: 'GET',
      description: '',
      requestHeaders: [],
      requestParams: [],
      requestBody: '{\n  \n}',
    });
    setActiveClient(null);
    setIsEditingNew(true);
    setName('未命名接口');
    setApiGroup('未分组');
    setUrl('https://api.example.com/data');
    setMethod('GET');
    setDescription('');
    setRequestHeaders([]);
    setRequestParams([]);
    setRequestBody('{\n  \n}');
    setRunRequestBody('{\n  \n}');
    setResponse(null);
    setRunParams({});
    setSample(null);
    setLastRunSample(null);
    setViewMode('design');
    setBaselineSignature(nextBaseline);
  }, []);

  // ---------- 草稿状态：已保存配置与最新发布版本不一致（或从未发布）时，标题旁显示「草稿」 ----------
  const [draftStatus, setDraftStatus] = useState<'draft' | 'published' | 'none'>('none');
  const savedClientRef = useRef<Record<string, unknown> | null>(null);
  const refreshDraft = useCallback(async (clientId?: string) => {
    const id = clientId ?? activeClient?.id;
    if (!id) {
      setDraftStatus('none');
      return;
    }
    try {
      const res = await fetch(`/api/api-client/${id}/versions`);
      const list: Array<{ id: number | string; version: number; latest?: boolean }> = res.ok ? await res.json() : [];
      if (!Array.isArray(list) || list.length === 0) {
        setDraftStatus('draft');
        return;
      }
      const latestEntry = list.find(item => item.latest) ?? list[0];
      const detailRes = await fetch(`/api/api-client/${id}/versions/${latestEntry.id}`);
      const detail: { config?: Record<string, unknown> } | null = detailRes.ok ? await detailRes.json() : null;
      const saved = savedClientRef.current;
      if (!saved || !detail?.config) {
        setDraftStatus('draft');
        return;
      }
      const normalize = (c: Record<string, unknown>) => ({
        name: String(c.name ?? ''),
        apiGroup: String(c.apiGroup || '未分组'),
        url: String(c.url ?? ''),
        method: String(c.method ?? ''),
        description: String(c.description ?? ''),
        requestHeaders: Array.isArray(c.requestHeaders) ? (c.requestHeaders as Record<string, unknown>[]).filter(h => h?.key) : [],
        requestParams: Array.isArray(c.requestParams) ? (c.requestParams as Record<string, unknown>[]).filter(p => p?.key) : [],
        requestBody: c.requestBody ?? null,
      });
      setDraftStatus(canonicalJson(normalize(saved)) === canonicalJson(normalize(detail.config)) ? 'published' : 'draft');
    } catch {
      setDraftStatus('none');
    }
  }, [activeClient?.id]);

  const loadClientDetail = useCallback(async (client: ApiClientSummary, opts?: { keepViewMode?: boolean }) => {
    try {
      const res = await fetch(`/api/api-client/${client.id}`);
      if (!res.ok) throw new Error('Failed to load detail');
      const detail: ApiClientConfig = await res.json();
      setActiveClient(detail);
      setIsEditingNew(false);
      setName(detail.name);
      setApiGroup(detail.apiGroup || '未分组');
      setUrl(detail.url);
      setMethod(detail.method);
      setDescription(detail.description || '');
      setRequestHeaders(detail.requestHeaders || []);
      setRequestParams(detail.requestParams || []);
      setRequestBody(detail.requestBody || '{\n  \n}');
      setRunRequestBody(detail.requestBody || '{\n  \n}');
      setResponse(null);
      setSample(detail.sample ?? null);
      setLastRunSample(null);
      // 初始化运行参数
      const initialRunParams: Record<string, string> = {};
      (detail.requestParams || []).forEach(p => {
        if (p.key) initialRunParams[p.key] = p.value || '';
      });
      setRunParams(initialRunParams);
      if (!opts?.keepViewMode) {
        setViewMode('design');
      }
      setBaselineSignature(JSON.stringify({
        name: detail.name,
        apiGroup: detail.apiGroup || '未分组',
        url: detail.url,
        method: detail.method,
        description: detail.description || '',
        requestHeaders: (detail.requestHeaders || []).filter(h => h.key),
        requestParams: (detail.requestParams || []).filter(p => p.key),
        requestBody: detail.requestBody || '{\n  \n}',
      }));
      // 已保存配置入参照，供「草稿」tag 对比最新发布版本
      savedClientRef.current = {
        name: detail.name,
        apiGroup: detail.apiGroup || '未分组',
        url: detail.url,
        method: detail.method,
        description: detail.description || '',
        requestHeaders: detail.requestHeaders || [],
        requestParams: detail.requestParams || [],
        requestBody: detail.requestBody || '{\n  \n}',
      };
      void refreshDraft(detail.id);
    } catch (error) {
      console.error('Failed to load api-client detail:', error);
      showToast('加载接口详情失败', 'error');
    }
  }, [refreshDraft, showToast]);

  const unsavedGuard = useUnsavedChangesGuard({
    enabled: Boolean(activeClient || isEditingNew),
    isDirty,
    onSave: () => saveCurrent(),
  });
  const { releaseHistory } = unsavedGuard;

  const saveCurrent = useCallback(async (): Promise<boolean> => {
    if (saving) return false;
    if (!name.trim() || !url.trim()) {
      showToast('接口名称和 URL 不能为空', 'error');
      return false;
    }

    if (!['GET', 'HEAD'].includes(method)) {
      const parsedRequestBody = parseJsonBody(
        requestBody.replace(/\{\{[^}]+\}\}/g, '1').replace(/#[A-Za-z0-9_\u4e00-\u9fa5]+/g, '1')
      );
      if (parsedRequestBody.error) {
        showToast('请求体 JSON 格式有误，请先修复后再保存', 'error');
        return false;
      }
    }

    const payload = {
      name,
      apiGroup,
      url,
      method,
      description,
      requestHeaders: requestHeaders.filter(h => h.key),
      requestParams: requestParams.filter(p => p.key),
      requestBody
    };

    setSaving(true);
    try {
      if (activeClient && !isEditingNew) {
        const res = await fetch(`/api/api-client/${activeClient.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          setSaveError(errBody && typeof errBody === 'object' && 'error' in errBody ? String(errBody.error) : '保存失败，请稍后重试');
          return false;
        }
        await releaseHistory();
        setBaselineSignature(JSON.stringify(payload));
        savedClientRef.current = payload;
        void refreshDraft(activeClient.id);
        showToast('配置保存成功');
      } else {
        const res = await fetch('/api/api-client', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => null);
          setSaveError(errBody && typeof errBody === 'object' && 'error' in errBody ? String(errBody.error) : '创建失败，请稍后重试');
          return false;
        }
        const newClient = await res.json();
        await releaseHistory();
        setActiveClient(newClient);
        setIsEditingNew(false);
        setBaselineSignature(JSON.stringify(payload));
        savedClientRef.current = payload;
        void refreshDraft(newClient.id);
        // 保存后把当前历史条目对齐到已保存的接口（新建时 ?new=1 → ?client=<id>）
        handledClientIdRef.current = newClient.id;
        router.replace(`/api-client?client=${newClient.id}`);
        showToast('接口创建成功');
      }
      fetchClients();
      return true;
    } catch (error) {
      console.error(error);
      setSaveError('保存时发生错误，请稍后重试');
      return false;
    } finally {
      setSaving(false);
    }
  }, [activeClient, apiGroup, description, fetchClients, releaseHistory, isEditingNew, method, name, refreshDraft, requestBody, requestHeaders, requestParams, router, saving, showToast, url]);

  // ---------- 版本发布：入口在编辑页头「发布」按钮，发布基于已保存配置 ----------
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishingVersion, setPublishingVersion] = useState(false);
  const [publishVersions, setPublishVersions] = useState<{ next: number; latest: number }>({ next: 1, latest: 0 });
  const [versionsRefreshKey, setVersionsRefreshKey] = useState(0);

  const openPublish = async () => {
    if (!activeClient) return;
    setPublishError(null);
    setPublishOpen(true);
    try {
      const list = await (await fetch(`/api/api-client/${activeClient.id}/versions`)).json();
      const latest = Array.isArray(list) && list.length ? Number(list[0].version) : 0;
      setPublishVersions({ next: latest + 1, latest });
    } catch {
      // 预告版本号拿不到时保持默认，不影响发布
    }
  };

  const publishClientVersion = async (comment: string, saveFirst: boolean) => {
    if (!activeClient) return;
    setPublishingVersion(true);
    setPublishError(null);
    try {
      if (saveFirst) {
        // 先保存编辑区改动；保存失败已由 saveCurrent 弹框提示，保持弹窗打开供重试
        const saved = await saveCurrent();
        if (!saved) {
          setPublishError('配置保存失败，请先修正后再发布');
          return;
        }
      }
      const res = await fetch(`/api/api-client/${activeClient.id}/versions`, {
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

  const handleSave = useCallback(() => {
    void saveCurrent();
  }, [saveCurrent]);



  const handleCreateNew = useCallback(() => {
    unsavedGuard.confirmAction(() => {
      handledClientIdRef.current = null;
      applyNewDraft();
      router.push('/api-client?new=1');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyNewDraft, unsavedGuard]);

  const handleSelectClient = useCallback((client: ApiClientSummary) => {
    unsavedGuard.confirmAction(async () => {
      // push 留历史记录，返回可回到上一个接口/空态；本次导航由这里直接加载
      handledClientIdRef.current = client.id;
      router.push(`/api-client?client=${client.id}`);
      await loadClientDetail(client);
    });
  }, [loadClientDetail, router, unsavedGuard]);

  // 已加载进编辑器的接口 id：避免 popstate（含守卫 pushState 触发）对同一接口重复拉取
  const handledClientIdRef = useRef<string | null>(null);
  const { confirm, confirmDialog } = useConfirm();


  /** 恢复进页时的空态（未选中任何接口）：浏览器返回到无参数 URL 时使用 */
  const resetToEmpty = useCallback(() => {
    setDraftStatus('none');
    savedClientRef.current = null;
    setActiveClient(null);
    setIsEditingNew(false);
    setName('');
    setApiGroup('未分组');
    setUrl('');
    setMethod('GET');
    setDescription('');
    setRequestHeaders([]);
    setRequestParams([]);
    setRequestBody('{\n  \n}');
    setRunRequestBody('{\n  \n}');
    setResponse(null);
    setRunParams({});
    setSample(null);
    setLastRunSample(null);
    setViewMode('design');
    setBaselineSignature(JSON.stringify({
      name: '',
      apiGroup: '未分组',
      url: '',
      method: 'GET',
      description: '',
      requestHeaders: [],
      requestParams: [],
      requestBody: '{\n  \n}',
    }));
  }, []);

  // 选中/新建都写 URL（push），浏览器返回/前进时按 URL 恢复对应视图
  const didInitLocationRef = useRef(false);
  useEffect(() => {
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const clientId = params.get('client');
      if (clientId) {
        if (handledClientIdRef.current === clientId) return;
        handledClientIdRef.current = clientId;
        void loadClientDetail({ id: clientId } as ApiClientSummary);
      } else if (params.get('new') === '1') {
        handledClientIdRef.current = null;
        applyNewDraft();
      } else {
        handledClientIdRef.current = null;
        resetToEmpty();
      }
    };
    if (!didInitLocationRef.current) {
      didInitLocationRef.current = true;
      syncFromLocation();
    }
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [applyNewDraft, loadClientDetail, resetToEmpty]);

  const handleDelete = async () => {
    if (!activeClient) return;
    if (!(await confirm({ message: '确定要删除这个接口配置吗？', danger: true, confirmText: '删除' }))) return;
    try {
      const res = await fetch(`/api/api-client/${activeClient.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'Delete failed');
      }
      showToast('接口已删除');
      handledClientIdRef.current = null;
      setActiveClient(null);
      router.replace('/api-client');
      fetchClients();
    } catch (error) {
      console.error(error);
      showToast(error instanceof Error ? error.message : '删除失败', 'error');
    }
  };

  const handleOpenGroupVars = (groupName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingGroup(groupName);
    setShowGroupVars(true);
  };

  const handleSend = async () => {
    if (!url.trim()) {
      showToast('请输入有效的 URL', 'error');
      return;
    }

    // 竞态防护：慢上游下切换接口后，在途响应不得回写（会把 A 的响应/样例错挂到 B 上）
    const seq = ++sendSeqRef.current;
    const sentForClientId = handledClientIdRef.current;
    const staleSend = () => seq !== sendSeqRef.current || handledClientIdRef.current !== sentForClientId;

    setIsSending(true);
    setResponse(null);

    // 获取当前分组的环境变量
    const groupName = activeClient?.apiGroup || apiGroup || '未分组';
    let vars: KeyValuePair[] = [];
    try {
      const gRes = await fetch(`/api/groups/${encodeURIComponent(groupName)}/variables`);
      const data = await gRes.json();
      if (Array.isArray(data)) vars = data;
    } catch {}

    // 解析 URL 和查询参数
    let finalUrl = resolveVariables(url, vars);
    const validParams = requestParams.filter(p => p.key);
    if (validParams.length > 0) {
      try {
        const urlObj = new URL(finalUrl);
        validParams.forEach(p => {
          const val = viewMode === 'run' ? (runParams[p.key] ?? p.value) : p.value;
          const resolvedVal = resolveVariables(val || '', vars);
          urlObj.searchParams.append(p.key, resolvedVal);
        });
        finalUrl = urlObj.toString();
      } catch {
        const query = validParams.map(p => {
          const val = viewMode === 'run' ? (runParams[p.key] ?? p.value) : p.value;
          const resolvedVal = resolveVariables(val || '', vars);
          return `${encodeURIComponent(p.key)}=${encodeURIComponent(resolvedVal)}`;
        }).join('&');
        finalUrl += (finalUrl.includes('?') ? '&' : '?') + query;
      }
    }

    // 解析请求头
    const headersConfig: Record<string, string> = {};
    requestHeaders.filter(h => h.key).forEach(h => {
      headersConfig[h.key] = resolveVariables(h.value, vars);
    });

    let finalBody = viewMode === 'run' ? runRequestBody : requestBody;
    if (method !== 'GET' && method !== 'HEAD') {
      // 含 {{变量}} 占位符的请求体在结构上合法即可通过，真实合法性在变量解析后二次校验
      if (!isJsonBodyStructurallyValid(finalBody || '{}')) {
        showToast('请求体 JSON 格式有误，请先修复后再发送', 'error');
        setIsSending(false);
        return;
      }
      finalBody = resolveVariables(finalBody || '', vars);
      // 未解析占位符（分组变量缺失/变量接口不可用）直接拦截，避免原样透传
      const unresolved = [finalUrl, finalBody, ...Object.values(headersConfig)]
        .join(' ')
        .match(/(\{\{[^}]+\}\}|#[A-Za-z0-9_\u4e00-\u9fa5]+)/g);
      if (unresolved && unresolved.length > 0) {
        showToast(`存在未解析的变量占位符 ${[...new Set(unresolved)].join('、')}，请检查「${groupName}」分组的环境变量`, 'error');
        setIsSending(false);
        return;
      }
      const resolvedRequestBody = parseJsonBody(finalBody || '{}');
      if (resolvedRequestBody.error) {
        showToast('变量替换后的请求体不是合法 JSON，请检查占位符取值', 'error');
        setIsSending(false);
        return;
      }
    }

    if (!headersConfig['Content-Type'] && !headersConfig['content-type'] && method !== 'GET' && method !== 'HEAD') {
      headersConfig['Content-Type'] = 'application/json';
    }

    try {
      const res = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: finalUrl,
          method,
          headers: headersConfig,
          requestBody: (method !== 'GET' && method !== 'HEAD') ? finalBody : undefined,
        }),
      });

      const data = await res.json().catch(() => null);
      if (staleSend()) return;
      if (!res.ok) {
        const message = data && typeof data === 'object' && 'error' in data ? String(data.error) : '请求执行失败';
        setResponse({
          status: res.status,
          statusText: '',
          time: 0,
          headers: {},
          data: null,
          error: message,
        });
        setLastRunSample(null);
        return;
      }
      setResponse(data);
      // 记录本次调试的请求/响应快照（变量已解析），供「保存为样例」使用
      setLastRunSample({
        request: {
          method,
          url: finalUrl,
          headers: headersConfig,
          body: (method !== 'GET' && method !== 'HEAD') ? finalBody : undefined,
        },
        response: {
          status: data.status,
          statusText: data.statusText,
          time: data.time,
          data: data.data,
        },
        savedAt: new Date().toISOString(),
      });
    } catch (error) {
      if (staleSend()) return;
      setResponse({
        status: 0,
        statusText: '网络错误',
        time: 0,
        headers: {},
        data: null,
        error: error instanceof Error ? error.message : '请求执行失败'
      });
      setLastRunSample(null);
    } finally {
      if (!staleSend()) {
        setIsSending(false);
      }
    }
  };

  /** 把最近一次调试结果持久化为样例（随接口配置保存），供「配置设计」右侧展示 */
  const saveSample = async () => {
    if (!lastRunSample || savingSample) return;
    if (!activeClient || isEditingNew) {
      showToast('请先保存接口配置，再保存样例', 'error');
      return;
    }
    // 已存在样例：先弹「原有样例 vs 本次结果」左右对比确认，再决定是否覆盖
    if (sample) {
      setSampleConfirmOpen(true);
      return;
    }
    await doSaveSample();
  };

  const doSaveSample = async () => {
    if (!lastRunSample || savingSample || !activeClient) return;
    setSavingSample(true);
    try {
      const res = await fetch(`/api/api-client/${activeClient.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sample: lastRunSample }),
      });
      if (!res.ok) throw new Error('Failed to save sample');
      setSample(lastRunSample);
      showToast('样例已保存，可在「配置设计」右侧查看');
    } catch (error) {
      console.error(error);
      showToast('样例保存失败', 'error');
    } finally {
      setSavingSample(false);
    }
  };

  /** 一键复制响应结果（与响应面板展示的文本一致：对象序列化为缩进 JSON） */
  const copyResponse = useCallback(async () => {
    if (!response || response.error) return;
    const text = typeof response.data === 'string' ? response.data : JSON.stringify(response.data, null, 2);
    try {
      await copyTextToClipboard(text);
      showToast('响应结果已复制');
    } catch {
      showToast('复制失败', 'error');
    }
  }, [response, showToast]);

  const filteredClients = clients.filter(c => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    c.url.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const groupedClients = useMemo(() => {
    const groups: Record<string, ApiClientSummary[]> = {};
    filteredClients.forEach(c => {
      const g = c.apiGroup || '未分组';
      if (!groups[g]) groups[g] = [];
      groups[g].push(c);
    });
    return groups;
  }, [filteredClients]);

  // 分组环境变量数量：徽标展示在分组名称右侧（fetchGroupVarCounts 在保存变量后重新拉取）
  const groupNames = useMemo(
    () => Array.from(new Set(clients.map(c => c.apiGroup || '未分组'))).sort(),
    [clients]
  );
  const [groupVarCounts, setGroupVarCounts] = useState<Record<string, number>>({});
  const fetchGroupVarCounts = useCallback(async (names: string[]) => {
    const entries = await Promise.all(names.map(async (name) => {
      try {
        const res = await fetch(`/api/groups/${encodeURIComponent(name)}/variables`);
        if (!res.ok) return [name, 0] as const;
        const data = await res.json();
        return [name, Array.isArray(data) ? data.filter((v: { key?: string }) => v.key).length : 0] as const;
      } catch {
        return [name, 0] as const;
      }
    }));
    setGroupVarCounts(Object.fromEntries(entries));
  }, []);

  useEffect(() => {
    void fetchGroupVarCounts(groupNames);
  }, [fetchGroupVarCounts, groupNames]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (searchQuery) {
      const allExpanded: Record<string, boolean> = {};
      Object.keys(groupedClients).forEach(g => allExpanded[g] = true);
      setExpandedGroups(allExpanded);
    }
  }, [searchQuery, groupedClients]);

  const toggleGroup = (g: string) => setExpandedGroups(prev => ({...prev, [g]: prev[g] === false}));

  const getMethodClass = (m: string) => {
    return `method-badge method-${m.toLowerCase()}`;
  };

  return (
    <div className={styles.workspace}>
      <div className={styles.sidebar}>
        <div className={styles.sidebarHeader}>
          <div className={styles.sidebarTitle}>
            <span>接口收藏夹</span>
            <button className="btn btn-icon btn-ghost" onClick={handleCreateNew} title="新建接口接入">
              <Icons.Plus size={18} />
            </button>
          </div>
          <div className="search-bar" style={{ maxWidth: '100%' }}>
            <Icons.Search className="search-bar-icon" size={14} />
            <input
              className="search-bar-input"
              style={{ height: '36px' }}
              placeholder="搜索接口..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.apiList}>
          {loading ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>加载中...</div>
          ) : filteredClients.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13 }}>暂无匹配接口</div>
          ) : (
            Object.keys(groupedClients).sort().map(g => (
              <div key={g} className={styles.apiGroupContainer}>
                <div 
                  className={styles.apiGroupHeader} 
                  onClick={() => toggleGroup(g)}
                  style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center', 
                    padding: '8px 12px', 
                    cursor: 'pointer', 
                    background: 'var(--color-bg-subtle)', 
                    borderRadius: 'var(--radius-md)',
                    margin: '2px 4px',
                    fontSize: 12, 
                    fontWeight: 700, 
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.02em'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icons.ChevronRight
                      size={12}
                      style={{
                        transform: expandedGroups[g] !== false ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s'
                      }}
                    />
                    {g}
                    {(groupVarCounts[g] ?? 0) > 0 && (
                      <span
                        title={`${groupVarCounts[g]} 个环境变量`}
                        style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: 'rgba(37, 99, 235, 0.08)', color: 'var(--color-primary)' }}
                      >
                        {groupVarCounts[g]} 个变量
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      className="btn btn-icon btn-ghost"
                      onClick={(e) => handleOpenGroupVars(g, e)}
                      title="环境变量"
                      style={{ padding: 4, height: 24, width: 24 }}
                    >
                      <Icons.Settings size={14} />
                    </button>
                  </div>
                </div>
                {expandedGroups[g] !== false && (
                  <div className="stagger-in">
                    {groupedClients[g].map(client => (
                      <div 
                        key={client.id} 
                        className={`${styles.apiItem} ${activeClient?.id === client.id ? styles.active : ''}`}
                        onClick={() => handleSelectClient(client)}
                        style={{ padding: '10px 16px 10px 36px', cursor: 'pointer', borderBottom: '1px solid var(--color-bg-subtle)' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                          <span className={getMethodClass(client.method)} style={{ transform: 'scale(0.8)', transformOrigin: 'left' }}>
                            {client.method}
                          </span>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{client.name}</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--color-text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: 'var(--font-mono)' }}>{client.url}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className={styles.mainPanel}>
        {(!activeClient && !isEditingNew) ? (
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
              <Icons.Zap size={40} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>准备好开始接入了吗？</h3>
            <p style={{ color: 'var(--color-text-muted)', fontSize: 14, marginBottom: 24 }}>在侧边栏选择一个接口，或点击下方按钮新建配置。</p>
            <button className="btn btn-primary" onClick={handleCreateNew}>
              <Icons.Plus size={18} />
              新建接口接入
            </button>
          </div>
        ) : (
          <div className={styles.editorBody}>
            {/* 页头：单行 = 名称/分组/未保存（左）/ tabs（绝对居中）/ 操作（右）；分组在名称下方 */}
            <div className="editor-nav" style={{ padding: '10px 20px', borderBottom: '1px solid var(--color-border)', background: 'white' }}>
              <div className="editor-nav-row">
                <div className="editor-nav-title">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, maxWidth: '100%' }}>
                    <strong
                      style={{ fontSize: 18, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={name}
                    >
                      {name || '未命名接口'}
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
                <div className="editor-nav-actions">
                  <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                    {saving ? '保存中…' : '保存'}
                  </button>
                  {activeClient && (
                    <button className="btn btn-secondary" onClick={() => void openPublish()} title="把当前已保存的配置发布为新版本">
                      <Icons.Layers size={15} />
                      发布
                    </button>
                  )}
                  {activeClient && (
                    <button className="btn btn-ghost btn-icon" onClick={handleDelete} title="删除">
                      <Icons.Trash size={18} style={{ color: 'var(--color-danger)' }} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ padding: '24px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg-subtle)' }}>
                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ display: 'flex', flex: 1, background: 'white', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', boxShadow: 'var(--shadow-sm)' }}>
                    <FormSelect 
                      className="form-select" 
                      value={method} 
                      onChange={e => setMethod(e.target.value)}
                      style={{ width: '110px', border: 'none', borderRight: '1px solid var(--color-border)', borderRadius: 0, fontWeight: 700, fontSize: 13, height: '42px' }}
                    >

                      {HTTP_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                    </FormSelect>
                    <input 
                      className="form-input" 
                      style={{ flex: 1, border: 'none', fontFamily: 'var(--font-mono)', fontSize: 13 }}
                      placeholder="https://api.example.com/v1/resource"
                      value={url}
                      onChange={e => setUrl(e.target.value)}
                    />
                  </div>
                  {viewMode === 'run' && (
                    <button
                      className="btn btn-primary"
                      onClick={() => void handleSend()}
                      disabled={isSending}
                      style={{ width: 120, height: 42 }}
                    >
                      {isSending ? <div style={{ width: 16, height: 16, border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div> : <Icons.Zap size={18} />}
                      {isSending ? '请求中…' : '接口调试'}
                    </button>
                  )}
                </div>
              </div>

              <div className={styles.panels} style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--color-border)', overflowY: 'auto' }}>
                  {viewMode === 'dep' ? (
                <div style={{ padding: '16px 20px 24px' }}>
                  <DependencyPanel apiType="api-client" apiId={activeClient?.id || ''} />
                </div>
              ) : viewMode === 'versions' ? (
                <VersionHistoryPanel
                  key={versionsRefreshKey}
                  module="api-client"
                  apiId={activeClient?.id || ''}
                  currentConfig={savedClientRef.current}
                  onChanged={() => {
                    if (activeClient) void loadClientDetail(activeClient, { keepViewMode: true });
                  }}
                />
              ) : viewMode === 'run' ? (
                    <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: 20 }} className="stagger-in">
                      {requestParams.filter(p => p.key).length === 0 ? (
                        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-text-muted)' }}>该接口未定义自定义参数。</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                          {requestParams.filter(p => p.key).map((p, idx) => (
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
                                onChange={e => setRunParams(prev => ({ ...prev, [p.key]: e.target.value }))}
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {!['GET', 'HEAD'].includes(method) && (
                        <JsonBodyEditor
                          value={runRequestBody}
                          onChange={setRunRequestBody}
                          mode="run"
                          title="JSON Body"
                          emptyHint="当前请求体还是空对象。可以切到「配置设计 → 请求体」预先定义结构，或直接在原始 JSON 中输入。"
                          height={260}
                        />
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }} className="stagger-in">
                      <section>
                        <div style={{ marginBottom: 12 }}>
                          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>基本信息</h3>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-muted)' }}>接口名称、分组与描述；标题栏与左侧列表实时同步展示。</p>
                        </div>
                        <div className="form-stack" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                          <div className="form-group">
                            <label className="form-label">接口名称</label>
                            <input
                              className="form-input"
                              placeholder="例如: 获取用户资料"
                              value={name}
                              onChange={e => setName(e.target.value)}
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">所属分组</label>
                            <input
                              className="form-input"
                              placeholder="例如: 用户模块"
                              value={apiGroup}
                              onChange={e => setApiGroup(e.target.value)}
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label">功能描述</label>
                            <input
                              className="form-input"
                              placeholder="可选的接口用途说明..."
                              value={description}
                              onChange={e => setDescription(e.target.value)}
                            />
                          </div>
                        </div>
                      </section>

                      <section>
                        <div style={{ marginBottom: 12 }}>
                          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>请求头</h3>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-muted)' }}>随请求一起发送的 HTTP Header。</p>
                        </div>
                        <KeyValueEditor
                          items={requestHeaders}
                          onChange={setRequestHeaders}
                          keyPlaceholder="Header 名称"
                          valuePlaceholder="对应的值"
                          addLabel="添加请求头"
                        />
                      </section>

                      <section>
                        <div style={{ marginBottom: 12 }}>
                          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>查询参数</h3>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-muted)' }}>拼接到 URL 上的 Query 参数，运行调试时可作为入参覆盖。</p>
                        </div>
                        <ApiParamEditor
                          items={requestParams}
                          onChange={setRequestParams}
                        />
                      </section>

                      <section>
                        <div style={{ marginBottom: 12 }}>
                          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>请求体</h3>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-muted)' }}>POST / PUT 等请求携带的 JSON Body，支持环境变量占位符。</p>
                        </div>
                        {method === 'GET' ? (
                          <p style={{ fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 12 }}>
                            GET 请求通常不需要请求体。
                          </p>
                        ) : (
                          <JsonBodyEditor
                            value={requestBody}
                            onChange={setRequestBody}
                            title="请求体配置"
                            height={320}
                          />
                        )}
                      </section>
                    </div>
                  )}
                </div>

                {/* 响应/样例右列：仅在配置设计与运行调试展示；版本/依赖关系 tab 全宽展示面板 */}
                {!['versions', 'dep'].includes(viewMode) && (
                <div style={{ flex: 1, background: 'var(--color-bg-subtle)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {viewMode === 'design' ? (
                    // 配置设计右侧只展示已保存的调试样例（实时调试在「运行调试」进行）
                    sample ? (
                      <SamplePanel sample={sample} />
                    ) : (
                      <div className={styles.emptyCenter}>
                        <div style={{ color: 'var(--color-text-muted)', marginBottom: 16 }}>
                          <Icons.Monitor size={48} strokeWidth={1} />
                        </div>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-muted)' }}>暂无样例</span>
                        <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)', marginTop: 8, maxWidth: 320 }}>前往「运行调试」发送请求，点击「保存为样例」后展示在这里。</p>
                      </div>
                    )
                  ) : response ? (
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'white' }}>
                        <div style={{ display: 'flex', gap: 16 }}>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>响应状态</span>
                            <span style={{ 
                              fontSize: 14, 
                              fontWeight: 800, 
                              color: response.status >= 200 && response.status < 300 ? 'var(--color-success)' : 'var(--color-danger)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6
                            }}>
                              {response.status >= 200 && response.status < 300 ? <Icons.Check size={14} /> : <Icons.Info size={14} />}
                              {response.status} {response.statusText}
                            </span>
                          </div>
                          <div style={{ width: 1, height: 24, background: 'var(--color-border)', alignSelf: 'center' }}></div>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: 2 }}>耗时</span>
                            <span style={{ fontSize: 14, fontWeight: 800 }}>{response.time} ms</span>
                          </div>
                        </div>
                        
                        <div style={{ display: 'flex', gap: 8 }}>
                          {lastRunSample && !response.error && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => void saveSample()}
                              disabled={savingSample}
                              title="把本次调试的请求与响应保存为样例，展示在「配置设计」右侧"
                            >
                              {savingSample ? '保存中…' : '保存为样例'}
                            </button>
                          )}
                          <button className="btn btn-secondary btn-sm" onClick={() => setResponse(null)}>
                            清除结果
                          </button>
                        </div>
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
                            {/* 平铺填满右侧面板：无嵌套 box；响应只读，隐藏 JSON 校验条（格式化按钮在 onChange 空实现下本就无效） */}
                            <JsonEditor
                              value={typeof response.data === 'string' ? response.data : JSON.stringify(response.data, null, 2)}
                              onChange={() => {}}
                              bare
                              hideToolbar
                            />
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className={styles.emptyCenter}>
                      <div style={{ color: 'var(--color-text-muted)', marginBottom: 16 }}>
                        <Icons.Monitor size={48} strokeWidth={1} />
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-muted)' }}>响应结果将在此处显示</span>
                    </div>
                  )}
                </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}

      <PublishVersionDialog
        open={publishOpen}
        nextVersion={publishVersions.next}
        latestVersion={publishVersions.latest}
        dirty={isDirty}
        canSaveFirst
        busy={publishingVersion}
        error={publishError}
        onCancel={() => setPublishOpen(false)}
        onConfirm={(comment, options) => void publishClientVersion(comment, options.saveFirst)}
      />

      <ErrorDialog message={saveError} onClose={() => setSaveError(null)} />

      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      {confirmDialog}

      {sampleConfirmOpen && sample && lastRunSample && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="确认替换样例"
          onClick={savingSample ? undefined : () => setSampleConfirmOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15, 23, 42, 0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ width: 'min(1080px, 96vw)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', borderRadius: 'var(--radius-xl)', border: '1px solid var(--color-border)', boxShadow: '0 24px 64px rgba(15, 23, 42, 0.28)', overflow: 'hidden' }}
          >
            <div style={{ padding: '18px 22px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icons.AlertTriangle size={16} style={{ color: '#b45309' }} />
                <strong style={{ fontSize: 16, fontWeight: 800 }}>已存在样例，确认替换？</strong>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--color-text-muted)' }}>
                保存后将覆盖原有样例（展示于「配置设计」右侧）。请核对两侧内容，确认后再执行保存。
              </p>
            </div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 14, padding: '14px 22px' }}>
              <SamplePreviewCard badge="原有样例" badgeTone="muted" sample={sample} />
              <SamplePreviewCard badge="本次调试结果" badgeTone="accent" sample={lastRunSample} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, padding: '12px 22px 18px' }}>
              <button className="btn btn-secondary" type="button" disabled={savingSample} onClick={() => setSampleConfirmOpen(false)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={savingSample}
                onClick={() => {
                  void doSaveSample().then(() => setSampleConfirmOpen(false));
                }}
              >
                <Icons.Check size={15} />
                {savingSample ? '保存中…' : '替换并保存'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showGroupVars && (
        <GroupVarsModal
          groupName={editingGroup}
          onClose={() => setShowGroupVars(false)}
          onSaveToast={(message) => {
            showToast(message);
            // 变量保存后刷新分组名旁的数量徽标
            void fetchGroupVarCounts(groupNames);
          }}
        />
      )}
      
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes spin { to { transform: rotate(360deg); } }
      `}} />
    </div>
  );
}
