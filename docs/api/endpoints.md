# API Forge 端点清单（Node 基线，迁移期冻结）

迁移期 Java 必须保持路径、方法、状态码、Cookie、Header 和 JSON 形状。错误体为 `{ "error": "..." }`。成功体不包装 `{code,message,data}`。

Cookie：`xinsd-api-session`，HttpOnly，SameSite=Lax，24h。受保护前缀缺 cookie 时自动签发。

受保护前缀：`/api/database-instances`、`/api/nl2data`、`/api/forwards`、`/api/db-apis`。

## 管理 API

| 方法 | 路径 | 成功状态 | 成功体 | 备注 |
|------|------|----------|--------|------|
| GET | `/api/health` | 200 | `{status,timestamp,nodeEnv,db}` | Java 将 `db` 改为 MySQL 连通信息，仍含 `status/timestamp` |
| GET | `/api/auth/init` | 200 | `{sessionInitialized,userId?,workspaceId?,message?}` | 签发 cookie |
| GET | `/api/mocks` | 200 | `MockAPISummary[]` | |
| POST | `/api/mocks` | 201 或 200 | Mock 实体 | `action=toggle` 时 200 |
| GET | `/api/mocks/{id}` | 200 | Mock 实体 | |
| PUT/PATCH | `/api/mocks/{id}` | 200 | Mock 实体 | |
| DELETE | `/api/mocks/{id}` | 200 | `{success:true}` | |
| GET | `/api/api-client` | 200 | `ApiClientSummary[]` | |
| POST | `/api/api-client` | 201 | 实体 | |
| GET/PUT/PATCH/DELETE | `/api/api-client/{id}` | 200 | 实体或 `{success:true}` | |
| GET | `/api/api-client/{id}/versions` | 200 | 版本数组 | 手动发布版本，含 `latest` 标记 |
| POST | `/api/api-client/{id}/versions` | 200 | 版本 | 发布新版本：`{comment?}`，快照不含 sample；配置与最新版本一致时报 400 |
| GET | `/api/api-client/{id}/versions/{versionId}` | 200 | 版本详情 | 含 `config` 快照 |
| POST | `/api/api-client/{id}/versions/{versionId}/restore` | 200 | 实体 | 把该版本配置写回主表编辑区 |
| DELETE | `/api/api-client/{id}/versions/{versionId}` | 200 | `{success:true}` | 被编排目标/fetch 节点/定时任务固定引用时 400 拒绝 |
| GET | `/api/groups/{name}/variables` | 200 | `KeyValuePair[]` | name URL 解码 |
| PUT | `/api/groups/{name}/variables` | 200 | `{success,variables}` | body 必须为数组 |
| POST | `/api/proxy` | 200 | `{status,statusText,headers,data,time}` | SSRF 防护后仍返回该形状 |
| GET | `/api/forwards` | 200 | `ApiForwardSummary[]` | |
| POST | `/api/forwards` | 201 | 实体 | |
| GET/PUT/PATCH/DELETE | `/api/forwards/{id}` | 200 | 实体或 `{success:true}` | 实体含 `targetVersion`（目标版本固定，null=跟随最新）与 `currentOrchestrationVersion`（生效编排版本指针） |
| POST | `/api/forwards/execute` | 200 | `{status,headers,data,meta}` | 需 session |
| POST | `/api/forwards/orchestrate` | 200 | `{result}` 或 `{result,nodeId}` 或 `{result,nodeResults,nodeId}` | mode: full/single/upto |
| POST | `/api/forwards/ai-chat` | 200 | 现有 AI 对话 JSON | |
| GET | `/api/forwards/{id}/versions` | 200 | 版本数组 | 编排设置版本，含 `latest` 与 `active` 标记 |
| POST | `/api/forwards/{id}/versions` | 200 | 版本 | 发布编排版本：`{comment?}`，快照编排设置并立即生效 |
| GET | `/api/forwards/{id}/versions/{versionId}` | 200 | 版本详情 | 含 `config`（编排设置快照） |
| POST | `/api/forwards/{id}/versions/{versionId}/activate` | 200 | 版本 | 切换生效指针（编辑区不动） |
| POST | `/api/forwards/{id}/versions/{versionId}/restore` | 200 | 实体 | 把该版本编排设置写回编辑区 |
| DELETE | `/api/forwards/{id}/versions/{versionId}` | 200 | `{success:true}` | 生效版本与被定时任务固定的版本不可删 |
| GET | `/api/db-apis` | 200 | `DbApiSummary[]` | |
| POST | `/api/db-apis` | 201 | 实体 | |
| GET/PUT/PATCH/DELETE | `/api/db-apis/{id}` | 200 | 实体或 `{success:true}` | |
| POST | `/api/db-apis/execute` | 200 | `{columns,rows,summary,_meta}` | |
| POST | `/api/db-apis/ai-chat` | 200 | 现有 AI 对话 JSON | |
| GET | `/api/db-apis/{id}/versions` | 200 | 版本数组 | 手动发布版本，含 `latest` 标记 |
| POST | `/api/db-apis/{id}/versions` | 200 | 版本 | 发布新版本：`{comment?}`；配置与最新版本一致时报 400 |
| GET | `/api/db-apis/{id}/versions/{versionId}` | 200 | 版本详情 | 含 `config` 快照 |
| POST | `/api/db-apis/{id}/versions/{versionId}/restore` | 200 | 实体 | 把该版本配置写回编辑区 |
| DELETE | `/api/db-apis/{id}/versions/{versionId}` | 200 | `{success:true}` | 被固定引用时 400；删最新版本后运行时回退次新版本 |
| GET | `/api/database-instances` | 200 | `DatabaseInstanceSummary[]` | 需 session |
| POST | `/api/database-instances` | 201 | 实体 | 需 session |
| GET/PUT/DELETE | `/api/database-instances/{id}` | 200 | 实体或 `{success:true}` | 需 session |
| POST | `/api/database-instances/validate` | 200 | `{ok,message}` | |
| GET | `/api/database-instances/{id}/schema` | 200 | `DatabaseSchemaPayload` | |
| POST | `/api/database-instances/{id}/preview` | 200 | 预览 payload | |
| POST | `/api/database-instances/{id}/query` | 200 | `DatabaseQueryPayload` | |
| GET/PUT | `/api/database-instances/{id}/semantic-model` | 200 | 语义模型 | POST 生成草稿 |
| GET/PUT | `/api/database-instances/{id}/metric-mappings` | 200 | 映射 | |
| GET | `/api/ai-models` | 200 | `AIModelProfileSummary[]` | 不含 token |
| POST | `/api/ai-models` | 201 | summary | |
| GET/PUT/PATCH/DELETE | `/api/ai-models/{id}` | 200 | summary 或 `{success:true}` | |
| POST | `/api/ai-models/validate` | 200 | `{ok,message,signature}` | |
| POST | `/api/nl2data` | 200 | `{message,sql,execution?,prompt}` | 需 session |
| POST | `/api/nl2data/execute` | 200 | 执行 payload | 需 session |
| GET | `/api/nl2data/history` | 200 | 历史数组 | |
| POST | `/api/nl2data/history` | 201 | 历史实体 | |
| DELETE | `/api/nl2data/history/{id}` | 200 | `{success:true}` | |

