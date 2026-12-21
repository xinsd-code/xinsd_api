'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icons } from '@/components/Icons';
import styles from './page.module.css';

interface RunItem {
  id: number;
  status: string;
  triggerTime: string;
  handleTime: string;
  triggerMessage: string;
  handleMessage: string;
  reason: string;
}

interface RunReport {
  jobId: number;
  jobGroup: number;
  configUrl: string;
  logUrl: string;
  total: number;
  successCount: number;
  failCount: number;
  runningCount: number;
  runs: RunItem[];
}

interface RunDetail {
  id: number;
  status: string;
  triggerMessage: string;
  handleMessage: string;
  logContent: string;
}

function readableAnalysis(text: string) {
  return text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '· ');
}

function statusText(status: string) {
  if (status === 'success') return '成功';
  if (status === 'running') return '执行中';
  return '失败';
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? String((data as { error?: string }).error || '') : '';
    throw new Error(message || fallback);
  }
  return data as T;
}

function openPage(url: string) {
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export default function TaskRunPanel({ jobId }: { jobId: number }) {
  const [report, setReport] = useState<RunReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [detailError, setDetailError] = useState('');
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [triggering, setTriggering] = useState(false);
  /** “执行一次”后的延迟刷新定时器：组件卸载或切换任务时必须清理，避免旧任务数据覆盖新面板 */
  const refreshTimerRef = useRef<number | null>(null);
  /** 当前面板对应的任务 ID：响应到达时任务已切换则丢弃过期数据 */
  const currentJobIdRef = useRef(jobId);
  /** 请求序号：只允许最新一次 load 的响应写回状态 */
  const loadSeqRef = useRef(0);

  useEffect(() => {
    currentJobIdRef.current = jobId;
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [jobId]);

  const load = useCallback(async (reset: boolean) => {
    if (reset) {
      setOpenId(null);
      setDetail(null);
      setAnalysis('');
    }
    const requestSeq = ++loadSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await readJson<RunReport>(await fetch(`/api/scheduled-tasks/xxl-jobs/${jobId}/runs`), '获取执行记录失败');
      if (jobId !== currentJobIdRef.current || requestSeq !== loadSeqRef.current) {
        // 过期响应（任务已切换或有更新请求）：不写状态、不复位 loading
        return;
      }
      setReport(data);
      setLoading(false);
    } catch (reason) {
      if (jobId !== currentJobIdRef.current || requestSeq !== loadSeqRef.current) {
        return;
      }
      setError(reason instanceof Error ? reason.message : '获取执行记录失败');
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void load(true);
  }, [load]);

  const triggerOnce = async () => {
    setTriggering(true);
    setError('');
    try {
      await readJson(await fetch(`/api/scheduled-tasks/xxl-jobs/${jobId}/trigger`, { method: 'POST' }), '执行一次失败');
      await load(false);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void load(false);
      }, 3000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '执行一次失败');
    } finally {
      setTriggering(false);
    }
  };

  const openRun = async (id: number) => {
    if (openId === id) {
      setOpenId(null);
      setDetail(null);
      setAnalysis('');
      return;
    }
    setOpenId(id);
    setDetail(null);
    setDetailError('');
    setAnalysis('');
    try {
      const data = await readJson<RunDetail>(await fetch(`/api/scheduled-tasks/xxl-jobs/${jobId}/runs/${id}`), '获取执行详情失败');
      setDetail(data);
    } catch (reason) {
      setDetailError(reason instanceof Error ? reason.message : '获取执行详情失败');
    }
  };

  const analyze = async (id: number) => {
    setAnalyzing(true);
    setAnalysis('');
    try {
      const data = await readJson<{ analysis?: string }>(
        await fetch(`/api/scheduled-tasks/xxl-jobs/${jobId}/runs/${id}/analyze`, { method: 'POST' }),
        '分析失败',
      );
      setAnalysis(readableAnalysis(data.analysis || '模型没有返回分析'));
    } catch (reason) {
      setAnalysis(reason instanceof Error ? reason.message : '分析失败');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <section className={styles.sectionCard}>
      <div className={styles.sectionTitle}>
        <strong>执行记录</strong>
        <div className={styles.runActions}>
          <button className="btn btn-primary btn-sm" type="button" disabled={triggering} onClick={() => void triggerOnce()}>
            {triggering ? '执行中' : '执行一次'}
          </button>
          {report?.configUrl && (
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => openPage(report.configUrl)}>
              <Icons.ExternalLink size={13} />
              任务配置
            </button>
          )}
          {report?.logUrl && (
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => openPage(report.logUrl)}>
              <Icons.ExternalLink size={13} />
              调度日志
            </button>
          )}
        </div>
      </div>
      {loading && !report && <p className={styles.inlineHint}>正在读取 XXL-Job 的执行记录</p>}
      {error && <p className={styles.runError}>{error}</p>}
      <p className={styles.inlineHint}>执行一次会让 XXL-Job 立刻触发这个任务，结果记入下面的记录。</p>
      {report && (
        <>
          <div className={styles.runStats}>
            <div><span>总次数</span><strong>{report.total}</strong></div>
            <div><span>成功</span><strong>{report.successCount}</strong></div>
            <div><span>失败</span><strong>{report.failCount}</strong></div>
            <div><span>执行中</span><strong>{report.runningCount}</strong></div>
          </div>
          {report.runs.length === 0 && <p className={styles.inlineHint}>还没有调度记录。保存并启动后，到点执行的结果会出现在这里。</p>}
          <div className={styles.runList}>
            {report.runs.map((run) => (
              <div key={run.id} className={styles.runItem}>
                <button type="button" className={styles.runRow} onClick={() => void openRun(run.id)}>
                  <span className={run.status === 'success' ? styles.statusOk : run.status === 'running' ? styles.softBadge : styles.statusFail}>
                    {statusText(run.status)}
                  </span>
                  <span className={styles.runTime}>{run.triggerTime || '时间未知'}</span>
                  <span className={styles.runReason}>{run.reason || (run.status === 'success' ? '执行完成' : '没有返回原因')}</span>
                </button>
                {openId === run.id && (
                  <div className={styles.runDetail}>
                    {detailError && <p className={styles.runError}>{detailError}</p>}
                    {!detail && !detailError && <p className={styles.inlineHint}>正在读取日志</p>}
                    {detail && (
                      <>
                        {detail.triggerMessage && (
                          <div>
                            <div className={styles.runLabel}>调度信息</div>
                            <pre>{detail.triggerMessage}</pre>
                          </div>
                        )}
                        {detail.handleMessage && (
                          <div>
                            <div className={styles.runLabel}>执行结果</div>
                            <pre>{detail.handleMessage}</pre>
                          </div>
                        )}
                        <div>
                          <div className={styles.runLabel}>执行日志</div>
                          <pre>{detail.logContent || '调度中心没有返回日志正文'}</pre>
                        </div>
                        <div className={styles.runActions}>
                          <button className="btn btn-secondary btn-sm" type="button" disabled={analyzing} onClick={() => void analyze(run.id)}>
                            {analyzing ? '分析中' : 'AI 分析'}
                          </button>
                        </div>
                        {analysis && <div className={styles.analysis}>{analysis}</div>}
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
