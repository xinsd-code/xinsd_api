'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { copyTextToClipboard } from '@/lib/clipboard';
import { Icons } from '@/components/Icons';
import { useConfirm } from '@/components/ConfirmDialog';
import { buildCurlCommands } from '@/lib/curl';
import styles from './page.module.css';
import QuotaEditor from './QuotaEditor';

interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  key: string;
  enabled?: boolean;
  apiCount: number;
}

interface ProjectApi {
  id: string;
  officialApiId: string;
  name: string;
  method: string;
  externalPath: string;
  sourceType: string;
  enabled: boolean;
  stream: boolean;
  qps: number | null;
  qpm: number | null;
  dailyLimit: number | null;
  concurrentLimit: number | null;
}

interface ProjectDetail extends ProjectSummary {
  apis: ProjectApi[];
  /** 仅 create/rotate-key 响应携带一次的明文密钥 */
  apiKey?: string;
}

interface OfficialOption {
  id: string;
  name: string;
  method: string;
  externalPath: string;
  enabled: boolean;
}

function maskKey(key: string) {
  if (key.length <= 10) return '••••••••';
  return `${key.slice(0, 4)} · ${'•'.repeat(6)} · ${key.slice(-4)}`;
}

async function readError(res: Response, fallback: string) {
  const body = await res.json().catch(() => ({}));
  return typeof body.error === 'string' && body.error ? body.error : fallback;
}

