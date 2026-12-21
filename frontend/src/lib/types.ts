export interface KeyValuePair {
  key: string;
  value: string;
  type?: 'string' | 'integer' | 'boolean' | 'number' | 'array';
}

export interface StreamConfig {
  chunkDelay: number;   // ms between chunks
  chunks: string[];     // data chunks to send
}

/** Mock 场景化条件响应：按 priority 升序首个命中的场景返回，无命中回落默认响应。
 *  headers/params 在前端编辑态是行数组（保留空 key 行）；wire 形态是 {k:v} map，
 *  转换在 MockEditor 的 normalizeScenarios（载入）/ collectPayload（保存）完成。 */
export interface MockScenario {
  name: string;
  priority: number;
  match: { headers: KeyValuePair[]; params: KeyValuePair[]; bodyContains: string };
  status: number | null;
  body: string;
}

/** 后端 wire 形态（match.headers/params 为 {k:v} map），用于保存载荷 */
export interface MockScenarioWire {
  name: string;
  priority: number;
  match: { headers: Record<string, string>; params: Record<string, string>; bodyContains: string };
  status: number | null;
  body: string;
}

export interface MockAPI {
  id: string;
  name: string;
  path: string;           // e.g. /users/:id
  method: string;         // GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD
  description: string;
  enabled: boolean;
  requestHeaders: KeyValuePair[];
  requestParams: KeyValuePair[];
  requestBody?: string;    // Optional JSON body matcher for mock request matching
  responseStatus: number;
  responseHeaders: KeyValuePair[];
  responseBody: string;   // JSON string
  responseDelay: number;  // ms
  isStream: boolean;
  streamConfig: StreamConfig;
  scenarios?: MockScenario[];
  apiGroup?: string;
  createdAt: string;
  updatedAt: string;
}

/** 列表接口轻量类型（不含大字段） */
export interface MockAPISummary {
  id: string;
  name: string;
  path: string;
  method: string;
  description: string;
  enabled: boolean;
  isStream: boolean;
  responseDelay: number;
  apiGroup?: string;
  createdAt: string;
  updatedAt: string;
}

/** 运行调试保存的样例：实际发出的请求与收到的响应快照，展示在「配置设计」右侧 */
export interface ApiClientSample {
  request: {
    method: string;
    url: string; // 变量解析后的最终 URL
    headers: Record<string, string>;
    body?: string;
  };
  response: {
    status: number;
    statusText: string;
    time: number;
    data: unknown;
  };
  savedAt: string;
}

export interface ApiClientConfig {
  id: string;
  name: string;
  url: string;            // The full URL
  method: string;         // GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD
  description: string;
  requestHeaders: KeyValuePair[];
  requestParams: KeyValuePair[];
  requestBody: string;    // JSON string or other raw text
  sample?: ApiClientSample | null;
  apiGroup?: string;
  createdAt: string;
  updatedAt: string;
}

/** 列表接口轻量类型（不含大字段） */
export interface ApiClientSummary {
  id: string;
  name: string;
  url: string;
  method: string;
  description: string;
  apiGroup?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomParamDef {
  key: string;
  type: 'string' | 'integer' | 'boolean' | 'number' | 'array';
  description?: string;
  defaultValue?: string;
}

export interface ParamBinding {
  targetParamKey: string;     // The param key expected by the underlying API
  targetLocation?: 'query' | 'body' | 'path' | 'header';
  customParamKey?: string;    // The param key defined by the forward's customParams
  staticValue?: string;       // Or a static value if mapped statically instead of passing from custom param
  dataPath?: string;          // Or a path in the current pipeline data / $param.* / $source.*
}

export interface RedisCacheConfig {
  enabled: boolean;
  instanceId?: string;
  keyRule?: string;
  expireSeconds?: number;
}

export type ApiForwardTargetType = 'mock' | 'api-client' | 'db-api';

export interface ApiForwardConfig {
  id: string;
  name: string;
  apiGroup?: string;
  description: string;
  method: string;             // GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD
  path: string;               // /api-forward 前缀后的路径，例如 /submit-order

  customParams: CustomParamDef[];

  targetType: ApiForwardTargetType;
  targetId: string;
  /** 绑定目标的版本固定：undefined/null=跟随最新已发布版本（无版本时按实时配置） */
  targetVersion?: number | null;
  /** 生效编排版本指针：0=未发布过版本（按实时配置执行） */
  currentOrchestrationVersion?: number;

  paramBindings: ParamBinding[];  // Map how customParams/static values bind to target endpoint params

