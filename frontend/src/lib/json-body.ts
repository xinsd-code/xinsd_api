export type JsonBodyFieldType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null';

export interface JsonBodyField {
  path: string;
  type: JsonBodyFieldType;
  value: string;
}

type JsonPathSegment = string | number;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function detectJsonBodyFieldType(value: unknown): JsonBodyFieldType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (isRecord(value)) return 'object';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'integer' : 'number';
  }
  return 'string';
}

export function parseJsonBody(value: string): { data: unknown | null; error: string | null } {
  if (!value.trim()) {
    return { data: {}, error: null };
  }

  try {
    return { data: JSON.parse(value), error: null };
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : 'JSON 解析失败',
    };
  }
}

function serializeJsonBodyValue(value: unknown, type: JsonBodyFieldType): string {
  if (type === 'object' || type === 'array') {
    return JSON.stringify(value, null, 2);
  }
  if (value === null || value === undefined) {
    return '';
  }
  return String(value);
}

/** 键名含 . [ ] \ 时转义，避免 flatten 出的路径被 parseJsonPath 误切分（如 {"a.b":1} 不再往返成 {"a":{"b":1}}） */
function escapeKeySegment(key: string): string {
  return key.replace(/[\\.[\]]/g, '\\$&');
}

export function flattenJsonBody(value: unknown, basePath = ''): JsonBodyField[] {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return basePath
        ? [{ path: basePath, type: 'array', value: '[]' }]
        : [];
    }

    return value.flatMap((item, index) => flattenJsonBody(item, `${basePath}[${index}]`));
  }

  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return basePath
        ? [{ path: basePath, type: 'object', value: '{}' }]
        : [];
    }

    return entries.flatMap(([key, item]) =>
      flattenJsonBody(item, basePath ? `${basePath}.${escapeKeySegment(key)}` : escapeKeySegment(key))
    );
  }

  if (!basePath) {
    return [];
  }

  const fieldType = detectJsonBodyFieldType(value);
  return [
    {
      path: basePath,
      type: fieldType,
      value: serializeJsonBodyValue(value, fieldType),
    },
  ];
}

function normalizeJsonPath(path: string): string {
  return path.trim().replace(/^\$\.?/, '');
}

export function parseJsonPath(path: string): JsonPathSegment[] {
  const normalized = normalizeJsonPath(path);
  if (!normalized) return [];

  const segments: JsonPathSegment[] = [];
  let current = '';
  let hasName = false;
  let escaped = false;
  const flush = () => {
    if (hasName) segments.push(current);
    current = '';
    hasName = false;
  };

  // 转义感知扫描：\. \[ \] \\ 为字面量，其余 [n] 为数组下标；对普通路径与原正则行为一致
  for (let index = 0; index < normalized.length; index += 1) {
    const char = normalized[index];
    if (escaped) {
      current += char;
      hasName = true;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      hasName = true;
      continue;
    }
    if (char === '.') {
      flush();
      continue;
    }
    if (char === '[') {
      const close = normalized.indexOf(']', index);
      if (close > index && /^\[\d+\]$/.test(normalized.slice(index, close + 1))) {
        flush();
        segments.push(Number(normalized.slice(index + 1, close)));
        index = close;
        continue;
      }
      current += char;
      hasName = true;
      continue;
    }
    if (char === ']') {
      continue;
    }
    current += char;
    hasName = true;
  }
  flush();

  return segments;
}

function setDeepValue(target: Record<string, unknown> | unknown[], path: JsonPathSegment[], value: unknown): void {
  let current: Record<string, unknown> | unknown[] = target;

  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = path[index];
    const nextSegment = path[index + 1];
    const nextContainer = typeof nextSegment === 'number' ? [] : {};

    if (typeof segment === 'number') {
      if (!Array.isArray(current)) {
        return;
      }
      if (current[segment] === undefined || current[segment] === null) {
        current[segment] = nextContainer;
      }
      current = current[segment] as Record<string, unknown> | unknown[];
      continue;
    }

    if (!isRecord(current)) {
      return;
    }
    if (current[segment] === undefined || current[segment] === null) {
      current[segment] = nextContainer;
    }
    current = current[segment] as Record<string, unknown> | unknown[];
  }

  const lastSegment = path[path.length - 1];
  if (lastSegment === undefined) return;

  if (typeof lastSegment === 'number') {
    if (!Array.isArray(current)) return;
    current[lastSegment] = value;
    return;
  }

  if (!isRecord(current)) return;
  current[lastSegment] = value;
}

