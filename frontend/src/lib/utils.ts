import { KeyValuePair } from './types';

/**
 * 与后端 VariableResolver.resolve 语义一致：
 * - 仅跳过 key 为空/字面量 "null"、value 为 null（JSON null）的变量；
 * - value 为空串或字符串 "null" 时照常替换；
 * - 替换值按字面量处理（函数形式替换），值中的 $&/$' 等特殊模式不会被解释。
 * - 引用语法为 #变量（变量名：字母/数字/下划线/中文），兼容 {{变量}}。
 */
export function resolveVariables(text: string, variables: KeyValuePair[]): string {
  if (!text) return text;
  let resolved = text;
  for (const v of variables) {
    const key = v.key ?? '';
    if (!key || key === 'null' || v.value === undefined || v.value === null) {
      continue;
    }
    const escapeRegExp = (string: string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escaped = escapeRegExp(key);
    const regex = new RegExp(`(\\{\\{${escaped}\\}\\}|#${escaped}(?![A-Za-z0-9_\\u4e00-\\u9fa5]))`, 'g');
    resolved = resolved.replace(regex, () => v.value);
  }
  return resolved;
}

/** 按接口来源类型生成详情页深链（正式接口跳转与依赖关系面板共用）；未知类型返回空串 */
export function apiSourceRoute(apiType: string, id: string): string {
  switch (apiType) {
    case 'mock':
      return `/?edit=${encodeURIComponent(id)}`;
    case 'db-api':
      return `/db-api?edit=${encodeURIComponent(id)}`;
    case 'forward':
      return `/api-forward?edit=${encodeURIComponent(id)}`;
    case 'api-client':
      return `/api-client?client=${encodeURIComponent(id)}`;
    default:
      return '';
  }
}