export default function ProjectAppsPage() {
  const router = useRouter();
  const { confirm, confirmDialog } = useConfirm();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailEpoch = useRef(0);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [picking, setPicking] = useState(false);
  const [officials, setOfficials] = useState<OfficialOption[]>([]);
  const [pickQuery, setPickQuery] = useState('');
  /** 创建/重置后一次性展示的明文密钥；关闭或切换项目后不再可见 */
  const [oneTimeKey, setOneTimeKey] = useState<string | null>(null);
  const [curlMenu, setCurlMenu] = useState<{ api: ProjectApi; top: number; left: number } | null>(null);
  const [jumpApi, setJumpApi] = useState<ProjectApi | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const loadProjects = useCallback(() => fetch('/api/project-apps')
    .then(async (res) => {
      if (!res.ok) throw new Error(await readError(res, '加载项目应用失败'));
      return res.json();
    })
    .then((data) => setProjects(Array.isArray(data) ? data : [])), []);

  const loadDetail = useCallback((id: string, epoch: number) => fetch(`/api/project-apps/${id}`)
    .then(async (res) => {
      if (detailEpoch.current !== epoch) return;
      if (!res.ok) throw new Error(await readError(res, '加载项目失败'));
      return res.json() as Promise<ProjectDetail>;
    })
    .then((data) => {
      if (!data || detailEpoch.current !== epoch) return;
      setDetail(data);
    }), []);

  const selectProject = (id: string | null) => {
    if (id === selectedId) return;
    detailEpoch.current += 1;
    setSelectedId(id);
    setDetail(null);
    setOneTimeKey(null);
    setCurlMenu(null);
  };

  useEffect(() => {
    loadProjects()
      .catch((error: Error) => showToast(error.message, 'error'))
      .finally(() => setLoading(false));
  }, [loadProjects, showToast]);

  useEffect(() => {
    if (!selectedId) return;
    const epoch = detailEpoch.current;
    loadDetail(selectedId, epoch).catch((error: Error) => {
      if (detailEpoch.current === epoch) showToast(error.message, 'error');
    });
  }, [loadDetail, selectedId, showToast]);

  useEffect(() => {
    if (!curlMenu) return;
    const close = () => setCurlMenu(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [curlMenu]);

  const visibleProjects = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return projects;
    return projects.filter((item) => item.name.toLowerCase().includes(text));
  }, [projects, query]);

  const createProject = async () => {
    const res = await fetch('/api/project-apps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    if (!res.ok) {
      showToast(await readError(res, '创建失败'), 'error');
      return;
    }
    const created: ProjectDetail = await res.json();
    setCreating(false);
    setName('');
    setDescription('');
    await loadProjects();
    selectProject(created.id);
    setOneTimeKey(created.apiKey ?? null);
    showToast('项目应用已创建，密钥明文仅此一次展示，请立即复制保存');
  };

  const toggleProject = async () => {
    if (!detail) return;
    const epoch = detailEpoch.current;
    const project = detail;
    const turningOff = project.enabled !== false;
    if (turningOff && !(await confirm({
      title: '关闭项目',
      message: `关闭「${project.name}」后，这把 api-forge-key 立即失效，已绑定的正式接口将不能再调用。`,
      confirmText: '关闭项目',
      danger: true,
    }))) return;
    if (detailEpoch.current !== epoch) return;
    const res = await fetch(`/api/project-apps/${project.id}/toggle`, { method: 'POST' });
    if (detailEpoch.current !== epoch) return;
    if (!res.ok) {
      showToast(await readError(res, '切换失败'), 'error');
      return;
    }
    const next: ProjectDetail = await res.json();
    if (detailEpoch.current !== epoch) return;
    setDetail(next);
    await loadProjects();
    showToast(next.enabled === false ? '项目已关闭，密钥已失效' : '项目已开启，密钥恢复有效');
  };

  const rotateKey = async () => {
    if (!detail) return;
    const epoch = detailEpoch.current;
    const project = detail;
    if (!(await confirm({
      title: '重置密钥',
      message: '重置后旧的 api-forge-key 立即失效，所有正在使用它的调用都会失败。新密钥只在确认后签发，此操作不能撤销。',
      confirmText: '确认重置',
      danger: true,
    }))) return;
    if (detailEpoch.current !== epoch) return;
    const res = await fetch(`/api/project-apps/${project.id}/rotate-key`, { method: 'POST' });
    if (detailEpoch.current !== epoch) return;
    if (!res.ok) {
      showToast(await readError(res, '重置失败'), 'error');
      return;
    }
    const next: ProjectDetail = await res.json();
    if (detailEpoch.current !== epoch) return;
    setDetail(next);
    setOneTimeKey(next.apiKey ?? null);
    await loadProjects();
    showToast('密钥已重置，旧密钥已失效，明文仅此一次展示');
  };

  const removeProject = async () => {
    if (!detail) return;
    const epoch = detailEpoch.current;
    const project = detail;
    if (!(await confirm({ message: `删除项目「${project.name}」后，这把 api-forge-key 立即失效。`, danger: true, confirmText: '删除项目' }))) return;
    if (detailEpoch.current !== epoch) return;
    const res = await fetch(`/api/project-apps/${project.id}`, { method: 'DELETE' });
    if (detailEpoch.current !== epoch) return;
    if (!res.ok) {
      showToast(await readError(res, '删除失败'), 'error');
      return;
    }
    selectProject(null);
    await loadProjects();
    showToast('项目应用已删除');
  };

  const openPicker = async () => {
    const res = await fetch('/api/official-apis');
    if (!res.ok) {
      showToast(await readError(res, '加载正式接口失败'), 'error');
      return;
    }
    const data = await res.json();
    setOfficials(Array.isArray(data) ? data : []);
    setPickQuery('');
    setPicking(true);
  };

  const boundIds = new Set(detail?.apis.map((api) => api.officialApiId) ?? []);
  const pickable = officials.filter((item) => {
    if (boundIds.has(item.id)) return false;
    const text = pickQuery.trim().toLowerCase();
    if (!text) return true;
    return item.name.toLowerCase().includes(text) || item.externalPath.toLowerCase().includes(text);
  });

  const addOfficial = async (officialApiId: string) => {
    if (!detail) return;
    const epoch = detailEpoch.current;
    const projectId = detail.id;
    const res = await fetch(`/api/project-apps/${projectId}/apis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ officialApiId }),
    });
    if (detailEpoch.current !== epoch) return;
    if (!res.ok) {
      showToast(await readError(res, '添加失败'), 'error');
      return;
    }
    setPicking(false);
    await loadDetail(projectId, epoch);
    if (detailEpoch.current !== epoch) return;
    await loadProjects();
    showToast('已绑定正式接口');
  };

  const removeApi = async (api: ProjectApi) => {
    if (!detail) return;
    const epoch = detailEpoch.current;
    const projectId = detail.id;
    if (!(await confirm({ message: `从项目中移除「${api.name}」？这把密钥将不能再调用它。`, danger: true, confirmText: '移除' }))) return;
    if (detailEpoch.current !== epoch) return;
    const res = await fetch(`/api/project-apps/${projectId}/apis/${api.officialApiId}`, { method: 'DELETE' });
    if (detailEpoch.current !== epoch) return;
    if (!res.ok) {
      showToast(await readError(res, '移除失败'), 'error');
      return;
    }
    await loadDetail(projectId, epoch);
    if (detailEpoch.current !== epoch) return;
    await loadProjects();
    showToast('已移除');
  };

  const copyText = async (text: string, message: string) => {
    try {
      await copyTextToClipboard(text);
      showToast(message);
    } catch {
      showToast('复制失败', 'error');
    }
  };

  const copyCurl = async (api: ProjectApi, variant: 'unix' | 'windows') => {
    if (!detail) return;
    const commands = buildCurlCommands({
      method: api.method,
      url: `${window.location.origin}${api.externalPath}`,
      params: [],
      headers: [{ key: 'api-forge-key', value: detail.key }],
    });
    setCurlMenu(null);
    await copyText(variant === 'windows' ? commands.windows : commands.unix, variant === 'windows' ? 'cURL-Windows 已复制' : 'cURL 已复制');
  };

  const openCurlMenu = (api: ProjectApi, event: MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setCurlMenu({
      api,
      top: rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 168)),
    });
  };

  const openDetail = (target: 'page' | 'blank') => {
    if (!jumpApi) return;
    const href = `/official-api/${jumpApi.officialApiId}`;
    setJumpApi(null);
    if (target === 'blank') {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    router.push(href);
  };

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <strong>项目应用</strong>
          <span>管理项目授权、接口绑定与调用配额</span>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => setCreating(true)}>
          <Icons.Plus size={16} />
          新建项目
        </button>
      </div>

      <div className={styles.body}>
        <aside className={styles.rail}>
          <div className={styles.railHead}>
            <input className="form-input" placeholder="搜索项目" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          {loading ? <div className={styles.empty}>正在加载…</div> : visibleProjects.length === 0 ? <div className={styles.empty}>还没有项目应用</div> : (
            <div className={styles.projectList}>
              {visibleProjects.map((item) => {
                const enabled = item.enabled !== false;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.project} ${item.id === selectedId ? styles.projectActive : ''}`}
                    onClick={() => selectProject(item.id)}
                  >
                    <span className={styles.projectTop}>
                      <span className={styles.projectName} title={item.name}>{item.name}</span>
                      <span className={enabled ? styles.statusOn : styles.statusOff}>{enabled ? '已启用' : '已停用'}</span>
                    </span>
                    <span className={styles.projectMeta}>{item.apiCount} 个正式接口</span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className={styles.panel}>
          {!detail ? (
            <div className={styles.empty}>选择左侧项目，或新建一个项目应用</div>
          ) : (
            <>
              <div className={styles.panelHead}>
                <div className={styles.panelIdentity}>
                  <div className={styles.panelTitleRow}>
                    <h2>{detail.name}</h2>
                    <div className={styles.enableSwitch}>
                      <button
                        type="button"
                        className={`status-toggle ${detail.enabled === false ? '' : 'active'}`}
                        aria-pressed={detail.enabled !== false}
                        aria-label={detail.enabled === false ? '启用项目' : '停用项目'}
                        title={detail.enabled === false ? '启用项目，恢复密钥' : '停用项目，使密钥失效'}
                        onClick={() => void toggleProject()}
                      />
                      <span>{detail.enabled === false ? '已停用' : '已启用'}</span>
                    </div>
                  </div>
                  {detail.description && <p>{detail.description}</p>}
                </div>
                <div className={styles.panelActions}>
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => void openPicker()}><Icons.Plus size={13} />添加接口</button>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => void removeProject()}>删除项目</button>
                </div>
              </div>
              <div className={`${styles.keyPlate} ${detail.enabled === false ? styles.keyPlateOff : ''}`}>
                {oneTimeKey ? (
                  <>
                    <div className={styles.keyBody}>
                      <span className={styles.keyLabel}>api-forge-key · 明文仅展示一次</span>
                      <code className={styles.keyValue}>{oneTimeKey}</code>
                    </div>
                    <div className={styles.keyActions}>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => void copyText(oneTimeKey, '密钥已复制')}>复制</button>
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => setOneTimeKey(null)}>我已保存</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className={styles.keyBody}>
                      <span className={styles.keyLabel}>api-forge-key</span>
                      <code className={`${styles.keyValue} ${styles.keyMasked}`}>{maskKey(detail.key)}</code>
                    </div>
                    <div className={styles.keyActions}>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        disabled
                        title="密钥明文仅在创建或重置时展示一次，如需再次获取请重置密钥"
                      >
                        复制
                      </button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => void rotateKey()}>重置</button>
                    </div>
                  </>
                )}
              </div>
              <div className={styles.sectionHead}>
                <strong>已绑定接口 <span>{detail.apis.length}</span></strong>
                <details className={styles.quotaHelp}>
                  <summary>配额说明</summary>
                  <p>留空不限，0 禁用。放行请求（含失败响应）计入每日额度，上海时间零点重置。项目密钥仅用于已绑定的 /open 接口。</p>
                </details>
              </div>
              {detail.apis.length === 0 ? <div className={styles.empty}>还没有绑定正式接口</div> : (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">接口</th>
                      <th scope="col">调用配额</th>
                      <th scope="col">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.apis.map((api) => (
                      <tr key={api.id}>
                        <td>
                          <div className={styles.apiIdentity}>
                            <span className={`method-badge method-${api.method.toLowerCase()}`}>{api.method}</span>
                            <strong title={api.name}>{api.name}</strong>
                            {!api.enabled && <span className={styles.projectMeta}>已下架</span>}
                            {api.stream && <span className={styles.projectMeta}>流式</span>}
                          </div>
                          <div className={styles.path} title={api.externalPath}>{api.externalPath}</div>
                        </td>
                        <td>
                          <QuotaEditor key={`${detail.id}:${api.id}`} projectId={detail.id} api={api} />
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setJumpApi(api)}>详情</button>
                            <button className="btn btn-ghost btn-sm" type="button" onClick={(event) => openCurlMenu(api, event)}>cURL</button>
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => void removeApi(api)}>移除</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>
      </div>

      {creating && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h3>新建项目应用</h3>
            <label className={styles.field}>
              名称
              <input className="form-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如 移动端" />
            </label>
            <label className={styles.field}>
              说明
              <textarea className="form-textarea" rows={3} value={description} onChange={(event) => setDescription(event.target.value)} />
            </label>
            <div className={styles.dialogActions}>
              <button className="btn btn-secondary" type="button" onClick={() => setCreating(false)}>取消</button>
              <button className="btn btn-primary" type="button" onClick={() => void createProject()}>创建并签发密钥</button>
            </div>
          </div>
        </div>
      )}

      {picking && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h3>添加正式接口</h3>
            <input className="form-input" placeholder="搜索正式接口" value={pickQuery} onChange={(event) => setPickQuery(event.target.value)} />
            <div className={styles.picker} style={{ marginTop: 12 }}>
              {pickable.length === 0 ? <div className={styles.empty}>没有可添加的正式接口</div> : pickable.map((item) => (
                <button key={item.id} type="button" onClick={() => void addOfficial(item.id)}>
                  <span className={`method-badge method-${item.method.toLowerCase()}`}>{item.method}</span>
                  <span>
                    <strong>{item.name}</strong>
                    <div className={styles.path}>{item.externalPath}</div>
                  </span>
                </button>
              ))}
            </div>
            <div className={styles.dialogActions}>
              <button className="btn btn-secondary" type="button" onClick={() => setPicking(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {jumpApi && (
        <div className={styles.overlay}>
          <div className={styles.dialog}>
            <h3>打开接口详情</h3>
            <p className={styles.jumpText}>「{jumpApi.name}」要在当前页面打开，还是新开一个页面？</p>
            <div className={styles.dialogActions}>
              <button className="btn btn-secondary" type="button" onClick={() => setJumpApi(null)}>取消</button>
              <button className="btn btn-secondary" type="button" onClick={() => openDetail('page')}>本页打开</button>
              <button className="btn btn-primary" type="button" onClick={() => openDetail('blank')}>新页面打开</button>
            </div>
          </div>
        </div>
      )}

      {curlMenu && createPortal(
        <div
          className={styles.curlMenu}
          style={{ top: curlMenu.top, left: curlMenu.left }}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button type="button" onClick={() => void copyCurl(curlMenu.api, 'unix')}>cURL</button>
          <button type="button" onClick={() => void copyCurl(curlMenu.api, 'windows')}>cURL-Windows</button>
        </div>,
        document.body,
      )}

      {toast && <div className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : ''}`}>{toast.message}</div>}
      {confirmDialog}
    </div>
  );
}
