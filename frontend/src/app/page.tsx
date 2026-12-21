'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { MockAPI, MockAPISummary, MockScenarioWire } from '@/lib/types';
import MockEditor, { MockEditorHandle } from '@/components/MockEditor';
import MockRunPanel from '@/components/MockRunPanel';
import DependencyPanel from '@/components/DependencyPanel';
import GroupVarsModal from '@/components/GroupVarsModal';
import ErrorDialog from '@/components/ErrorDialog';
import { useConfirm } from '@/components/ConfirmDialog';
import CopyCurlButton from '@/components/CopyCurlButton';
import ImportOpenApiDialog from './ImportOpenApiDialog';
import UnsavedChangesDialog from '@/components/UnsavedChangesDialog';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { Icons } from '@/components/Icons';
import styles from './page.module.css';

type ViewMode = 'design' | 'run' | 'dep';

export default function Home() {
  const router = useRouter();
  const [mocks, setMocks] = useState<MockAPISummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [editingMock, setEditingMock] = useState<MockAPI | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<ViewMode>('design');
  const [groupVarsFor, setGroupVarsFor] = useState<string | null>(null);
  /** 保存/删除失败的弹框文案（后端权威校验的报错，如接口地址重复、被引用不可删除）；为空不展示 */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = useRef<MockEditorHandle>(null);
  const { confirm, confirmDialog } = useConfirm();

  // 已加载进编辑器的 mock id：避免 popstate（含守卫 pushState 触发）对同一接口重复拉取
  const handledEditIdRef = useRef<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const fetchMocks = useCallback(async () => {
    try {
      const res = await fetch('/api/mocks');
      if (!res.ok) {
        throw new Error(`Failed to fetch mocks: ${res.status}`);
      }
      const data = await res.json();
      setMocks(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch mocks:', error);
      setMocks([]);
      showToast('获取接口列表失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchMocks();
  }, [fetchMocks]);

  /** 拉取 mock 详情并在主面板打开编辑；列表点击与 URL 恢复（?edit=）共用 */
  const openMockDetail = useCallback(async (editId: string) => {
    handledEditIdRef.current = editId;
    setDetailLoadingId(editId);
    try {
      const res = await fetch(`/api/mocks/${editId}`);
      if (!res.ok) throw new Error(`Failed to load detail: ${res.status}`);
      setEditingMock(await res.json());
      setShowEditor(true);
      setViewMode('design');
    } catch (error) {
      handledEditIdRef.current = null;
      console.error('Failed to load mock detail:', error);
      showToast('加载接口详情失败', 'error');
    } finally {
      setDetailLoadingId(null);
    }
  }, [showToast]);

  // 支持从正式接口跳转：/?edit=<mockId> 直接打开该接口编辑；/?new=1 打开新建；
  // 编辑器进出都写 URL（push），浏览器返回/前进时按 URL 恢复列表或编辑器
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialEditId = new URLSearchParams(window.location.search).get('edit');
    if (initialEditId) void openMockDetail(initialEditId);
    else if (new URLSearchParams(window.location.search).get('new') === '1') {
      // 与 edit 分支对称：new 的打开动作独立于 syncFromLocation 执行（handledEditIdRef 复位与视图应用即时生效）
      handledEditIdRef.current = null;
      setEditingMock(null);
      setShowEditor(true);
      setViewMode('design');
    }
    const syncFromLocation = () => {
      const params = new URLSearchParams(window.location.search);
      const editId = params.get('edit');
      if (editId) {
        if (handledEditIdRef.current === editId) return;
        void openMockDetail(editId);
      } else if (params.get('new') === '1') {
        handledEditIdRef.current = null;
        setEditingMock(null);
        setShowEditor(true);
        setViewMode('design');
      } else {
        handledEditIdRef.current = null;
        setShowEditor(false);
        setEditingMock(null);
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [openMockDetail]);

  const [editorDirty, setEditorDirty] = useState(false);

  /** 保存编辑器表单；成功返回 true，供未保存守卫的「保存后离开」决定是否继续跳转。保存后编辑器保持打开 */
  type MockSavePayload = Omit<Partial<MockAPI>, 'scenarios'> & { scenarios?: MockScenarioWire[] };

  const saveData = async (data: MockSavePayload): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    try {
      if (editingMock) {
        const res = await fetch(`/api/mocks/${editingMock.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'Update failed');
        }
        await unsavedGuard.releaseHistory();
        showToast('接口更新成功');
        // 留在编辑器：脏基线对齐已保存内容，未保存标记与守卫随即解除
        editorRef.current?.resetBaseline();
      } else {
        const res = await fetch('/api/mocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => null);
          throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'Create failed');
        }
        const created: MockAPI = await res.json();
        await unsavedGuard.releaseHistory();
        showToast('接口创建成功');
        // 留在编辑器并切换为「编辑该接口」：key 变化让编辑器以已保存内容重挂载（再次保存走 PUT 不会重复创建），URL 对齐深链约定
        handledEditIdRef.current = created.id;
        setEditingMock(created);
        router.replace(`/?edit=${created.id}`);
      }
      fetchMocks();
      return true;
    } catch (error) {
      console.error('Save failed:', error);
      setSaveError(error instanceof Error ? error.message : '保存失败，请稍后重试');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (data: MockSavePayload) => {
    void saveData(data);
  };

  // 「保存后离开」：先过编辑器校验（失败会自动切到对应 tab 并留在当前页），再走同一保存逻辑
  const saveCurrent = async (): Promise<boolean> => {
    if (!editorRef.current?.validate()) return false;
    return saveData(editorRef.current.getValues());
  };

  const unsavedGuard = useUnsavedChangesGuard({
    enabled: showEditor,
    isDirty: editorDirty,
    onSave: saveCurrent,
  });

  const handleCreate = () => {
    unsavedGuard.confirmAction(() => {
      handledEditIdRef.current = null;
      setEditingMock(null);
      setShowEditor(true);
      setViewMode('design');
      router.push('/?new=1');
    });
  };

  const handleEdit = (mock: MockAPISummary) => {
    unsavedGuard.confirmAction(() => {
      void openMockDetail(mock.id);
      router.push(`/?edit=${mock.id}`);
    });
  };

  const closeEditor = () => {
    handledEditIdRef.current = null;
    setShowEditor(false);
    setEditingMock(null);
    setEditorDirty(false);
    router.push('/');
  };

  const handleDelete = async (id: string) => {
    if (!(await confirm({ message: '确定要删除这个接口吗？删除后无法恢复。', danger: true, confirmText: '删除' }))) return;
    try {
      const res = await fetch(`/api/mocks/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : 'Delete failed');
      }
      showToast('接口已删除');
      if (editingMock?.id === id) closeEditor();
      fetchMocks();
    } catch (error) {
      console.error('Delete failed:', error);
      setSaveError(error instanceof Error ? error.message : '删除失败，请稍后重试');
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const res = await fetch('/api/mocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle', id }),
      });
      if (!res.ok) throw new Error('Toggle failed');
      fetchMocks();
    } catch (error) {
      console.error('Toggle failed:', error);
      showToast('切换状态失败', 'error');
    }
  };

  const filteredMocks = useMemo(() => {
    return mocks.filter((mock) => {
      const matchesSearch =
        !searchQuery ||
        mock.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        mock.path.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (mock.description || '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchesMethod = methodFilter === 'ALL' || mock.method === methodFilter;

      return matchesSearch && matchesMethod;
    });
  }, [mocks, searchQuery, methodFilter]);

  const groupedMocks = useMemo(() => {
    const groups: Record<string, MockAPISummary[]> = {};
    filteredMocks.forEach((mock) => {
      const group = mock.apiGroup || '未分组';
      if (!groups[group]) groups[group] = [];
      groups[group].push(mock);
    });
    return groups;
  }, [filteredMocks]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (searchQuery) {
      const allExpanded: Record<string, boolean> = {};
      Object.keys(groupedMocks).forEach((group) => { allExpanded[group] = true; });
      setExpandedGroups(allExpanded);
    }
  }, [searchQuery, groupedMocks]);

  const toggleGroup = (group: string) => setExpandedGroups((prev) => ({ ...prev, [group]: prev[group] === false }));

  const hasRestful = (path: string) => path.includes(':');

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '16px' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid var(--color-bg-subtle)', borderTopColor: 'var(--color-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
        <style dangerouslySetInnerHTML={{ __html: `@keyframes spin { to { transform: rotate(360deg); } }` }} />
        <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text-muted)' }}>正在加载接口…</p>
      </div>
    );
  }

  return (
    <>
      <div className={styles.workspace}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarHeader}>
            <div className={styles.sidebarTitle}>
              <strong>Mock 接口</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-secondary btn-sm" onClick={() => setImportOpen(true)} title="从 OpenAPI 3 文档批量创建 Mock 草稿">
                  <Icons.Download size={14} />
                  导入
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleCreate}>
                  <Icons.Plus size={14} />
                  新建接口
                </button>
              </div>
            </div>
            <div className={styles.sidebarTools}>
              <input
                className="form-input"
                placeholder="搜索名称或路径..."
                aria-label="搜索 Mock 接口名称或路径"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className={styles.methodChips}>
              {['ALL', 'GET', 'POST', 'PUT', 'DELETE'].map((m) => (
                <button
                  key={m}
                  className={methodFilter === m ? 'active' : ''}
                  aria-pressed={methodFilter === m}
                  onClick={() => setMethodFilter(m)}
                >
                  {m === 'ALL' ? '全部' : m}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.apiList}>
            {filteredMocks.length === 0 && (
              <p style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--color-text-muted)', padding: '28px 8px' }}>
                {mocks.length === 0 ? '暂无接口，点击右上角新建' : '未找到匹配结果'}
              </p>
            )}
            {Object.keys(groupedMocks).sort().map((group) => (
              <div key={group} className={styles.groupBlock}>
                <div
                  className={styles.groupHead}
                  role="button"
                  tabIndex={0}
                  aria-expanded={expandedGroups[group] !== false}
                  onKeyDown={(event) => {
                    if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                      event.preventDefault();
                      toggleGroup(group);
                    }
                  }}
                  onClick={() => toggleGroup(group)}
                  title={expandedGroups[group] !== false ? '点击收拢该分组' : '点击展开该分组'}
                >
                  <span className={styles.groupHeadLeft}>
                    <Icons.ChevronRight
                      size={12}
                      style={{ transform: expandedGroups[group] !== false ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.2s', flexShrink: 0 }}
                    />
                    {group}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span className={styles.groupCount}>{groupedMocks[group].length}</span>
                    <button
                      className={styles.groupVarsBtn}
                      title="分组设置"
                      onClick={(event) => {
                        event.stopPropagation();
                        setGroupVarsFor(group);
                      }}
                    >
                      <Icons.Settings size={12} />
                    </button>
                  </span>
                </div>
                {expandedGroups[group] !== false && groupedMocks[group].map((mock) => (
                  <div
                    key={mock.id}
                    role="button"
                    tabIndex={0}
                    className={`${styles.apiItem} ${showEditor && editingMock?.id === mock.id ? styles.active : ''}`}
                    onClick={() => handleEdit(mock)}
                    onKeyDown={(event) => {
                      if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault();
                        handleEdit(mock);
                      }
                    }}
                    title={mock.description || mock.name}
                  >
                    <button
                      className={`status-toggle ${mock.enabled ? 'active' : ''}`}
                      aria-label={`${mock.enabled ? '禁用' : '启用'} ${mock.name}`}
                      aria-pressed={mock.enabled}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleToggle(mock.id);
                      }}
                      title={mock.enabled ? '点击禁用' : '点击启用'}
                    />
                    <div className={`method-badge method-${mock.method.toLowerCase()}`}>
                      {mock.method}
                    </div>
                    <div className={styles.apiItemMain}>
                      <div className={styles.apiItemName}>
                        <span>{mock.name}</span>
                      </div>
                      <div className={styles.apiItemPath}>
                        <span style={{ color: 'var(--color-primary-accent)' }}>/mock</span>
                        <span className={styles.pathText}>{mock.path}</span>
                        <CopyCurlButton
                          loadSpec={async () => {
                            const res = await fetch(`/api/mocks/${mock.id}`);
                            if (!res.ok) throw new Error('Failed to load detail');
                            const detail = await res.json();
                            return {
                              method: detail.method,
                              url: `${window.location.origin}/mock${detail.path}`,
                              params: (detail.requestParams || []).map((p: { key: string; value?: string }) => ({ key: p.key, value: p.value ?? '' })),
                              body: detail.requestBody,
                              headers: (detail.requestHeaders || []).map((h: { key: string; value?: string }) => ({ key: h.key, value: h.value ?? '' })),
                              stream: Boolean(detail.isStream),
                              access: { kind: 'mock', apiId: mock.id },
                            };
                          }}
                          onToast={(message) => showToast(message)}
                          revokeApiId={mock.id}
                        />
                      </div>
                      <div className={styles.apiTags}>
                        {mock.apiGroup && mock.apiGroup !== '未分组' && (
                          <span className={styles.apiTag}>
                            <Icons.Layers size={9} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                            {mock.apiGroup}
                          </span>
                        )}
                        {hasRestful(mock.path) && <span className={`${styles.apiTag} ${styles.restful}`}>RESTFUL</span>}
                        {mock.isStream && <span className={`${styles.apiTag} ${styles.stream}`}>流式</span>}
                        {mock.responseDelay > 0 && <span className={styles.apiTag}>{mock.responseDelay}ms</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </aside>

        <main className={styles.mainPanel}>
          {showEditor ? (
            <>
              {/* 页头：第一行 = 名称+分组（左）/ tabs（绝对居中）/ 操作（右）；分组在名称下方 */}
              <div className={`${styles.panelHead} editor-nav`} style={{ flexDirection: 'column', alignItems: 'stretch', rowGap: 10 }}>
                <div className="editor-nav-row">
                  <div className={`${styles.panelTitleBlock} editor-nav-title`}>
                    <strong>{editingMock ? editingMock.name : '新建 Mock 接口'}</strong>
                    <span className={styles.panelMeta}>
                      <Icons.Layers size={11} />
                      {editingMock?.apiGroup || '未分组'}
                    </span>
                  </div>
                  <div className={`tabs editor-nav-tabs ${styles.tabsHead}`} style={{ pointerEvents: 'auto' }}>
                    <button className={`tab ${viewMode === 'design' ? 'active' : ''}`} onClick={() => setViewMode('design')}>
                      配置设计
                    </button>
                    <button className={`tab ${viewMode === 'run' ? 'active' : ''}`} disabled={!editingMock} onClick={() => setViewMode('run')}>
                      运行调试
                    </button>
                    <button className={`tab ${viewMode === 'dep' ? 'active' : ''}`} disabled={!editingMock} onClick={() => setViewMode('dep')}>
                      依赖关系
                    </button>
                  </div>
                  <div className={`${styles.panelHeadActions} editor-nav-actions`}>
                    <button className="btn btn-primary" disabled={saving} onClick={() => editorRef.current?.submit()}>
                      {saving ? '保存中…' : '保存'}
                    </button>
                    {editingMock && (
                      <button
                        className="btn btn-ghost btn-icon"
                        title="删除接口"
                        onClick={() => handleDelete(editingMock.id)}
                      >
                        <Icons.Trash size={18} style={{ color: 'var(--color-danger)' }} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {viewMode === 'design' ? (
                <div className={styles.panelBodyEmbedded}>
                  <MockEditor
                    key={editingMock?.id || 'new'}
                    ref={editorRef}
                    embedded
                    mock={editingMock}
                    saving={saving}
                    onSave={handleSave}
                    onClose={closeEditor}
                    onDirtyChange={setEditorDirty}
                  />
                </div>
              ) : viewMode === 'run' && editingMock ? (
                <div className={styles.panelBody}>
                  <MockRunPanel mock={editingMock} />
                </div>
              ) : (
                <div className={styles.panelBody} style={{ padding: '20px 24px' }}>
                  <DependencyPanel apiType="mock" apiId={editingMock?.id || ''} />
                </div>
              )}
            </>
          ) : (
            <div className={styles.emptyCenter}>
              <Icons.Box size={34} style={{ color: 'var(--color-text-muted)' }} />
              <strong>{detailLoadingId ? '正在加载接口详情…' : '从左侧选择接口，或新建一个'}</strong>
              <p>选中后在这里配置、调试和查看依赖关系。</p>
            </div>
          )}
        </main>
      </div>

      {groupVarsFor && (
        <GroupVarsModal
          groupName={groupVarsFor}
          onClose={() => setGroupVarsFor(null)}
          onSaveToast={showToast}
        />
      )}

      <ErrorDialog message={saveError} onClose={() => setSaveError(null)} />
      {confirmDialog}

      <ImportOpenApiDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onToast={showToast}
        onImported={() => void fetchMocks()}
      />

      <UnsavedChangesDialog
        open={unsavedGuard.dialogOpen}
        saving={unsavedGuard.saving}
        onCancel={unsavedGuard.closeDialog}
        onDiscard={() => void unsavedGuard.handleDiscard()}
        onSaveAndContinue={() => void unsavedGuard.handleSaveAndContinue()}
      />

      {toast && (
        <div className={`toast toast-${toast.type}`}>
          {toast.type === 'success' ? <Icons.Check size={18} /> : <Icons.Info size={18} />}
          {toast.message}
        </div>
      )}
    </>
  );
}
