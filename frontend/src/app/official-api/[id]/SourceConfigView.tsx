'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { Icons } from '@/components/Icons';
import { KeyValuePair } from '@/lib/types';
import { copyTextToClipboard } from '@/lib/clipboard';
import styles from './detail.module.css';

/**
 * 正式接口来源配置快照的结构化只读展示：
 * 按来源类型（mock / db-api / forward / api-client）把快照 JSON 渲染成实际的配置模块。
 * 扁平排版（小节分隔线 + 留白，不嵌套卡片盒）；实例 ID 自动解析为实例名称。
 * 接口配置 tab 与历史版本抽屉共用。
 */

const KV_LABEL: Record<string, string> = { string: '字符串', integer: '整数', number: '数字', boolean: '布尔', array: '数组' };

const NODE_LABELS: Record<string, string> = {
  filter: '过滤', map: '映射', compute: '计算', sort: '排序', fetch: '取数',
};

/** 实例列表模块级缓存：概览与版本抽屉共用，避免重复请求 */
let instancesCache: Promise<Array<{ id: string; name: string; type: string }>> | null = null;

function loadInstances(): Promise<Array<{ id: string; name: string; type: string }>> {
  if (!instancesCache) {
    instancesCache = fetch('/api/database-instances')
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []);
  }
  return instancesCache;
}

