'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import FormSelect from '@/components/FormSelect';
import { useEscClose } from '@/hooks/use-esc-close';
import type { AiDiagnoseResult } from '@/lib/types';
import styles from './ai-diagnose-dialog.module.css';

type WindowKey = '60' | '1440' | '10080';

const WINDOW_TABS: { key: WindowKey; label: string }[] = [
  { key: '60', label: '近 1 小时' },
  { key: '1440', label: '近 24 小时' },
  { key: '10080', label: '近 7 天' },
];

/** defaultWindowMinutes 与弹窗时间窗的白名单匹配；不匹配（如「全部时间」映射的 30 天）时回落 24 小时并提示 */
function normalizeWindow(minutes: number): WindowKey {
  return minutes === 60 || minutes === 1440 || minutes === 10080 ? (String(minutes) as WindowKey) : '1440';
}

interface ModelProfile {
  id: string;
  name: string;
  modelType: string;
  defaultModelId: string;
  modelIds: string[];
  isDefault: boolean;
}

interface AiDiagnoseDialogProps {
  open: boolean;
  mode: 'aggregate' | 'single';
  callId: string | null;
  callLabel: string | null;
  officialApiId: string;
  projectAppId?: string;
  defaultWindowMinutes: number;
  onClose: () => void;
}