  orchestration?: OrchestrationConfig;  // Advanced response orchestration
  redisConfig?: RedisCacheConfig;

  createdAt: string;
  updatedAt: string;
}

/** 列表接口轻量类型（不含大字段） */
export interface ApiForwardSummary {
  id: string;
  name: string;
  method: string;
  path: string;
  apiGroup?: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type AIModelAuthType = 'none' | 'bearer' | 'custom-header';
export type AIModelType = 'chat' | 'embedding';

export interface AIModelProfile {
  id: string;
  name: string;
  modelType: AIModelType;
  baseUrl: string;
  authType: AIModelAuthType;
  authToken?: string;
  authHeaderName?: string;
  modelIds: string[];
  defaultModelId: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CreateAIModelProfile = Omit<AIModelProfile, 'id' | 'createdAt' | 'updatedAt'>;

export type AIModelProfileSummary = Omit<AIModelProfile, 'authToken' | 'authHeaderName'>;

export interface AIModelSelection {
  profileId: string;
  profileName: string;
  modelType: AIModelType;
  baseUrl: string;
  authType: AIModelAuthType;
  authToken?: string;
  authHeaderName?: string;
  modelId: string;
  isDefault?: boolean;
}

export type DatabaseInstanceType = 'mysql' | 'pgsql' | 'redis' | 'mongo';

export type DatabaseSemanticRole = 'metric' | 'dimension' | 'time' | 'identifier' | 'attribute';
export type DatabaseSemanticFieldSource = 'mapping' | 'schema' | 'manual';

export interface DatabaseSemanticModelField {
  table: string;
  column: string;
  metricName: string;
  description?: string;
  metricType?: string;
  calcMode?: string;
  enableForNer: boolean;
  aliases: string[];
  semanticRole: DatabaseSemanticRole;
  derivedFrom: DatabaseSemanticFieldSource;
}

export interface DatabaseSemanticModelEntity {
  table: string;
  description?: string;
  metrics: string[];
  dimensions: string[];
  timeFields: string[];
  identifierFields: string[];
  nerEnabledFields: string[];
  fields: DatabaseSemanticModelField[];
}

export interface DatabaseSemanticModel {
  entityCount: number;
  configuredFieldCount: number;
  inferredFieldCount: number;
  glossary: string[];
  entities: DatabaseSemanticModelEntity[];
  source?: 'generated' | 'manual';
  updatedAt?: string;
}

export interface DatabaseInstance {
  id: string;
  name: string;
  type: DatabaseInstanceType;
  connectionUri: string;
  /** 后端回传的脱敏展示地址（Mongo 口令打码），仅用于展示 */
  connectionUriDisplay?: string;
  username?: string;
  password?: string;
  ownerId?: string;
  workspaceId?: string;
  metricMappings?: DatabaseMetricMappings;
  semanticModel?: DatabaseSemanticModel;
  /** 开放表白名单（DB API / 自然语言取数仅可访问）；undefined/空 = 未配置不限制 */
  enabledTables?: string[];
  createdAt: string;
  updatedAt: string;
}

export type DatabaseInstanceSummary = Omit<DatabaseInstance, 'username' | 'password'>;

export type CreateDatabaseInstance = Omit<DatabaseInstance, 'id' | 'createdAt' | 'updatedAt'>;

export interface DatabaseCollectionInfo {
  name: string;
  category: 'table' | 'key';
  detail?: string;
  columns?: Array<{
    name: string;
    type: string;
    nullable?: boolean;
    defaultValue?: string | null;
    isPrimary?: boolean;
    extra?: string;
    comment?: string;
    referencesTable?: string;
    referencesColumn?: string;
  }>;
}

export interface DatabaseSchemaPayload {
  engine: DatabaseInstanceType;
  collections: DatabaseCollectionInfo[];
}

export interface DatabaseQueryPayload {
  engine: DatabaseInstanceType;
  columns: string[];
  rows: Record<string, unknown>[];
  summary?: string;
}

// --- Orchestration Types ---

export interface FilterNodeConfig {
  mode: 'include' | 'exclude';
  fields: string[];
}

export interface MapNodeConfig {
  mappings: { from: string; to: string }[];
}

export interface ComputeNodeConfig {
  computations: {
    field: string;           // New field name
    expression: string;      // Expression like "fieldA + fieldB", "fieldA * 2", or a static value
    sourceField?: string;    // Optional: copy from existing field
  }[];
}

export interface SortNodeConfig {
  arrayPath: string;         // JSONPath to the array, e.g. "data.items" or "" for root
  sortField: string;         // Field to sort by
  order: 'asc' | 'desc';
  limit?: number;            // Optional limit on the number of results
}

export type FetchSourceType = 'mock' | 'api-client' | 'db-api' | 'http';

export interface FetchNodeConfig {
  sourceType: FetchSourceType;
  outputKey: string;         // Downstream reference: $source.<outputKey>（map.from / compute 均可引用）
  targetId?: string;
  /** 目标接口的版本固定：undefined/null=跟随最新已发布版本（无版本时按实时配置） */
  targetVersion?: number | null;
  paramBindings?: ParamBinding[];
  method?: string;
  url?: string;
  headers?: KeyValuePair[];
  body?: string;
  /** 开启后取数结果并入上游主数据；配置 mergeMappings 时仅按映射逐条写入（来源路径→目标路径），否则全量顶层浅合并 */
  mergeToData?: boolean;
  mergeMappings?: { from: string; to: string }[];
  cache?: RedisCacheConfig;  // Per-node Redis result cache; hit skips the real request
}

export type OrchestrationNodeType = 'filter' | 'map' | 'compute' | 'sort' | 'fetch' | 'join' | 'output';

export interface CanvasPosition {
  x: number;
  y: number;
}

export interface JoinNodeConfig { left: string; right: string; leftKey: string; rightKey: string; as: string }
export interface OutputNodeConfig { mode: 'merge' | 'replace'; fields: Record<string,string> }

export interface OrchestrationNode {
  id: string;
  type: OrchestrationNodeType;
  label?: string;            // Optional custom label
  config: FilterNodeConfig | MapNodeConfig | ComputeNodeConfig | SortNodeConfig | FetchNodeConfig | JoinNodeConfig | OutputNodeConfig;
  order: number;
  position?: CanvasPosition; // Canvas position; derived from order when missing
}

export interface OrchestrationEdge {
  id: string;
  source: string;            // Node id or INPUT_NODE_ID
  target: string;            // Node id or OUTPUT_NODE_ID
}

export interface OrchestrationLayout {
  input?: CanvasPosition;
  output?: CanvasPosition;
}

export interface OrchestrationConfig {
  nodes: OrchestrationNode[];
  edges?: OrchestrationEdge[];   // Missing edges means a linear chain by node order
  layout?: OrchestrationLayout;
}

export interface DatabaseFieldMetricMapping {
  metricName?: string;
  description?: string;
  metricType?: string;
  calcMode?: string;
  enableForNer?: boolean;
  aliases?: string[];
}

export interface DatabaseTableMetricMapping {
  description?: string;
  fields: Record<string, DatabaseFieldMetricMapping>;
}

export type DatabaseMetricMappings = Record<string, DatabaseTableMetricMapping>;

export interface SqlVariableBinding {
  variableKey: string;
  customParamKey?: string;
  staticValue?: string;
}

export interface DbApiConfig {
  id: string;
  name: string;
  apiGroup?: string;
  description: string;
  method: string;
  path: string;
  customParams: CustomParamDef[];
  databaseInstanceId: string;
  sqlTemplate: string;
  paramBindings: SqlVariableBinding[];
  createdAt: string;
  updatedAt: string;
}

export interface DbApiSummary {
  id: string;
  name: string;
  method: string;
  path: string;
  apiGroup?: string;
  description: string;
  databaseInstanceId: string;
  createdAt: string;
  updatedAt: string;
}

export type ScheduledTaskApiType = 'db-api' | 'forward' | 'api-client' | 'mock';

export interface ScheduledTaskMapping {
  column: string;
  source: string;
}

export interface ScheduledTaskDatabaseSink {
  enabled: boolean;
  instanceId?: string;
  table?: string;
  matchColumns: string[];
  recordPath?: string;
  /** 数据库入库专用映射；旧数据无此字段时回退到任务顶层 mappings */
  mappings?: ScheduledTaskMapping[];
}

export interface ScheduledTaskRedisSink {
  enabled: boolean;
  instanceId?: string;
  key?: string;
  expireSeconds?: number;
  recordPath?: string;
  /** Redis 缓存专用映射（决定每个 Key 写入的值）；旧数据回退到顶层 mappings */
  mappings?: ScheduledTaskMapping[];
}

export interface ScheduledTaskSummary {
  id: string;
  name: string;
  description: string;
  cron: string;
  enabled: boolean;
  apiType: ScheduledTaskApiType;
  apiId: string;
  /** 引用接口的版本固定：undefined/null=跟随最新已发布版本 */
  apiVersion?: number | null;
  jobHandler: string;
  recordPath?: string;
  databaseEnabled: boolean;
  redisEnabled: boolean;
  xxlJobId?: number | null;
  lastRunAt?: string | null;
  lastRunStatus?: string | null;
  lastRunMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledTask extends ScheduledTaskSummary {
  runParams: Record<string, unknown>;
  mappings: ScheduledTaskMapping[];
  databaseSink: ScheduledTaskDatabaseSink;
  redisSink: ScheduledTaskRedisSink;
  currentVersion?: number;
  versionSaved?: boolean;
}

export interface ScheduledTaskVersion {
  id: number;
  version: number;
  comment: string;
  createdAt: string;
  current: boolean;
  config?: Record<string, unknown> | null;
}

export type ScheduledTaskInput = Omit<ScheduledTask, 'id' | 'xxlJobId' | 'lastRunAt' | 'lastRunStatus' | 'lastRunMessage' | 'createdAt' | 'updatedAt' | 'databaseEnabled' | 'redisEnabled'>;

export interface XxlJobGroup {
  id: number;
  appname: string;
  title: string;
}

export interface XxlNativeJob {
  id: number;
  jobGroup: number;
  jobGroupTitle: string;
  jobDesc: string;
  author: string;
  alarmEmail: string;
  scheduleType: string;
  scheduleConf: string;
  executorHandler: string;
  executorParam: string;
  executorRouteStrategy: string;
  childJobId: string;
  misfireStrategy: string;
  executorBlockStrategy: string;
  executorTimeout: number;
  executorFailRetryCount: number;
  triggerStatus: number;
}

export type OfficialApiSourceType = 'mock' | 'db-api' | 'forward' | 'api-client';

export interface OfficialApiSummary {
  id: string;
  name: string;
  method: string;
  path: string;
  externalPath: string;   // 对外调用路径，如 /open/orders/{id}
  sourceType: OfficialApiSourceType;
  sourceId: string;
  sourceName: string;
  description: string;
  apiGroup?: string;      // 上架时继承源接口的分组
  currentVersion: number;
  sourceVersion?: number | null; // 目前上架内容对应的绑定接口版本号（按生效快照内容从来源版本历史反查，不落库）
  sourceLatestVersion?: number | null; // 绑定接口当前最新已发布版本号（大于 sourceVersion 时提示有新版本）
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

/** API接入 / DB API / API编排 手动发布的版本（编排含 active=生效指针标记） */
export interface ModuleVersion {
  id: number;
  version: number;
  comment: string;
  createdAt: string;
  latest: boolean;
  active?: boolean;
  config?: Record<string, unknown> | null;
}

export interface OfficialCallLog extends OfficialCallLogSpans {
  id?: string;
  officialApiId: string | null;
  officialApiName: string | null;
  version?: number | null;
  sourceType: OfficialApiSourceType | null;
  method: string;
  path: string | null;
  requestPath: string;
  statusCode: number;
  success: boolean;
  matched: boolean;
  durationMs: number;
  requestQuery?: string | null;
  requestBody?: string | null;
  responseSnippet?: string | null;
  errorMessage?: string | null;
  clientIp?: string | null;
  calledAt: string;
}

export interface OfficialCallLogStatus {
  enabled: boolean;
  connected: boolean;
  index?: string;
  error?: string | null;
  failedWrites?: number;
}

export interface OfficialTraceSpan {
  seq: number;
  parent: number;
  type: string;         // open-api | route | mock-render | cache | sql | http | orchestration | fetch
  name: string;
  detail?: Record<string, unknown> | null;
  startOffsetMs: number;
  status: 'ok' | 'error';
  durationMs?: number;
  error?: string;
}

export interface OfficialCallLogSpans {
  spans?: OfficialTraceSpan[] | null;
  spanCount?: number;
  hasSpanErrors?: boolean;
}

export interface OfficialCallStats {
  total: number;
  failures: number;
  failureRate: number;
  avgMs: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  peakPerMinute: number;
  topErrors: { error: string; count: number }[];
  slowestCalls: OfficialCallLog[];
  recentFailures: OfficialCallLog[];
}

export interface AiDiagnoseFinding {
  title: string;
  detail: string;
}

export interface AiDiagnoseResult {
  message: string;
  findings: AiDiagnoseFinding[];
  suggestions: AiDiagnoseFinding[];
}