function useInstanceNames() {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    void loadInstances().then((list) => {
      if (cancelled || !Array.isArray(list)) return;
      const map: Record<string, string> = {};
      for (const item of list) map[item.id] = item.name;
      setNames(map);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return names;
}

/** 接口列表模块级缓存：转发目标 / 编排 fetch 节点的 ID 反查名称用 */
const API_NAME_SOURCES: Array<[string, string]> = [
  ['mock', '/api/mocks'],
  ['db-api', '/api/db-apis'],
  ['api-client', '/api/api-client'],
];

let apiNamesCache: Promise<Record<string, string>> | null = null;

function loadApiNames(): Promise<Record<string, string>> {
  if (!apiNamesCache) {
    apiNamesCache = Promise.all(
      API_NAME_SOURCES.map(([, path]) =>
        fetch(path)
          .then((res) => (res.ok ? res.json() : []))
          .catch(() => [] as Array<{ id: string; name: string }>),
      ),
    ).then((lists) => {
      const map: Record<string, string> = {};
      for (const list of lists) {
        for (const item of Array.isArray(list) ? list : []) {
          if (item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim()) {
            map[item.id] = item.name.trim();
          }
        }
      }
      return map;
    });
  }
  return apiNamesCache;
}

function useApiNames() {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    void loadApiNames().then((map) => {
      if (!cancelled) setNames(map);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return names;
}

/** 转发目标展示名：优先用快照里的 name；旧快照无 targetSnapshot 时按 ID 反查现存接口，已删除则标注 */
function ForwardBindingSection({
  targetType,
  targetId,
  targetVersion,
  targetSnapshot,
  apiNames,
}: {
  targetType: string;
  targetId: string;
  targetVersion?: unknown;
  targetSnapshot: Record<string, unknown>;
  apiNames: Record<string, string>;
}) {
  const snapshotName = String(targetSnapshot.name || '').trim();
  const liveName = apiNames[targetId] || '';
  const label = snapshotName || liveName;
  return (
    <Section title="后端服务绑定">
      <Grid>
        <Field label="目标类型">
          {String(targetType === 'api-client' ? 'API 接入' : targetType === 'mock' ? 'Mock 接口' : 'DB API')}
        </Field>
        <Field label="目标接口">
          {label || <span title="绑定的目标接口已被删除，无法解析名称">{targetId || '-'}（已删除）</span>}
        </Field>
        <Field label="目标版本">
          {typeof targetVersion === 'number' ? `固定 v${targetVersion}` : '跟随最新已发布版本'}
        </Field>
      </Grid>
    </Section>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className={styles.cfgSection}>
      <div className={styles.cfgSectionHead}>
        <span className={styles.cfgSectionTitle}>{title}</span>
        {hint && <em className={styles.cfgSectionHint}>{hint}</em>}
      </div>
      <div className={styles.cfgSectionBody}>{children}</div>
    </section>
  );
}

function Field({ label, children, block }: { label: string; children: React.ReactNode; block?: boolean }) {
  if (block) {
    return (
      <div className={styles.cfgFieldBlock}>
        <span className={styles.cfgFieldLabel}>{label}</span>
        <div className={styles.cfgFieldValue}>{children}</div>
      </div>
    );
  }
  return (
    <div className={styles.cfgField}>
      <span className={styles.cfgFieldLabel}>{label}</span>
      <span className={styles.cfgFieldValue}>{children}</span>
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className={styles.cfgGrid}>{children}</div>;
}

function Empty() {
  return <span className={styles.cfgEmpty}>未配置</span>;
}

function BoolBadge({ value }: { value: boolean }) {
  return (
    <span className={value ? styles.cfgBadgeOn : styles.cfgBadgeOff}>
      {value ? '是' : '否'}
    </span>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <code className={styles.cfgMono}>{children}</code>;
}

/** 版本详情配置栏使用浅色代码块；正式接口详情保持原深色块 */
const PanelSurfaceContext = createContext(false);

/** 能解析成 JSON 时给键、字符串、数字上色；解析失败则原样返回 null */
function highlightJson(text: string): React.ReactNode[] | null {
  try {
    JSON.parse(text);
  } catch {
    return null;
  }
  const parts: React.ReactNode[] = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    if (match[1]) {
      parts.push(
        <span key={index++} className={match[2] ? styles.jsonKey : styles.jsonString}>{match[1]}</span>,
      );
      if (match[2]) parts.push(match[2]);
    } else if (match[3]) {
      parts.push(<span key={index++} className={styles.jsonLiteral}>{match[3]}</span>);
    } else {
      parts.push(<span key={index++} className={styles.jsonNumber}>{match[0]}</span>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function CodeBlock({ text, maxHeight = 260, pretty }: { text: string; maxHeight?: number; pretty?: boolean }) {
  const light = useContext(PanelSurfaceContext);
  const [copied, setCopied] = useState(false);
  // 空请求体（{} / 空白）渲染为占位文案，避免一小块空代码块
  const isEmpty = !text.trim() || !text.replace(/[{}\s]/g, '');
  if (isEmpty) return <span className={styles.cfgEmpty}>未配置请求体</span>;
  let display = text;
  if (pretty) {
    // JSON 内容按缩进结构化展示（仅展示结构，不改变语义）；解析失败保留原文
    try {
      display = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      // 非 JSON（含变量占位符）保留原文
    }
  }
  // JSON 时键/字符串/数字/字面量上色；解析失败（含变量占位符模板）保留纯文本
  const highlighted = highlightJson(display);
  const isJson = highlighted !== null;
  const lineCount = display.split('\n').length;
  const copy = async () => {
    try {
      await copyTextToClipboard(display);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // 剪贴板不可用（非安全上下文等）时静默，按钮保持原状
    }
  };
  return (
    <div className={light ? `${styles.cfgCodeWrap} ${styles.cfgCodeWrapLight}` : styles.cfgCodeWrap}>
      <div className={styles.cfgCodeMeta}>
        <span>{isJson ? 'JSON' : 'TEXT'} · {lineCount} 行</span>
        <button type="button" className={styles.cfgCodeCopy} onClick={() => void copy()} title="复制内容">
          <Icons.Copy size={12} />
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre
        className={light ? `${styles.cfgCode} ${styles.cfgCodeLight}` : styles.cfgCode}
        style={{ maxHeight, width: '100%', boxSizing: 'border-box' }}
      >
        {highlighted ?? display}
      </pre>
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  if (rows.length === 0) return <Empty />;
  return (
    <table className={styles.cfgTable}>
      <thead>
        <tr>
          {head.map((item) => <th key={item}>{item}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function KvRows({ items, keyTitle }: { items: unknown; keyTitle: string }) {
  const rows = (Array.isArray(items) ? items : [])
    .filter((item): item is KeyValuePair => !!item && typeof item === 'object' && 'key' in item)
    .map((item) => [
      <Mono key="k">{item.key}</Mono>,
      <span key="v" className={styles.cfgTableValue}>
        {item.value || '(空)'}
        {item.type && <span className={styles.cfgTypeChip}>{KV_LABEL[item.type] || item.type}</span>}
      </span>,
    ]);
  return <DataTable head={[keyTitle, '值']} rows={rows} />;
}

function CustomParamRows({ items }: { items: unknown }) {
  const rows = (Array.isArray(items) ? items : [])
    .filter((item): item is { key: string; type?: string; description?: string; defaultValue?: string } =>
      !!item && typeof item === 'object' && typeof (item as { key?: unknown }).key === 'string')
    .map((item) => [
      <Mono key="k">{item.key}</Mono>,
      <span key="t">{KV_LABEL[item.type || 'string'] || item.type || '字符串'}</span>,
      <span key="d" className={styles.cfgTableValue}>{item.defaultValue || '-'}</span>,
      <span key="desc" className={styles.cfgTableMuted}>{item.description || '-'}</span>,
    ]);
  return <DataTable head={['参数名', '类型', '默认值', '说明']} rows={rows} />;
}

function BindingRows({ items }: { items: unknown }) {
  const rows = (Array.isArray(items) ? items : [])
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => {
      const customKey = typeof item.customParamKey === 'string' ? item.customParamKey : '';
      const staticValue = typeof item.staticValue === 'string' ? item.staticValue : '';
      return [
        <Mono key="t">{String(item.targetParamKey || item.variableKey || '-')}</Mono>,
        <span key="s" className={styles.cfgTableValue}>
          {customKey ? <>来自入参 <Mono>{customKey}</Mono></> : staticValue ? <>静态值 <Mono>{staticValue}</Mono></> : '-'}
        </span>,
      ];
    });
  return <DataTable head={['目标参数', '取值方式']} rows={rows} />;
}

function RedisBlock({ config, instanceNames }: { config: Record<string, unknown> | undefined; instanceNames: Record<string, string> }) {
  if (!config || !config.enabled) {
    return <Empty />;
  }
  const instanceId = String(config.instanceId || '');
  return (
    <Grid>
      <Field label="状态"><BoolBadge value /></Field>
      <Field label="实例">{instanceId ? (instanceNames[instanceId] || instanceId) : '-'}</Field>
      <Field label="Key 规则">{config.keyRule ? <Mono>{String(config.keyRule)}</Mono> : '-'}</Field>
      <Field label="TTL">{config.expireSeconds ? `${String(config.expireSeconds)} 秒` : '默认'}</Field>
    </Grid>
  );
}

function OrchestrationBlock({ orchestration, apiNames }: { orchestration: unknown; apiNames: Record<string, string> }) {
  const nodes = (orchestration as { nodes?: Array<Record<string, unknown>> } | null)?.nodes;
  if (!nodes || nodes.length === 0) {
    return <span className={styles.cfgEmpty}>未启用编排（直接转发目标接口结果）</span>;
  }
  return (
    <div className={styles.cfgNodeList}>
      {nodes.map((node, index) => {
        const type = String(node.type || '');
        const nodeConfig = (node.config as Record<string, unknown> | undefined) || {};
        const targetId = String(nodeConfig.targetId || '');
        // fetch 节点默认展示目标接口 ID：反查为接口名称，已删除的回退 ID
        const nodeLabel =
          String(node.name || nodeConfig.name || '') ||
          (type === 'fetch' && targetId ? apiNames[targetId] || `${targetId}（已删除）` : targetId);
        return (
          <div key={index} className={styles.cfgNode}>
            <span className={styles.cfgNodeBadge}>{NODE_LABELS[type] ?? type}</span>
            <span className={styles.cfgNodeName}>{nodeLabel}</span>
            {type === 'fetch' && Boolean(nodeConfig.sourceType) && (
              <span className={styles.cfgNodeMeta}>来源：{String(nodeConfig.sourceType)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export default function SourceConfigView({ sourceType, config, settingsOnly = false, surface = 'plain' }: { sourceType: string; config: Record<string, unknown>; settingsOnly?: boolean; surface?: 'plain' | 'panel' }) {
  const c = config || {};
  const instanceNames = useInstanceNames();
  const apiNames = useApiNames();
  const method = String(c.method || 'GET');

  // settingsOnly：编排版本快照只冻结编排设置（无接口定义），跳过基础信息小节
  const basic = settingsOnly ? null : (
    <Section title="基础信息">
      <Grid>
        <Field label="名称">{String(c.name || '-')}</Field>
        <Field label="请求方法">
          <span className={`method-badge method-${method.toLowerCase()}`} style={{ fontSize: 11 }}>{method}</span>
        </Field>
        <Field label="分组">{String(c.apiGroup || '未分组')}</Field>
        {sourceType !== 'db-api' && <Field label="启用状态"><BoolBadge value={Boolean(c.enabled)} /></Field>}
        {typeof c.responseDelay === 'number' && c.responseDelay > 0 && <Field label="响应延迟">{String(c.responseDelay)} ms</Field>}
        {c.description ? <div className={styles.cfgGridSpan}><Field label="描述">{String(c.description)}</Field></div> : null}
      </Grid>
    </Section>
  );

  let body: React.ReactNode = null;

  if (sourceType === 'mock') {
    const streamConfig = asRecord(c.streamConfig);
    const chunks = Array.isArray(streamConfig.chunks) ? streamConfig.chunks.length : 0;
    body = (<>
      {basic}
      <Section title="请求匹配">
        <div className={styles.cfgStack}>
          <Field label="Query 参数"><KvRows items={c.requestParams} keyTitle="参数" /></Field>
          <Field label="请求头"><KvRows items={c.requestHeaders} keyTitle="Header" /></Field>
          {typeof c.requestBody === 'string' && c.requestBody.trim() && c.requestBody !== '{\n  \}' ? (
            <Field label="请求体（匹配条件）" block><CodeBlock text={c.requestBody} maxHeight={160} pretty /></Field>
          ) : null}
        </div>
      </Section>
      <Section title="响应配置">
        <div className={styles.cfgStack}>
          <Grid>
            <Field label="状态码">{String(c.responseStatus ?? 200)}</Field>
            <Field label="流式响应"><BoolBadge value={Boolean(c.isStream)} /></Field>
          </Grid>
          <Field label="响应头"><KvRows items={c.responseHeaders} keyTitle="Header" /></Field>
          <Field label="响应体" block><CodeBlock text={String(c.responseBody || '')} pretty /></Field>
          {Boolean(c.isStream) && (
            <Grid>
              <Field label="分片间隔">{String(streamConfig.chunkDelay ?? '-')} ms</Field>
              <Field label="分片数量">{chunks}</Field>
            </Grid>
          )}
        </div>
      </Section>
    </>);
  } else if (sourceType === 'db-api') {
    const instanceId = String(c.databaseInstanceId || '');
    body = (<>
      {basic}
      <Section title="查询数据源">
        <Grid>
          <Field label="数据库实例">{instanceId ? (instanceNames[instanceId] || instanceId) : '-'}</Field>
        </Grid>
      </Section>
      <Section title="自定义入参">
        <CustomParamRows items={c.customParams} />
      </Section>
      <Section title="SQL 模板">
        <CodeBlock text={String(c.sqlTemplate || '')} />
      </Section>
      <Section title="SQL 参数绑定">
        <BindingRows items={c.paramBindings} />
      </Section>
    </>);
  } else if (sourceType === 'forward') {
    const targetSnapshot = asRecord(c.targetSnapshot);
    const redisConfig = asRecord(c.redisConfig);
    body = (<>
      {basic}
      <ForwardBindingSection
        targetType={String(c.targetType || '')}
        targetId={String(c.targetId || '')}
        targetVersion={c.targetVersion}
        targetSnapshot={targetSnapshot}
        apiNames={apiNames}
      />
      {settingsOnly ? null : (
        <Section title="自定义入参">
          <CustomParamRows items={c.customParams} />
        </Section>
      )}
      <Section title="参数绑定">
        <BindingRows items={c.paramBindings} />
      </Section>
      <Section title="高级编排" hint={((c.orchestration as { nodes?: unknown[] } | null)?.nodes?.length) ? undefined : '未启用'}>
        <OrchestrationBlock orchestration={c.orchestration} apiNames={apiNames} />
      </Section>
      <Section title="Redis 结果缓存" hint={redisConfig.enabled ? undefined : '未启用'}>
        <RedisBlock config={redisConfig} instanceNames={instanceNames} />
      </Section>
    </>);
  } else if (sourceType === 'api-client') {
    body = (<>
      <Section title="基础信息">
        <Grid>
          <Field label="名称">{String(c.name || '-')}</Field>
          <Field label="请求方法">
            <span className={`method-badge method-${method.toLowerCase()}`} style={{ fontSize: 11 }}>{method}</span>
          </Field>
          <Field label="分组">{String(c.apiGroup || '未分组')}</Field>
          {c.description ? <div className={styles.cfgGridSpan}><Field label="描述">{String(c.description)}</Field></div> : null}
        </Grid>
      </Section>
      <Section title="请求定义">
        <div className={styles.cfgStack}>
          <Field label="请求头"><KvRows items={c.requestHeaders} keyTitle="Header" /></Field>
          <Field label="Query 参数"><KvRows items={c.requestParams} keyTitle="参数" /></Field>
          {typeof c.requestBody === 'string' && c.requestBody.trim() && c.requestBody !== '{\n  \n}' ? (
            <Field label="请求体模板" block><CodeBlock text={c.requestBody} maxHeight={200} pretty /></Field>
          ) : null}
        </div>
      </Section>
    </>);
  } else {
    body = (
      <Section title="来源配置">
        <p className={styles.cfgEmpty}>
          未知来源类型 {sourceType}，请检查数据。<Icons.Info size={12} style={{ verticalAlign: '-2px' }} />
        </p>
      </Section>
    );
  }

  const panel = surface === 'panel';
  return (
    <PanelSurfaceContext.Provider value={panel}>
      <div className={panel ? `${styles.cfgRoot} ${styles.cfgRootPanel}` : styles.cfgRoot}>{body}</div>
    </PanelSurfaceContext.Provider>
  );
}