export default function AiDiagnoseDialog({ open, mode, callId, callLabel, officialApiId, projectAppId, defaultWindowMinutes, onClose }: AiDiagnoseDialogProps) {
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profileId, setProfileId] = useState('');
  const [modelId, setModelId] = useState('');
  const [windowKey, setWindowKey] = useState<WindowKey>('1440');
  const [result, setResult] = useState<AiDiagnoseResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError(null);
    setRunning(false);
    setWindowKey(mode === 'aggregate' ? normalizeWindow(defaultWindowMinutes) : '1440');
    void (async () => {
      setProfilesLoading(true);
      try {
        const res = await fetch('/api/ai-models');
        const data = await res.json().catch(() => []);
        const chats = (Array.isArray(data) ? data : []).filter((item: ModelProfile) => item.modelType === 'chat');
        setProfiles(chats);
        const preferred = chats.find((item: ModelProfile) => item.isDefault) ?? chats[0];
        if (preferred) {
          setProfileId(preferred.id);
          setModelId(preferred.defaultModelId || preferred.modelIds?.[0] || '');
        } else {
          setProfileId('');
          setModelId('');
        }
      } catch {
        setProfiles([]);
      } finally {
        setProfilesLoading(false);
      }
    })();
  }, [open, mode, defaultWindowMinutes]);

  const run = useCallback(async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/official-call-logs/ai-diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: undefined,
          callId: mode === 'single' ? callId : undefined,
          officialApiId: mode === 'aggregate' ? officialApiId || undefined : undefined,
          projectAppId: mode === 'aggregate' ? projectAppId || undefined : undefined,
          windowMinutes: Number(windowKey),
          selectedModel: { profileId, modelId },
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body && typeof body === 'object' && 'error' in body ? String(body.error) : 'AI 诊断失败');
      }
      setResult(body as AiDiagnoseResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 诊断失败');
    } finally {
      setRunning(false);
    }
  }, [callId, mode, modelId, officialApiId, profileId, projectAppId, windowKey]);

  useEscClose(open, running, onClose);

  if (!open) return null;

  const activeProfile = profiles.find((item) => item.id === profileId);

  return (
    <div className={styles.overlay} onClick={running ? undefined : onClose} role="dialog" aria-modal="true" aria-label="AI 排查与优化建议">
      <div className={styles.dialog} onClick={(event) => event.stopPropagation()} tabIndex={-1} ref={(el) => { if (el && open) el.focus(); }}>
        <div className={styles.head}>
          <div className={styles.headText}>
            <strong>AI 排查与优化建议</strong>
            <span>
              {mode === 'single'
                ? `针对单条调用：${callLabel ?? callId ?? ''}`
                : `针对${[projectAppId ? '所选项目密钥' : '', officialApiId ? '所选接口' : ''].filter(Boolean).join('、') || '全部接口'}的调用统计（失败 / 耗时 / 并发）`}
            </span>
          </div>
          <button className={styles.closeBtn} type="button" aria-label="关闭" onClick={onClose} disabled={running}>
            <Icons.X size={15} />
          </button>
        </div>

        <div className={styles.configBar}>
          {mode === 'aggregate' && (
            <div className={styles.tabGroup}>
              {WINDOW_TABS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`${styles.tab} ${windowKey === item.key ? styles.tabActive : ''}`}
                  disabled={running}
                  onClick={() => setWindowKey(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
          <div className={styles.modelWrap}>
            {profilesLoading ? (
              <span className={styles.modelHint}>正在加载模型…</span>
            ) : profiles.length === 0 ? (
              <span className={styles.modelHint}>
                还没有对话模型，请先到 <Link href="/model-management" className={styles.modelLink}>模型管理</Link> 配置。
              </span>
            ) : (
              <>
                <FormSelect
                  className={styles.modelSelect}
                  value={profileId}
                  searchable
                  disabled={running}
                  onChange={(event) => {
                    const next = profiles.find((item) => item.id === event.target.value);
                    setProfileId(event.target.value);
                    setModelId(next?.defaultModelId || next?.modelIds?.[0] || '');
                  }}
                >
                  {profiles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.isDefault ? '（默认）' : ''}
                    </option>
                  ))}
                </FormSelect>
                {activeProfile && (activeProfile.modelIds?.length ?? 0) > 1 && (
                  <FormSelect className={styles.modelSelect} value={modelId} searchable disabled={running} onChange={(event) => setModelId(event.target.value)}>
                    {activeProfile.modelIds.map((id) => (
                      <option key={id} value={id}>{id}</option>
                    ))}
                  </FormSelect>
                )}
              </>
            )}
          </div>
          <button
            className={styles.runBtn}
            type="button"
            disabled={running || profilesLoading || profiles.length === 0}
            onClick={() => void run()}
          >
            {running ? '诊断中…' : '生成诊断'}
          </button>
        </div>

        <div className={styles.body}>
          {running && (
            <div className={styles.loading}>
              <div className={styles.spinner} />
              <p>正在结合调用统计与链路数据分析，通常需要几秒…</p>
            </div>
          )}
          {error && !running && <p className={styles.error}>{error}</p>}
          {result && !running && (
            <>
              <div className={styles.summary}>
                <Icons.Sparkles size={16} />
                <p>{result.message}</p>
              </div>
              {result.findings?.length > 0 && (
                <section className={styles.section}>
                  <h4 className={styles.sectionTitle}>问题定位</h4>
                  {result.findings.map((item, index) => (
                    <div key={index} className={`${styles.card} ${styles.findingCard}`}>
                      <strong>{item.title}</strong>
                      <p>{item.detail}</p>
                    </div>
                  ))}
                </section>
              )}
              {result.suggestions?.length > 0 && (
                <section className={styles.section}>
                  <h4 className={styles.sectionTitle}>优化建议</h4>
                  {result.suggestions.map((item, index) => (
                    <div key={index} className={`${styles.card} ${styles.suggestionCard}`}>
                      <strong>{item.title}</strong>
                      <p>{item.detail}</p>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
          {!running && !error && !result && (
            <div className={styles.empty}>
              <Icons.Sparkles size={26} strokeWidth={1.4} />
              <p>
                {mode === 'single'
                  ? '将把这条调用的链路、错误与接口当前配置交给 AI 分析，定位失败原因并给出修复/优化建议。'
                  : '将把时间窗内的调用统计（失败率、耗时分位、每分钟峰值、Top 错误、最慢调用与最近失败样本）连同接口配置交给 AI 分析。'}
              </p>
            </div>
          )}
        </div>

        <div className={styles.footer}>
          <span>AI 结论基于调用日志与当前配置快照，执行建议前请自行确认。</span>
          <button className={styles.closeFooterBtn} type="button" onClick={onClose} disabled={running}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
