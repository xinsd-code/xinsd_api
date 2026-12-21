import { XxlNativeJob } from './types';

export const ROUTE_OPTIONS = [
  ['FIRST', '第一个'],
  ['LAST', '最后一个'],
  ['ROUND', '轮询'],
  ['RANDOM', '随机'],
  ['CONSISTENT_HASH', '一致性 HASH'],
  ['LEAST_FREQUENTLY_USED', '最不经常使用'],
  ['LEAST_RECENTLY_USED', '最近最久未曾使用'],
  ['FAILOVER', '故障转移'],
  ['BUSYOVER', '忙碌转移'],
  ['SHARDING_BROADCAST', '分片广播'],
] as const;

export const MISFIRE_OPTIONS = [
  ['DO_NOTHING', '忽略'],
  ['FIRE_ONCE_NOW', '立即执行一次'],
] as const;

export const BLOCK_OPTIONS = [
  ['SERIAL_EXECUTION', '单机串行'],
  ['DISCARD_LATER', '丢弃后续调度'],
  ['COVER_EARLY', '覆盖之前调度'],
] as const;

export interface NativeJobDraft {
  jobGroup: string;
  jobDesc: string;
  author: string;
  alarmEmail: string;
  scheduleType: 'CRON' | 'FIX_RATE';
  scheduleConf: string;
  executorHandler: string;
  executorParam: string;
  executorRouteStrategy: string;
  childJobId: string;
  misfireStrategy: string;
  executorBlockStrategy: string;
  executorTimeout: string;
  executorFailRetryCount: string;
}

export function createEmptyNativeJobDraft(jobGroup = ''): NativeJobDraft {
  return {
    jobGroup,
    jobDesc: '',
    author: '',
    alarmEmail: '',
    scheduleType: 'CRON',
    scheduleConf: '0 0 3 * * ?',
    executorHandler: '',
    executorParam: '',
    executorRouteStrategy: 'FIRST',
    childJobId: '',
    misfireStrategy: 'DO_NOTHING',
    executorBlockStrategy: 'SERIAL_EXECUTION',
    executorTimeout: '0',
    executorFailRetryCount: '0',
  };
}

export function nativeJobToDraft(job: XxlNativeJob): NativeJobDraft {
  return {
    jobGroup: String(job.jobGroup || ''),
    jobDesc: job.jobDesc || '',
    author: job.author || '',
    alarmEmail: job.alarmEmail || '',
    scheduleType: job.scheduleType === 'FIX_RATE' ? 'FIX_RATE' : 'CRON',
    scheduleConf: job.scheduleConf || '',
    executorHandler: job.executorHandler || '',
    executorParam: job.executorParam || '',
    executorRouteStrategy: job.executorRouteStrategy || 'FIRST',
    childJobId: job.childJobId || '',
    misfireStrategy: job.misfireStrategy || 'DO_NOTHING',
    executorBlockStrategy: job.executorBlockStrategy || 'SERIAL_EXECUTION',
    executorTimeout: String(job.executorTimeout ?? 0),
    executorFailRetryCount: String(job.executorFailRetryCount ?? 0),
  };
}

export function toNativeJobInput(draft: NativeJobDraft) {
  return {
    jobGroup: Number(draft.jobGroup),
    jobDesc: draft.jobDesc.trim(),
    author: draft.author.trim(),
    alarmEmail: draft.alarmEmail.trim(),
    scheduleType: draft.scheduleType,
    scheduleConf: draft.scheduleConf.trim(),
    executorHandler: draft.executorHandler.trim(),
    executorParam: draft.executorParam,
    executorRouteStrategy: draft.executorRouteStrategy,
    childJobId: draft.childJobId.trim(),
    misfireStrategy: draft.misfireStrategy,
    executorBlockStrategy: draft.executorBlockStrategy,
    executorTimeout: Number(draft.executorTimeout || 0),
    executorFailRetryCount: Number(draft.executorFailRetryCount || 0),
  };
}

export function validateNativeJobDraft(draft: NativeJobDraft): string | null {
  if (!draft.jobGroup) return '请选择执行器';
  if (!draft.jobDesc.trim()) return '请输入任务描述';
  if (!draft.author.trim()) return '请输入负责人';
  if (draft.alarmEmail.trim() && !/^[^@\s]+@[^@\s]+(\s*,\s*[^@\s]+@[^@\s]+)*$/.test(draft.alarmEmail.trim())) {
    return '报警邮件格式不正确';
  }
  if (draft.scheduleType === 'CRON') {
    const parts = draft.scheduleConf.trim().split(/\s+/);
    if (parts.length !== 6 && parts.length !== 7) return 'Cron 需要 6 或 7 段 Quartz 表达式';
    if (parts.some((part) => !/^[A-Za-z0-9*,?\-/#]+$/.test(part))) return 'Cron 含有非法字符';
  } else if (!/^[1-9]\d*$/.test(draft.scheduleConf.trim())) {
    return '固定速度需要大于 0 的整数秒';
  }
  if (!draft.executorHandler.trim()) return '请输入 JobHandler';
  if (!draft.executorParam.trim()) return '请输入任务参数';
  if (draft.childJobId.trim() && !/^\d+(\s*,\s*\d+)*$/.test(draft.childJobId.trim())) {
    return '子任务 ID 需要是逗号分隔的数字';
  }
  if (!/^\d+$/.test(draft.executorTimeout.trim()) || !/^\d+$/.test(draft.executorFailRetryCount.trim())) {
    return '超时时间和失败重试次数需要是大于或等于 0 的整数';
  }
  return null;
}