## 运行时网关

| 方法 | 路径 | 说明 |
|------|------|------|
| * | `/mock/**` | Mock 运行时；流式为 SSE `text/event-stream`。请求头 `api-forge-key` |
| * | `/db-api/**` | DB API 运行时，与管理页同前缀；JSON `{data,columns,summary}`。请求头 `api-forge-key` |
| * | `/api-forward/**` | API 编排运行时，与管理页同前缀。请求头 `api-forge-key` |

复制 cURL 时调用 `POST /api/runtime-keys`（需会话）签发密钥。body 为 `{kind: "mock"|"db-api"|"forward", apiId}`，响应 `{key, header, expiresAt, ttlHours}`。密钥 12 小时有效，且只允许访问签发时的接口（种类 + 方法 + 路径）。缺少或无效返回 401 `{error}`，密钥有效但不匹配该接口返回 403。管理接口 `/api/**` 不使用该头。调试执行与定时任务在进程内调用，不经过这道校验。

`/open/**` 使用项目应用签发的永久 `api-forge-key`，只放行该项目已绑定且项目处于开启状态的正式接口。项目关闭时密钥返回 401「已停用」。12 小时密钥不能访问 `/open`，项目密钥也不能访问 `/mock`、`/db-api`、`/api-forward`。

## 项目应用

