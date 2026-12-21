'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePageHelp, type PageSnapshot } from './PageHelpContext';
import styles from '@/app/platform-help/page.module.css';

type Source = { chapter: string; section: string; text: string };
type Message = { role: 'user' | 'assistant'; content: string; sources?: Source[]; proposal?: { revision: string; before: Record<string,string>; changes: Record<string,string> }; applied?: boolean };
const examples = ['怎么把数据库查询发布为 DB API？', 'Mock 接口如何生成调用密钥？', '编排版本发布后什么时候生效？'];

export default function PlatformHelpChat({ page, close }: { page?: string; close?: () => void }) {
  const help = usePageHelp();
  const [notice, setNotice] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const tail = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { tail.current?.scrollIntoView({ block: 'nearest' }); }, [messages, pending, error]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || active.current) return;
    const editor = page ? help?.getEditor() : null;
    const snapshot: PageSnapshot | undefined = page ? editor?.snapshot ?? { page, subject: '', error: '', fields: {} } : undefined;
    const liveDiagnosis = help?.getDiagnosis();
    const context = snapshot && liveDiagnosis ? { ...snapshot, error: [snapshot.error,liveDiagnosis].filter(Boolean).join('\n').slice(0,6000) } : snapshot;
    setNotice('');
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError('');
    setDraft('');
    const next: Message[] = [...messages, { role: 'user', content: question }];
    setMessages(next);
    try {
      const response = await fetch('/api/platform-help/chat', {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, context, history: messages.slice(-8).map(m => ({ role: m.role, content: m.content.slice(0, 4000) })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '暂时无法回答，请重试。');
      const proposal = editor && data.changes && Object.keys(data.changes).length
        ? { revision: editor.revision, before: editor.snapshot.fields, changes: data.changes } : undefined;
      setMessages([...next, { role: 'assistant', content: data.answer, sources: data.sources, proposal }]);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : '请求失败，请重试。');
      setMessages(messages);
      setDraft(question);
    } finally {
      if (!controller.signal.aborted) { active.current = null; setPending(false); }
    }
  }

  function apply(index: number) {
    const proposal = messages[index].proposal;
    const current = help?.getEditor();
    if (!proposal || !current || current.revision !== proposal.revision) {
      setNotice('当前草稿已变化，请根据最新内容重新提问。'); return;
    }
    try {
      current.apply(proposal.changes);
      setMessages(previous => previous.map((m,i) => i === index ? { ...m, applied: true } : m));
      setNotice('已写入当前草稿。关闭问答后可以检查并试跑。');
    } catch (err) { setNotice(err instanceof Error ? err.message : '修改格式无效'); }
  }

  return <section className={styles.page} aria-labelledby="help-title">
    <header className={styles.heading}><div><h1 id="help-title">平台问答</h1><p>{page ? '当前页面 · ' + page : '根据 API Forge 使用手册回答操作问题。'}</p></div>
      {messages.length > 0 && <button className={styles.reset} disabled={pending} onClick={() => {
        setMessages([]); setDraft(''); setError(''); setNotice(''); input.current?.focus();
      }}>新对话</button>}
      {close && <button className={styles.reset} onClick={close}>关闭</button>}
    </header>
    <div className={styles.thread} role="log" aria-label="问答记录" aria-live="polite">
      {!messages.length && <div className={styles.start}><h2>你想了解哪个操作？</h2>
        {(page === 'API 编排' || page === '自然语言取数' ? ['请根据当前报错修复草稿', ...examples.slice(0,1)] : examples).map(question => <button key={question} onClick={() => send(question)}>{question}<span aria-hidden>↗</span></button>)}
      </div>}
      {messages.map((m, i) => <article key={i} className={m.role === 'user' ? styles.question : styles.answer}>
        <strong>{m.role === 'user' ? '你' : '平台助手'}</strong><p>{m.content}</p>
        {m.proposal && <div className={styles.change}><h3>建议修改</h3>{Object.entries(m.proposal.changes).map(([key,value]) =>
          <div key={key}><strong>{key}</strong><pre>原值　{m.proposal!.before[key] || '（空）'}{'\n'}改为　{value || '（空）'}</pre></div>)}
          <button className={styles.reset} disabled={pending || m.applied} onClick={() => apply(i)}>{m.applied ? '已应用' : '应用到当前草稿'}</button></div>}
        {!!m.sources?.length && <div className={styles.sources}><h3>参考手册</h3>{m.sources.map((source, n) =>
          <details key={n}><summary>[{n + 1}] {source.chapter} · {source.section}</summary><pre>{source.text}</pre></details>)}</div>}
      </article>)}
      {notice && <p role="status">{notice}</p>}
      {pending && <p className={styles.status}>正在查阅手册并生成回答…</p>}
      {error && <p role="alert" className={styles.error}>{error} {error.includes('模型管理') && <Link href="/model-management" onClick={close}>前往模型管理</Link>}</p>}
      <div ref={tail}/>
    </div>
    <form className={styles.composer} onSubmit={e => { e.preventDefault(); void send(draft); }}>
      <textarea ref={input} aria-label="平台使用问题" placeholder="询问平台操作，或继续追问…" value={draft} maxLength={2000}
        disabled={pending} rows={2} onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
          e.preventDefault(); void send(draft);
        } }} />
      <button type="submit" disabled={pending || !draft.trim()}>发送</button>
    </form>
  </section>;
}
