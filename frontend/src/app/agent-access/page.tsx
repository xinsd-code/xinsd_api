'use client';

import { FormEvent, useEffect, useState } from 'react';
import FormSelect from '@/components/FormSelect';
import { Icons } from '@/components/Icons';
import styles from './page.module.css';

const resources = { datasources: '数据库源', mocks: 'Mock', clients: 'API 接入', 'db-apis': 'DB API', forwards: 'API 编排' };
const actions = { trial: '试运行', write: '写配置', publish: '发布及创建可调用路由' };
const scopes = [
  { key: 'resources', label: '资源范围', options: resources },
  { key: 'actions', label: '允许操作', options: actions },
];
type Token = { id: string; name: string; resources: string; actions: string; expiresAt: number };

async function request(path: string, init?: RequestInit) {
  const response = await fetch('/api/agent-access/tokens' + path, { cache: 'no-store', ...init });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '请求失败');
  return result;
}

export default function AgentAccess() {
  const [mode, setMode] = useState<'platform' | 'project'>('platform');
  const [projects, setProjects] = useState<{id: string; name: string; enabled: boolean; apiCount: number}[]>([]);
  const [projectId, setProjectId] = useState('');
  useEffect(() => {
    if (mode !== 'project') return;
    let active = true;
    fetch('/api/project-apps', {cache: 'no-store'}).then(async r => {
      if (!r.ok) throw new Error('项目列表加载失败');
      const rows = await r.json();
      if (active) { setProjects(rows); setProjectId(rows.find((p: {enabled: boolean}) => p.enabled)?.id || ''); }
    }).catch(e => { if (active) setMessage(e.message); });
    return () => { active = false; };
  }, [mode]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [secret, setSecret] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [base, setBase] = useState('');
  const refresh = async () => setTokens(await request(''));
  useEffect(() => { setBase(window.location.origin); refresh().catch(e => setMessage(e.message)); }, []);
  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const selected = data.getAll('resources');
    if (!selected.length) { setMessage('请至少选择一种资源'); return; }
    setBusy(true); setMessage(''); setSecret('');
    try {
      const result = await request('', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.get('name'), resources: selected, actions: data.getAll('actions') }) });
      setSecret(result.token); await refresh();
    } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function revoke(token: Token) {
    if (!window.confirm('撤销「' + token.name + '」后，使用它的 agent 将失去访问权限。继续撤销？')) return;
    setBusy(true);
    try { await request('/' + token.id, { method: 'DELETE' }); setSecret(''); await refresh(); setMessage('令牌已撤销'); }
    catch (e) { setMessage((e as Error).message); } finally { setBusy(false); }
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setMessage('已复制'); } catch { setMessage('请手动复制字段内容'); }
  }
  return <main className={styles.page}>
    <h1>Agent 接入</h1>
    <nav aria-label="Skill 类型">{(['platform','project'] as const).map(m =>
      <button key={m} aria-pressed={mode === m} onClick={() => {setMode(m); setMessage(''); setSecret('');}}>
        {m === 'platform' ? '平台操作 Skill' : '项目应用 Skill'}</button>)}</nav>
    <section><h2>{mode === 'platform' ? '安装平台操作 Skill' : '下载项目应用 Skill'}</h2>
      <p>{mode === 'platform' ? '用于配置数据源、接口和编排。解压到 Agent 的 skills 目录，并配置平台地址和管理令牌。' :
        '选择项目，下载包含该项目接口清单的 Skill。将项目密钥注入 XINSD_PROJECT_KEY，调用时使用 api-forge-key 请求头。'}</p>
      <label>平台地址<input readOnly value={base} /></label><button className="btn" onClick={() => copy(base)}>复制地址</button>
      {mode === 'project' && <div className={styles.projectRow}>
        <label htmlFor="skill-project">项目应用</label>
        <FormSelect id="skill-project" className={styles.projectSelect} value={projectId} onChange={e => setProjectId(e.target.value)}>
          <option value="">选择已启用的项目</option>
          {projects.map(p => <option key={p.id} value={p.id} disabled={!p.enabled}>
            {p.name} · {p.apiCount} 个接口{p.enabled ? '' : ' · 已停用'}
          </option>)}
        </FormSelect>
        <a className={styles.manageLink} href="/project-apps">管理项目与密钥<Icons.ChevronRight size={15} aria-hidden="true" /></a>
      </div>}
      <div>{(mode === 'platform' || projectId) && <a className="btn btn-primary" href={mode === 'platform' ? '/api/agent-access/skill.zip' : '/api/agent-access/projects/' + encodeURIComponent(projectId) + '/skill.zip'} download>下载{mode === 'platform' ? '平台操作' : '项目应用'} Skill</a>}</div>
    </section>
    {mode === 'platform' && <><form onSubmit={issue}><h2>签发管理令牌</h2>
      <p>新令牌永久有效，可在下方随时撤销。</p>
      <label>令牌名称<input name="name" required maxLength={120} placeholder="例如，订单联调助手" /></label>
      {scopes.map(({ key, label, options }) => {
        return <fieldset key={key}><legend>{label}</legend>{Object.entries(options).map(([value,text]) =>
          <label key={value}><input type="checkbox" name={key} value={value} />{text}</label>)}</fieldset>;
      })}
      <button className="btn btn-primary" disabled={busy}>创建令牌</button>
      {secret && <div><label>令牌仅在本次签发后显示<input value={secret} readOnly autoComplete="off" /></label>
        <button type="button" className="btn" onClick={() => copy(secret)}>复制令牌</button>
        <button type="button" className="btn" onClick={() => setSecret('')}>隐藏</button></div>}</form>

    <section><h2>已签发令牌</h2>{tokens.length === 0 && <p>暂无令牌</p>}{tokens.map(t =>
      <article key={t.id}><strong>{t.name}</strong><span>{t.resources.split(',').map(k=>resources[k as keyof typeof resources]).join('、')}</span>
        <span>{t.actions.split(',').map(k=>actions[k as keyof typeof actions]).join('、') || '只读'}</span>
        <time>{t.expiresAt === 0 ? '永久有效' : new Date(t.expiresAt * 1000).toLocaleString() + ' 到期'}</time><button className="btn" disabled={busy} onClick={() => revoke(t)}>撤销</button></article>)}</section></>}
    <p role="status">{message}</p>
  </main>;
}