| 方法 | 路径 | 成功码 | 说明 |
|------|------|--------|------|
| GET | `/api/project-apps` | 200 | 列表，含永久 `key` 与 `apiCount` |
| POST | `/api/project-apps` | 200 | `{name, description?}`，创建时签发永久密钥 |
| GET | `/api/project-apps/{id}` | 200 | 详情，含绑定的正式接口、`stream`、`qps`、`qpm` |
| PUT | `/api/project-apps/{id}` | 200 | 改名称和说明，密钥不变 |
| POST | `/api/project-apps/{id}/toggle` | 200 | 开启或关闭项目。关闭后该密钥返回 401「已停用」 |
| POST | `/api/project-apps/{id}/rotate-key` | 200 | 重置永久密钥，旧密钥立即失效 |
| DELETE | `/api/project-apps/{id}` | 200 | 删除项目与绑定，密钥立即失效 |
| POST | `/api/project-apps/{id}/apis` | 200 | `{officialApiId, qps?, qpm?}`，只能添加正式接口 |
| PUT | `/api/project-apps/{id}/apis/{officialApiId}` | 200 | 写入完整配额。流式接口用 `qpm`，其余用 `qps`；另支持 `dailyLimit` 和流式 `concurrentLimit`。运行时实际执行，超限 429 |
| DELETE | `/api/project-apps/{id}/apis/{officialApiId}` | 200 | 解除绑定 |

## 明确不迁移

`/api/db-harness/**`、`/api/nl2data/harness`、`/api/database-instances/{id}/semantic-upgrades/**`。

## 正式接口（Java 扩展，V5）

对外稳定契约：上架时保存源接口配置快照为版本，`/open/**` 始终按「当前生效版本」的快照执行；源接口后续修改不影响已上架接口。回退 = 切换生效版本指针（不产生新版本）。错误体同样为 `{ "error": "..." }`。

| 方法 | 路径 | 成功码 | 响应体 | 说明 |
|------|------|--------|--------|------|
| GET | `/api/official-apis` | 200 | `OfficialApiSummary[]` | 含 `externalPath`（`/open` + path）、`currentVersion`、`enabled` |
| POST | `/api/official-apis` | 200 | summary | 上架/上架新版本：`{sourceType: 'mock'\|'db-api'\|'forward'\|'api-client', sourceId, sourceVersion?, comment?}`；`sourceVersion` 固定冻结源接口该版本（null=最新已发布，无版本则实时）；配置与最新版本一致时不产生新版本 |
| GET | `/api/official-apis/{id}` | 200 | summary | |
| DELETE | `/api/official-apis/{id}` | 200 | `{success:true}` | 删除接口与全部版本 |
| POST | `/api/official-apis/{id}/toggle` | 200 | summary | 上架/下架（停用后 `/open` 调用 404） |
| GET | `/api/official-apis/{id}/versions` | 200 | 版本数组 | 含 `active` 标记 |
| GET | `/api/official-apis/{id}/versions/{versionId}` | 200 | 版本详情 | 含 `config` 快照 |
| POST | `/api/official-apis/{id}/versions/{versionId}/rollback` | 200 | summary | 回退到指定版本 |
| * | `/open/**` | — | 按来源类型 | 请求头为项目应用的永久 `api-forge-key`。Mock 快照走 mock 响应渲染（含流式）；db-api 快照返回 `{data,columns,summary}`；forward 快照返回上游响应。版本切换会清理对应 Redis 结果缓存 |

### 正式接口调用日志（ES 存储）

`/open/**` 的每次调用（含未匹配、已下架、执行异常）由 `OfficialCallLogStore` 异步写入 Elasticsearch（索引默认 `apiforge-official-calls`，配置 `app.elasticsearch.base-url/enabled/index`，环境变量 `APP_ES_URL/APP_ES_ENABLED/APP_ES_CALL_INDEX`）。写入失败不阻断调用，只记 ERROR 并计数；查询失败直接返回错误，不做静默降级。

| 方法 | 路径 | 成功码 | 响应体 | 说明 |
|------|------|--------|--------|------|
| GET | `/api/official-call-logs` | 200 | `{total,page,size,items}` | `officialApiId?`（不传查全部）、`projectAppId?`（只返回使用该项目密钥的调用，可与接口同时传；更早未记录项目的调用不出现）、`status=all\|success\|failure`、`keyword?`（路径/接口名子串、错误信息分词+子串）、`page`、`size`(≤100)；按 `calledAt` 倒序 |
| GET | `/api/official-call-logs/status` | 200 | `{enabled,connected,index,error,failedWrites}` | ES 采集健康状态，前端展示 |

