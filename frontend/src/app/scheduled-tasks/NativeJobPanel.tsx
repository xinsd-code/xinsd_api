'use client';

import FormSelect from '@/components/FormSelect';
import { useState } from 'react';
import { Icons } from '@/components/Icons';
import { XxlJobGroup } from '@/lib/types';
import {
  BLOCK_OPTIONS,
  MISFIRE_OPTIONS,
  NativeJobDraft,
  ROUTE_OPTIONS,
} from '@/lib/xxl-jobs';
import styles from './page.module.css';
import TaskRunPanel from './TaskRunPanel';

interface NativeJobPanelProps {
  mode: 'create' | 'edit';
  title: string;
  running: boolean;
  draft: NativeJobDraft;
  groups: XxlJobGroup[];
  saving: boolean;
  onChange: (patch: Partial<NativeJobDraft>) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onToggle: () => void;
  jobId?: number | null;
  consoleUrl?: string;
}

export default function NativeJobPanel({
  mode,
  title,
  running,
  draft,
  groups,
  saving,
  onChange,
  onSave,
  onCancel,
  onDelete,
  onToggle,
  jobId,
  consoleUrl,
}: NativeJobPanelProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [pageTab, setPageTab] = useState<'config' | 'runs'>('config');

  const [previousJob, setPreviousJob] = useState({ jobId, mode });
  if (previousJob.jobId !== jobId || previousJob.mode !== mode) {
    setPreviousJob({ jobId, mode });
    setPageTab('config');
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <div className={styles.panelHeadLeft}>
          <div className={styles.panelTitle}>
            <strong>{mode === 'create' ? '新建调度任务' : title || '编辑调度任务'}</strong>
            <span>按 XXL-Job 的任务字段创建。接口入库和缓存请使用接口策略。</span>
          </div>
          {mode === 'edit' && jobId && consoleUrl && (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => window.open(`${consoleUrl.replace(/\/$/, '')}/joblog?jobId=${jobId}`, '_blank', 'noopener,noreferrer')}
            >
              <Icons.ExternalLink size={13} />
              打开此任务
            </button>
          )}
        </div>
        <div className={styles.panelHeadActions}>
          {mode === 'edit' && (
            <button className="btn btn-secondary" type="button" onClick={onToggle}>{running ? '停止' : '启动'}</button>
          )}
          <button className="btn btn-secondary" type="button" onClick={onCancel}>取消</button>
          <button className="btn btn-primary" type="button" disabled={saving} onClick={onSave}>{saving ? '保存中' : '保存'}</button>
          {mode === 'edit' && (
            <button
              className={`btn btn-secondary ${styles.delIconBtn}`}
              type="button"
              title="删除任务"
              aria-label="删除任务"
              onClick={onDelete}
            >
              <Icons.Trash size={15} />
            </button>
          )}
        </div>
      </div>
      <div className={styles.formTabs}>
        <button type="button" className={pageTab === 'config' ? styles.active : ''} onClick={() => setPageTab('config')}>
          <Icons.Settings size={14} />
          任务配置
        </button>
        <button type="button" className={pageTab === 'runs' ? styles.active : ''} disabled={mode !== 'edit' || !jobId} onClick={() => setPageTab('runs')}>
          <Icons.Clock size={14} />
          执行记录
        </button>
      </div>
      {pageTab === 'runs' && jobId ? (
        <div className={styles.panelBody}>
          <TaskRunPanel jobId={jobId} />
        </div>
      ) : (
      <div className={styles.panelBody}>
        <section className={styles.sectionCard}>
          <div className={styles.sectionTitle}><strong>基础配置</strong></div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              执行器
              <FormSelect className="form-select" value={draft.jobGroup} onChange={(event) => onChange({ jobGroup: event.target.value })}>
                <option value="">请选择</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{group.title || group.appname}</option>
                ))}
              </FormSelect>
            </label>
            <label className={styles.field}>
              任务描述
              <input className="form-input" value={draft.jobDesc} onChange={(event) => onChange({ jobDesc: event.target.value })} />
            </label>
            <label className={styles.field}>
              负责人
              <input className="form-input" value={draft.author} onChange={(event) => onChange({ author: event.target.value })} />
            </label>
            <label className={styles.field}>
              报警邮件
              <input className="form-input" value={draft.alarmEmail} placeholder="多个地址用逗号分隔" onChange={(event) => onChange({ alarmEmail: event.target.value })} />
            </label>
          </div>
        </section>
        <section className={styles.sectionCard}>
          <div className={styles.sectionTitle}><strong>调度配置</strong></div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              调度类型
              <FormSelect
                className="form-select"
                value={draft.scheduleType}
                onChange={(event) => onChange({
                  scheduleType: event.target.value === 'FIX_RATE' ? 'FIX_RATE' : 'CRON',
                  scheduleConf: event.target.value === 'FIX_RATE' ? '60' : '0 0 3 * * ?',
                })}
              >
                <option value="CRON">CRON</option>
                <option value="FIX_RATE">固定速度</option>
              </FormSelect>
            </label>
            <label className={styles.field}>
              {draft.scheduleType === 'CRON' ? 'Cron' : '间隔秒数'}
              <input className="form-input" value={draft.scheduleConf} onChange={(event) => onChange({ scheduleConf: event.target.value })} />
            </label>
          </div>
        </section>
        <section className={styles.sectionCard}>
          <div className={styles.sectionTitle}><strong>任务配置</strong></div>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              运行模式
              <input className="form-input" value="BEAN" readOnly />
            </label>
            <label className={styles.field}>
              JobHandler
              <input className="form-input" value={draft.executorHandler} placeholder="请输入 JobHandler" onChange={(event) => onChange({ executorHandler: event.target.value })} />
            </label>
            <label className={`${styles.field} ${styles.formSpan2}`}>
              任务参数
              <textarea className="form-textarea" rows={4} value={draft.executorParam} onChange={(event) => onChange({ executorParam: event.target.value })} />
            </label>
          </div>
        </section>
        <section className={styles.sectionCard}>
          <div className={styles.sectionTitle}>
            <strong>高级配置</strong>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setAdvancedOpen((open) => !open)}>
              {advancedOpen ? '收起' : '展开'}
            </button>
          </div>
          {advancedOpen && (
            <div className={styles.formGrid}>
              <label className={styles.field}>
                路由策略
                <FormSelect className="form-select" value={draft.executorRouteStrategy} onChange={(event) => onChange({ executorRouteStrategy: event.target.value })}>
                  {ROUTE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormSelect>
              </label>
              <label className={styles.field}>
                子任务 ID
                <input className="form-input" value={draft.childJobId} placeholder="多个 ID 用逗号分隔" onChange={(event) => onChange({ childJobId: event.target.value })} />
              </label>
              <label className={styles.field}>
                调度过期策略
                <FormSelect className="form-select" value={draft.misfireStrategy} onChange={(event) => onChange({ misfireStrategy: event.target.value })}>
                  {MISFIRE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormSelect>
              </label>
              <label className={styles.field}>
                阻塞处理策略
                <FormSelect className="form-select" value={draft.executorBlockStrategy} onChange={(event) => onChange({ executorBlockStrategy: event.target.value })}>
                  {BLOCK_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </FormSelect>
              </label>
              <label className={styles.field}>
                任务超时时间
                <input className="form-input" value={draft.executorTimeout} placeholder="单位秒，0 表示不限制" onChange={(event) => onChange({ executorTimeout: event.target.value })} />
              </label>
              <label className={styles.field}>
                失败重试次数
                <input className="form-input" value={draft.executorFailRetryCount} placeholder="0 表示不重试" onChange={(event) => onChange({ executorFailRetryCount: event.target.value })} />
              </label>
            </div>
          )}
          {!advancedOpen && <p className={styles.inlineHint}>默认使用第一个执行器、忽略过期调度、单机串行。超时和重试为 0。</p>}
        </section>
      </div>
      )}
    </div>
  );
}
