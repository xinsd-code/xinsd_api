/** 对外运行时固定前缀，与管理页路径一致。配置里只存前缀后面的路径，与 Mock 的 /mock 相同。 */
export const DB_RUNTIME_PREFIX = '/db-api';
export const FORWARD_RUNTIME_PREFIX = '/api-forward';

/** 去掉写进 path 的运行时前缀，得到输入框里的后缀。兼容历史数据里的 /db、/forward。 */
export function stripRuntimePrefix(path: string, kind: 'db' | 'forward'): string {
  const raw = (path || '').trim();
  const prefixes = kind === 'db' ? ['/db-api', '/db'] : ['/api-forward', '/forward'];
  for (const prefix of prefixes) {
    if (raw === prefix || raw.startsWith(`${prefix}/`)) {
      const rest = raw.slice(prefix.length);
      if (!rest) return '/';
      return rest.startsWith('/') ? rest : `/${rest}`;
    }
  }
  return raw;
}

/** 浏览器里可调用的路径：固定前缀 + 后缀。 */
export function runtimePath(kind: 'db' | 'forward', path: string): string {
  const prefix = kind === 'db' ? DB_RUNTIME_PREFIX : FORWARD_RUNTIME_PREFIX;
  const suffix = stripRuntimePrefix(path, kind);
  if (!suffix) return prefix;
  return `${prefix}${suffix.startsWith('/') ? suffix : `/${suffix}`}`;
}
