/**
 * 按接口文档定义（方法/路径/请求参数及默认值）生成命令行调用命令。
 * 三种形态：
 * - 参数匹配（params）无论请求方法，一律以 key=value 拼接为 URL 查询串
 * - 接口定义的 JSON 请求体（body）：非 GET/HEAD 时原样作为 -d 请求体并附 Content-Type 头
 * - cURL（macOS / Linux）单引号转义；cURL-Windows（cmd）双引号转义
 */

export interface CurlSpec {
  method: string;
  /** 完整 URL（含 /mock、/db-api、/api-forward 前缀） */
  url: string;
  /** 接口定义的请求参数（key + 默认值）：始终拼接为 URL 查询串 */
  params: { key: string; value: string }[];
  /** 接口定义的 JSON 请求体匹配串：非 GET/HEAD 时原样作为 -d 发送；空对象/非法 JSON 忽略 */
  body?: string | null;
  /** 接口定义的请求头匹配项：key/value 均非空时作为 -H 附带（与自动 Content-Type 去重） */
  headers?: { key: string; value: string }[];
  /** 流式（SSE）接口：附带 Accept: text/event-stream */
  stream?: boolean;
  /** 复制时向 /api/runtime-keys 签发 api-forge-key，并写入命令 */
  access?: { kind: 'mock' | 'db-api' | 'forward' | 'official'; apiId: string };
}

/** POSIX shell：参数用单引号包裹，内部单引号转义为 '\'' */
function quoteUnix(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/** Windows cmd：参数用双引号包裹；引号转义为 \"，且原文本中位于引号前的反斜杠需双写，避免 JSON 内置转义序列（如 \"）被提前闭合；尾部反斜杠同样双写，防止闭合引号被吞 */
function quoteWindows(text: string): string {
  const doubledTail = text.replace(/\\+$/, '$&$&');
  return `"${doubledTail.replace(/(\\*)"/g, '$1$1\\"')}"`;
}

/** 规范化要发送的请求体：解析为紧凑 JSON；空对象或非法 JSON 返回 null（发出去无法命中/有效） */
function normalizeBody(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0) {
      return null;
    }
    return JSON.stringify(parsed);
  } catch {
    return null;
  }
}

export function buildCurlCommands(spec: CurlSpec): { unix: string; windows: string } {
  const method = (spec.method || 'GET').toUpperCase();
  const params = spec.params.filter((item) => item.key.trim());
  let url = spec.url;
  if (params.length > 0) {
    const query = params
      .map((item) => `${encodeURIComponent(item.key)}=${encodeURIComponent(item.value ?? '')}`)
      .join('&');
    url += (url.includes('?') ? '&' : '?') + query;
  }

  const headers: string[] = [];
  if (spec.stream) {
    headers.push('Accept: text/event-stream');
  }
  const body = method === 'GET' || method === 'HEAD' ? null : normalizeBody(spec.body);
  if (body !== null) {
    headers.push('Content-Type: application/json');
  }
  // 请求头匹配项：key/value 均非空才有效（运行时同规则）；与已自动添加的头按名字去重（大小写不敏感）
  const seen = new Set(headers.map((h) => h.slice(0, h.indexOf(':')).toLowerCase()));
  for (const item of spec.headers || []) {
    const key = (item.key || '').trim();
    const value = (item.value || '').trim();
    if (!key || !value) continue;
    const lowered = key.toLowerCase();
    if (seen.has(lowered)) continue;
    seen.add(lowered);
    headers.push(`${key}: ${value}`);
  }

  const unixParts = ['curl', '-X', method, quoteUnix(url)];
  const windowsParts = ['curl', '-X', method, quoteWindows(url)];
  for (const header of headers) {
    unixParts.push('-H', quoteUnix(header));
    windowsParts.push('-H', quoteWindows(header));
  }
  if (body !== null) {
    unixParts.push('-d', quoteUnix(body));
    windowsParts.push('-d', quoteWindows(body));
  }

  return { unix: unixParts.join(' '), windows: windowsParts.join(' ') };
}

/** 正式接口 → CurlSpec：db-api/forward 入参在 customParams（defaultValue），mock/api-client 在 requestParams（value）。
 *  复制时签发 12 小时临时 api-forge-key（runtime-keys 支持 official），命令可直接运行。 */
export function officialCurlSpecFromDetail(detail: {
  apiId: string;
  method: string;
  externalPath: string;
  sourceType: string;
  sourceConfig?: Record<string, unknown> | null;
  origin?: string;
}): CurlSpec {
  const config = detail.sourceConfig || {};
  const queryKey = detail.sourceType === 'db-api' || detail.sourceType === 'forward' ? 'customParams' : 'requestParams';
  const queryList = (Array.isArray(config[queryKey]) ? config[queryKey] : []) as Array<{ key?: string; value?: string; defaultValue?: string }>;
  const headerList = (Array.isArray(config.requestHeaders) ? config.requestHeaders : []) as Array<{ key?: string; value?: string }>;
  return {
    method: detail.method,
    url: `${detail.origin ?? window.location.origin}${detail.externalPath}`,
    params: queryList.filter((p) => p.key).map((p) => ({ key: String(p.key), value: p.value ?? p.defaultValue ?? '' })),
    body: typeof config.requestBody === 'string' ? config.requestBody : null,
    headers: headerList.filter((h) => h.key).map((h) => ({ key: String(h.key), value: h.value ?? '' })),
    stream: Boolean(config.isStream),
    access: { kind: 'official', apiId: detail.apiId },
  };
}