function coerceJsonBodyFieldValue(field: JsonBodyField): unknown {
  const trimmed = field.value.trim();

  // 整值就是一个变量占位符：任意声明类型都以原始 token 输出（不带引号），
  // 解析变量后其自然类型即为最终类型
  if (/^(\{\{[^}]+\}\}|#[A-Za-z0-9_\u4e00-\u9fa5]+)$/.test(trimmed)) {
    return `\u0000${trimmed}\u0000`;
  }
  // 非字符串类型的值内嵌占位符（如 12{{X}}）：整体哨兵原样输出，合法性由变量解析后校验兜底
  if (field.type !== 'string' && /(\{\{[^}]+\}\}|#[A-Za-z0-9_\u4e00-\u9fa5]+)/.test(field.value)) {
    return `\u0000${trimmed}\u0000`;
  }

  switch (field.type) {
    case 'string':
      return field.value;
    case 'integer':
      return trimmed === '' ? null : parseInt(trimmed, 10);
    case 'number':
      return trimmed === '' ? null : Number(trimmed);
    case 'boolean':
      return trimmed === '' ? false : trimmed === 'true';
    case 'object':
      return trimmed ? JSON.parse(trimmed) : {};
    case 'array':
      return trimmed ? JSON.parse(trimmed) : [];
    case 'null':
      return null;
    default:
      return field.value;
  }
}

/** 序列化后去掉变量占位符的哨兵引号：JSON.stringify 把 \u0000 转义为字面量文本，按转义形式匹配 "\u0000{{TEST}}\u0000" → {{TEST}} */
export function stripPlaceholderSentinel(body: string): string {
  return body.replace(/"\\u0000([^"]*)\\u0000"/g, '$1');
}

/**
 * 占位符容忍校验：把 #变量 / {{变量}} 临时替换为 1 后校验 JSON 结构。
 * 变量本身解析结果的合法性由「变量替换后」的二次校验保证，这里只看结构。
 */
export function isJsonBodyStructurallyValid(text: string): boolean {
  return !parseJsonBody(
    text.replace(/\{\{[^}]+\}\}/g, '1').replace(/#[A-Za-z0-9_\u4e00-\u9fa5]+/g, '1')
  ).error;
}

export function buildJsonBodyFromFields(fields: JsonBodyField[]): unknown {
  const validFields = fields.filter((field) => parseJsonPath(field.path).length > 0);
  if (validFields.length === 0) {
    return {};
  }

  const firstPath = parseJsonPath(validFields[0].path);
  const root: Record<string, unknown> | unknown[] = typeof firstPath[0] === 'number' ? [] : {};

  validFields.forEach((field) => {
    const path = parseJsonPath(field.path);
    if (path.length === 0) return;
    setDeepValue(root, path, coerceJsonBodyFieldValue(field));
  });

  return root;
}

function isIgnoredConfiguredValue(value: unknown): boolean {
  if (value === '' || value === undefined || value === null) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0 || value.every((item) => isIgnoredConfiguredValue(item));
  }
  if (isRecord(value)) {
    const entries = Object.values(value);
    return entries.length === 0 || entries.every((item) => isIgnoredConfiguredValue(item));
  }
  return false;
}

function deepMatchConfiguredJson(expected: unknown, actual: unknown): boolean {
  if (isIgnoredConfiguredValue(expected)) {
    return true;
  }

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    return expected.every((item, index) => deepMatchConfiguredJson(item, actual[index]));
  }

  if (isRecord(expected)) {
    if (!isRecord(actual)) return false;
    return Object.entries(expected).every(([key, value]) =>
      deepMatchConfiguredJson(value, actual[key])
    );
  }

  return Object.is(expected, actual) || String(expected) === String(actual ?? '');
}

export function matchConfiguredJsonBody(configuredBody: string | undefined, actualBody: unknown): boolean {
  if (!configuredBody || !configuredBody.trim()) {
    return true;
  }

  const parsed = parseJsonBody(configuredBody);
  if (parsed.error || parsed.data === null) {
    return true;
  }

  return deepMatchConfiguredJson(parsed.data, actualBody);
}