日志文档字段：`officialApiId/officialApiName/version/sourceType/method/path/requestPath/statusCode/success/matched/durationMs/requestQuery/requestBody/responseSnippet(截断4KB)/errorMessage/clientIp/calledAt`。不记录请求头（避免泄露凭据）。

### 调用追踪（链路查询）

每次 `/open` 调用在日志文档内嵌 `spans[]`（`seq/parent/type/name/detail/startOffsetMs/status/durationMs/error`，一次调用一棵 span 树），并带 `spanCount`、`hasSpanErrors`。span 类型：`open-api`（根）、`route`、`mock-render`、`cache`（Redis 读，含 hit/miss）、`sql`（SQL 执行）、`http`（外呼/自调用）、`orchestration`（结果编排）、`fetch`（编排取数节点，并行线程通过编排 context 的 `$trace` 键传递收集器）。span detail 中的长文本（SQL/URL）截断至 300 字符。

- `GET /api/official-call-logs` 新增 `from`/`to`（ISO，含时区）按 `calledAt` 范围过滤。
- 前端专页 `/official-trace`（侧边栏「调用追踪」）：调用记录表 + 链路瀑布图（按 startOffsetMs 定位、按耗时定宽、错误 span 红色）+ 请求/响应/错误详情面板。

### 调用统计与 AI 诊断

| 方法 | 路径 | 成功码 | 响应体 | 说明 |
|------|------|--------|--------|------|
| GET | `/api/official-call-logs/stats` | 200 | `{total,failures,failureRate,avgMs,p50Ms,p95Ms,p99Ms,peakPerMinute,topErrors[],slowestCalls[],recentFailures[]}` | ES 聚合：`officialApiId?`、`projectAppId?`（只统计使用该项目密钥的调用，可与接口同时传）、`from?/to?`；`peakPerMinute` 为每分钟调用数峰值（并发参考）；slowest/recentFailures 各取 5 条样本（含 spans） |
| GET | `/api/official-call-logs/project-windows` | 200 | `{projectId,projectName,total{counts,qpsPeaks,sources},apis[]}` | `projectAppId` 必填。只统计使用该项目 `api-forge-key` 的 `/open` 调用。六个滚动窗口的调用量与峰值 QPS，含合计和每个接口。更早、未记录项目的调用不计入 |
| GET | `/api/official-call-logs/trend` | 200 | `{granularity,timeZone,buckets[{start,total,failures,avgMs}]}` | 调用量趋势：`officialApiId?`、`projectAppId?`（只统计该项目密钥的调用）、`granularity=day\|month\|year`（近 30 天 / 12 个月 / 5 年）、`timeZone`（IANA，如 `Asia/Shanghai`，决定桶边界）；空桶补 0，`start` 为桶起点 epoch 毫秒 |
| POST | `/api/official-call-logs/ai-diagnose` | 200 | `{message,findings[],suggestions[]}` | `{callId?}` 非空诊断单条调用（含链路），否则按 `{officialApiId?,windowMinutes?}` 聚合诊断；`selectedModel{profileId,modelId}` 缺省时回退到「模型管理」默认对话模型，未配置则 400 提示。prompt：`prompts/official-call-diagnose.md` |

前端 `/official-trace` 专页新增：统计条（成功率/分位耗时/峰值/Top 错误）、工具栏「AI 诊断」（聚合模式）、展开详情内「AI 排查此调用」（单调用模式）与「查看 xx 配置 →」跳转（db-api 带 `?edit=` 直达编辑，mock/forward 跳模块页）。

## 自动化测试中心与配额用量

新增接口与运行口径见 [自动化测试与应用配额](../modules/自动化测试与应用配额.md)。

## 数据同步与业务查询服务

同步策略、批次运行/重跑、时间段补跑及查询资产的 CRUD、验证、发布接口见 [数据同步与查询服务](../modules/数据同步与查询服务.md#管理接口)。

## 接口契约与文档门户

契约草稿、发布历史、差异比较、OpenAPI 导出和文档门户接口见 [接口契约与文档门户](../modules/接口契约与文档门户.md#管理接口)。
