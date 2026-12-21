'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

/** 后端 SessionFilter 会话过期 401 响应体里的标记文本 */
const SESSION_EXPIRED_MARKER = '/api/auth/init';
/** 会话初始化/登录接口自己处理未登录态，不参与全局过期拦截 */
const AUTH_PATHS = ['/api/auth/init', '/api/auth/login'];

type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

let fetchPatched = false;

/** 保存最初的原生 fetch：dev HMR 会重新执行本模块，始终从原生版本包装，避免补丁层层叠加 */
const globalScope = typeof window === 'undefined' ? undefined : (window as unknown as { __apiforgeOriginalFetch?: typeof fetch });

/**
 * 全局只补丁一次 fetch：任何业务接口返回「会话过期」401 时通知门控切回登录页。
 * 嗅探响应体是异步克隆读取，不阻塞也不影响调用方拿到原始响应。
 */
function patchFetchOnce() {
  if (fetchPatched || !globalScope) return;
  fetchPatched = true;
  if (!globalScope.__apiforgeOriginalFetch) {
    globalScope.__apiforgeOriginalFetch = window.fetch.bind(window);
  }
  const originalFetch = globalScope.__apiforgeOriginalFetch;
  window.fetch = async (...args) => {
    const res = await originalFetch(...args);
    if (res.status === 401) {
      const url = typeof args[0] === 'string' ? args[0] : args[0] instanceof Request ? args[0].url : '';
      const isAuthCall = AUTH_PATHS.some((path) => url.includes(path));
      if (!isAuthCall) {
        void res
          .clone()
          .json()
          .then((payload) => {
            const message =
              payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : '';
            if (message.includes(SESSION_EXPIRED_MARKER)) {
              sessionExpiredListeners.forEach((listener) => listener());
            }
          })
          .catch(() => {
            // 非 JSON 的 401 与会话过期无关
          });
      }
    }
    return res;
  };
}

/**
 * 会话门控：
 * 1. 先调 /api/auth/init 建立匿名会话（后端未启用登录时）再渲染页面，避免页面挂载时的请求与会话初始化竞态；
 * 2. 后端配置了 APP_ADMIN_PASSWORD 时 init 返回 401，展示登录页，登录成功后再渲染应用；
 * 3. 使用中会话过期（业务接口返回 401 过期文案）时，自动切回口令输入页，重新登录后页面重新挂载并刷新数据。
 */
export default function AuthInit({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'pending' | 'ready' | 'login'>('pending');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const init = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/init', { credentials: 'include' });
      return res.ok;
    } catch {
      // 网络错误时仍放行渲染，由各页面自身的错误提示兜底
      return true;
    }
  }, []);

  useEffect(() => {
    patchFetchOnce();
    const onSessionExpired = () => {
      setPassword('');
      setError('会话已过期，未保存的修改将丢失，请重新输入访问口令');
      setStatus('login');
    };
    sessionExpiredListeners.add(onSessionExpired);
    return () => {
      sessionExpiredListeners.delete(onSessionExpired);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void init().then((ok) => {
      if (cancelled) return;
      setStatus(ok ? 'ready' : 'login');
    });
    return () => {
      cancelled = true;
    };
  }, [init]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        setError((payload && typeof payload === 'object' && 'error' in payload && payload.error) ? String(payload.error) : '登录失败');
        return;
      }
      setStatus('ready');
    } catch {
      setError('登录失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'pending') {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-subtle)' }}>
        正在初始化会话…
      </div>
    );
  }

  if (status === 'login') {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg-subtle)' }}>
        <form
          onSubmit={handleLogin}
          style={{
            width: 360,
            padding: 32,
            background: 'white',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-xl)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            boxShadow: 'var(--shadow-lg, 0 8px 32px rgba(0,0,0,0.08))',
          }}
        >
          <div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>API Forge</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 4 }}>当前环境已启用访问口令，请登录后继续。</div>
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>访问口令</span>
            <input
              className="form-input"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入访问口令"
            />
          </label>
          {error && <div style={{ fontSize: 13, color: 'var(--color-danger)' }}>{error}</div>}
          <button className="btn btn-primary" type="submit" disabled={submitting || !password}>
            {submitting ? '登录中…' : '登录'}
          </button>
        </form>
      </div>
    );
  }

  return <>{children}</>;
}
