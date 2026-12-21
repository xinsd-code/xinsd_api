# API Forge（xinsd-api）技术架构分析

> 基于仓库 README、`docs/`、前后端配置与源码入口的对照分析（截至 2026-10-31）。  
> 结论以当前可运行代码为准；部分历史文档（如仍写 SQLite 主存储、前端 TypeScript 编排为唯一运行时）已过时，文中已标注。

---

## 1. 系统定位与核心能力概览

**API Forge** 是面向研发与数据团队的前后端分离 **API 研发辅助平台**：Next.js 管理台 + Java 17 Spring Boot 后端。价值主张是把「Mock 联调 → 接口调试 → 虚拟转发/数据编排 → SQL 接口化 → 自然语言取数 → 正式对外发布」收敛到同一工作台。

| 能力域 | 定位 | 管理入口 | 运行时入口 |
|--------|------|----------|------------|
| Mock 工作台 | 本地联调接口模拟（动态路径、Body 匹配、SSE 流式） | `/` | `/mock/**` |
| API 接入 | 类 Postman 调试；经 `/api/proxy` 出站，解决跨域 | `/api-client` | （调试经代理，非公开运行时） |
| API 转发 & 编排 | 虚拟路径 → Mock / Client / DB API；可选 DAG 编排 | `/api-forward` | `/api-forward/**` |
| DB API | 只读 SQL/Mongo 模板封装为标准 HTTP | `/db-api`、`/db-api-editor/[id]` | `/db-api/**` |
| NL2DATA | NER + SQL 两阶段自然语言取数 | `/nl2data` | 仅管理 API |
| 数据库实例 / 语义 | MySQL/PG/Redis/Mongo 连接与字段语义 | `/database-instances` | — |
| 模型管理 | OpenAI Compatible Chat/Embedding | `/model-management` | — |
| 定时任务 | 调度平台内任务 + XXL-Job 集成 | `/scheduled-tasks` | 执行器回调 |
| 正式接口 / 项目应用 | 源接口快照上架；项目永久密钥访问 | `/official-api`、`/project-apps` | `/open/**` |
| 调用追踪 | ES 调用日志、span 瀑布图、AI 诊断 | `/official-trace` | — |

演进脉络（从代码与 Flyway 可见）：早期元数据在 SQLite（仍保留 `SqliteMysqlMigrator` 与导入脚本）→ 现以 **MySQL `ai_agent` + Flyway** 为权威；运行时逻辑从 Node 迁移到 **Java**（契约冻结于 `docs/api/endpoints.md`）；正式接口可再拆出独立进程 `OfficialRuntimeApplication`（默认 8081，只暴露 `/open`）。

---

## 2. 整体架构

### 2.1 部署拓扑（前后端分离）

```
Browser
   │
   ▼
Next.js 16（frontend/，端口 3000）
   │  页面：App Router CSR
   │  rewrite：
   │    beforeFiles: /db-api/:path+ 、/api-forward/:path+  → Java
   │    afterFiles:  /api/** 、/mock/** 、/open/**         → Java
   ▼
Spring Boot 3（backend/，端口 8080；可选 openruntime 8081）
   ├─ /api/*              管理接口（Cookie 会话）
   ├─ /mock/**            Mock 运行时（api-forge-key）
   ├─ /db-api/**          DB API 运行时（api-forge-key）
   ├─ /api-forward/**     转发+编排运行时（api-forge-key）
   └─ /open/**            正式接口（项目永久 key）
   │
   ├── MySQL ai_agent          平台元数据（Flyway + MyBatis）
   ├── 业务数据源（按实例）      MySQL / PostgreSQL / MongoDB / Redis
   ├── Elasticsearch（可选）   /open 调用日志与追踪
   ├── XXL-Job Admin（可选）   定时调度
   └── 外部 LLM（OpenAI Compatible）
```

生产常见形态：Nginx 分流 → Next(3000) 管页面、Java(8080) 管 API/运行时；PM2 托管 Next（`frontend/ecosystem.config.js`）。`backend/docker-compose.yml` 仅拉起本机绑定的 MySQL 8，不包含完整应用栈。

### 2.2 模块边界

| 层 | 包 / 目录 | 职责 |
|----|-----------|------|
| 前端页面 | `frontend/src/app/*` | 工作台 UI；不持有业务库连接 |
| 前端纯逻辑 | `frontend/src/lib/*` | 类型、路径匹配、编排引擎镜像、SQL 模板工具、黄金测试对照 |
| 前端组件 | `frontend/src/components/*` | 编辑器、编排画布（React Flow）、版本/依赖面板 |
| 后端业务模块 | `com.xinsd.apiforge.module.*` | 按域：mock / forward / dbapi / nl2data / official / … |
| 集成能力 | `com.xinsd.apiforge.integration.*` | 编排引擎、外呼 HTTP、外部库客户端、LLM、Redis 结果缓存、SQL 编译与护栏 |
| 安全 | `com.xinsd.apiforge.security.*` | 会话、运行时 Key、加密、SSRF、限流、路径规范化 |
| 正式运行时进程 | `com.xinsd.openruntime.*` | 独立 Spring Boot，裁剪管理面，只服务 `/open` |

原则：**管理配置走 `/api/**` + Cookie；公开调用走运行时前缀 + `api-forge-key`**。调试执行与定时任务可用进程内调用 / `InternalCallToken` 绕过 Key 过滤器。

### 2.3 典型请求链路

**A. 管理台写配置**

1. 浏览器访问 Next 页面（如 `/api-forward`）  
2. `fetch('/api/forwards')` → Next rewrite → Java `ForwardController`  
3. `SessionFilter` 校验 Cookie `xinsd-api-session`  
4. Service 经 MyBatis 读写 MySQL，必要时 `RouteCache.evict()`

**B. 外部调用转发运行时**

1. `GET /api-forward/foo?x=1` + Header `api-forge-key`  
2. Next `beforeFiles` 代理到 Java（避免与同名前缀管理页冲突）  
3. `ApiForgeKeyFilter` 校验 12h 一次性 Key（种类+方法+路径绑定）  
4. `ForwardService.runtime` → 路由匹配 → `executeRuntime`（取目标 → 可选 Redis 缓存 → 可选编排）→ 返回

**C. 正式接口**

1. `GET /open/...` + 项目永久 Key  
2. `OfficialApiService` 按生效版本快照分发到 Mock / DB API / Forward / Client 执行路径  
3. `OfficialCallLogStore` 异步写 ES（失败不阻断调用）

---

## 3. 前端技术栈与目录 / 页面结构

### 3.1 技术栈

| 项 | 选型 |
|----|------|
| 框架 | Next.js **16.1.6** App Router + React **19.2** |
| 语言 | TypeScript 5；Node `>=20 <21` |
| 样式 | CSS Modules + 全局 CSS Variables（非 Tailwind） |
| 编辑器 | Monaco（`@monaco-editor/react`） |
| 编排画布 | `@xyflow/react` 12.x |
| 路由匹配（前端侧） | `path-to-regexp` |
| 测试 | `npm run test:golden` → `tests/golden-engine.test.ts`（编排引擎前后端对齐） |

前端 **不** 再实现生产运行时（历史 `technical-guide` 中「`[...path]/route.ts` 分发」已由 Java + Next rewrite 取代）。`src/lib/orchestration-engine.ts` / `orchestration-graph.ts` 保留为 **镜像实现**，供画布预览、体检与黄金测试，与后端 `OrchestrationEngine` 约定 `MAX_FETCH_NODES = 2` 等约束一致。

### 3.2 关键目录

```
frontend/
├── next.config.ts          # JAVA_BACKEND_URL rewrite / redirect
├── ecosystem.config.js     # PM2；无 APP_ADMIN_PASSWORD 时 HOSTNAME=127.0.0.1
├── scripts/bind-host.js    # 开发/启动监听地址与口令联动
├── src/app/                # 页面
├── src/components/         # UI；orchestration/ 子目录为 DAG 编辑器
├── src/lib/                # 无副作用工具与类型
└── tests/golden-engine.test.ts
```

### 3.3 页面结构（与 Sidebar 一致）

| 路径 | 页面 |
|------|------|
| `/` | Mock 接口 |
| `/api-client` | API 接入 |
| `/db-api` | DB API 列表 |
| `/db-api-editor/[id]` | DB API SQL 编辑（旧 `/db-api/editor/:id` 重定向至此，避免被 runtime rewrite 吞掉） |
| `/nl2data` | 自然语言取数 |
| `/api-forward` | API 编排 |
| `/scheduled-tasks` | 定时任务 |
| `/official-api`、`/official-api/[id]` | 正式接口 |
| `/project-apps` | 项目应用与永久密钥 |
| `/official-trace` | 调用追踪 / 统计 / AI 诊断 |
| `/model-management` | 模型管理 |
| `/database-instances`、`.../metrics` | 实例与指标看板 |

代理细节（`next.config.ts`）：`/db-api`、`/api-forward` **管理页本身** 由 Next 渲染；带至少一段路径的子请求走 `beforeFiles` 到 Java。`/api`、`/mock`、`/open` 走 `afterFiles`。

---

## 4. 后端技术栈、分层与主要 API 域

### 4.1 技术栈

| 项 | 选型 |
|----|------|
| 运行时 | Java 17，Spring Boot **3.3.5** |
| Web | spring-boot-starter-web + validation |
| 持久化 | JDBC + **MyBatis** 3.0.4 + **Flyway**（mysql） |
| 元数据库 | MySQL Connector/J → 库 `ai_agent` |
| 业务驱动 | PostgreSQL JDBC、MongoDB sync driver、Lettuce、HikariCP |
| 文档 | springdoc-openapi（`/api/openapi.json`） |
| 调度 | xxl-job-core 2.4.2 |
| 迁移残留 | sqlite-jdbc（一次性导入，非主路径） |

入口：`com.xinsd.apiforge.ApiForgeApplication`（排除 Spring Redis/Mongo 自动配置——连接由 `ExternalDatabaseClient` 按实例自建池）。

正式对外可选第二入口：`com.xinsd.openruntime.OfficialRuntimeApplication`（profile `runtime`，ComponentScan 排除管理专用 Bean）。

### 4.2 分层与包结构

```
com.xinsd.apiforge
├── ApiForgeApplication
├── config/          WebConfig(CORS)、AdminBindGuard、XxlJobConfig …
├── security/        SessionFilter、ApiForgeKeyFilter、CryptoService、SsrfGuard、RateLimitFilter、RequestPaths
├── common/          ApiException、RouteCache、Jsons、Ids、GlobalExceptionHandler …
├── integration/     OrchestrationEngine、ExternalDatabaseClient、OutboundHttpClient、LlmClient …
├── module/
│   ├── auth / access / mock / apiclient / group / proxy
│   ├── forward / dbapi / databaseinstance / nl2data / aimodel
│   ├── official / project / scheduledtask / dependency / health / gateway
├── migration/       SqliteMysqlMigrator
└── migrate/         启动期迁移钩子（APP_MIGRATE_*）
```

常见模式：**Controller 薄封装 + Service 承载业务**；部分 Service 用 `@RequestBody` 注解风格方法由 Controller 转发。路由运行时用内存 `RouteCache`（全量列表缓存，写操作 `evict`）。

### 4.3 主要 API 域（摘要）

完整契约见 `docs/api/endpoints.md`。按前缀：

| 前缀 | 代表 Controller | 说明 |
|------|-----------------|------|
| `/api/mocks` + `/mock/**` | MockController | CRUD + 运行时 |
| `/api/api-client` | ApiClientController | 含版本 publish/restore |
| `/api/proxy` | ProxyController | 出站代理（SSRF） |
| `/api/forwards` + `/api-forward/**` | ForwardController | CRUD、execute、orchestrate、ai-chat、runtime |
| `/api/db-apis` + `/db-api/**` | DbApiController | 同上结构 |
| `/api/database-instances` | DatabaseInstanceController | 校验、schema、preview、query、语义/指标 |
| `/api/nl2data*` | Nl2DataController | chat / execute / history |
| `/api/ai-models` | AiModelController | 含 validate |
| `/api/groups/{name}/variables` | GroupController | 分组变量 |
| `/api/scheduled-tasks*` | ScheduledTaskController | 平台任务 + XXL 控制台代理 |
| `/api/official-apis*`、`/api/official-call-logs*` | OfficialApiController | 上架、版本、日志、统计、AI 诊断 |
| `/api/project-apps*` | ProjectAppController | 项目与 Key 绑定 |
| `/api/runtime-keys` | RuntimeKeyController | 签发 12h 运行时 Key |
| `/api/auth/*`、`/api/health` | Auth / Health | 公开或初始化 |
| `/open/**` | OfficialApiController / OfficialRuntimeController | 正式运行时 |

错误体约定：`{ "error": "..." }`；成功体一般不包一层 `{code,data}`。

---

## 5. 数据层：MySQL / PostgreSQL / Redis / MongoDB 如何使用

### 5.1 平台元数据 —— MySQL

- 连接：`application.yml` → `MYSQL_URL` 等，默认 `jdbc:mysql://localhost:3306/ai_agent`  
- 迁移：`classpath:db/migration`（V1–V12）  
- 访问：MyBatis Mapper XML + 注解 Record  

核心表（V1 及后续）：`sessions`、`mock_apis`、`api_clients`、`api_groups`、`api_forwards`、`db_apis`、`database_instances`、`ai_model_profiles`、`nl2data_session_history`；其后增加 `scheduled_tasks*`、`official_apis*`、版本表、`api_forge_keys`、`project_apps*` 等。

敏感字段（密码、`connection_uri`、模型 Token）经 `CryptoService` 以 `enc:` 前缀落库；`APP_CRYPTO_KEY` 缺失或弱默认值时启动失败。

### 5.2 业务数据源 —— 按「数据库实例」动态连接

`database_instances.type` ∈ `mysql` | `pgsql` | `mongo` | `redis`。  
统一出口：`ExternalDatabaseClient`（~1063 行）：

| 类型 | 实现要点 |
|------|----------|
| MySQL / PG | Hikari 池按实例缓存；`setReadOnly(true)`；`SqlSupport.ensureReadonlySql`；行数上限 `app.query.max-rows`（默认 500） |
| MongoDB | sync driver；命令 JSON；拦截 `$out/$merge/$where/$function/$accumulator` |
| Redis | Lettuce；只读命令白名单；亦用于 **结果缓存读写**（见下） |

NL2DATA / DB API / 实例预览查询都走此客户端。定时任务 sink 还可能调用 `upsertRelational` / `upsertMongo`（写路径与只读查询分离）。

### 5.3 Redis 的两种角色

1. **业务结果缓存（主路径）**  
   DB API / Forward / fetch 节点的 `redisConfig` 指向某个 **type=redis 的数据库实例**，由 `RedisCacheService` + `RedisKeys.buildCacheKey` 读写。命中故障降级为 miss，不阻断主流程。调试预览刻意跳过缓存写入，避免污染运行时 Key 空间。

2. **`application.yml` 中的 `spring.data.redis`**  
   配置了 host/port，但应用排除了 `RedisAutoConfiguration`；平台侧并不走 Spring Data Redis 自动 Bean。实际缓存依赖「用户配置的 Redis 实例」。运维文档里的 `REDIS_HOST` 更多是环境对齐/历史习惯，需与「实例管理里登记的 Redis」区分理解。

### 5.4 Elasticsearch

`app.elasticsearch.*`：正式接口调用日志索引（默认 `apiforge-official-calls`）。`enabled=false` 停止采集与查询。日志含 span 树（`open-api` / `route` / `mock-render` / `cache` / `sql` / `http` / `orchestration` / `fetch`）。

### 5.5 SQLite

仅迁移与备份脚本路径（`data/mock-data.db`、`APP_MIGRATE_*`）。禁止与 MySQL 双写（README / `.env.example` 明确）。

---

## 6. 核心子系统：设计要点与数据流

### 6.1 Mock

**匹配**：`MockRuntime.find` 顺序扫描缓存列表——方法（含 `*`）→ `PathMatcher` 动态路径 → Header/Query 键值对 → `JsonBodyMatcher` 请求体。  

**响应**：`respond` 支持延迟（封顶 10s）、分组变量与路径参数替换、普通 JSON、SSE `StreamingResponseBody`。  

**数据流**：CRUD → MySQL `mock_apis` → `RouteCache`；运行时 `/mock/**` → Key 校验 → Match → respond。正式接口上架 Mock 时执行 **快照**，后续改源不影响 `/open`。

### 6.2 API 转发（Forward）

配置存 `api_forwards`：`target_type`（mock / api-client / db-api）、`target_id`、`param_bindings`、`orchestration`、`redis_config`、编排版本指针 `current_orchestration_version`。

**执行（`ForwardService.executeRuntime`）**：

```
入参规范化 → Redis 读缓存（可选，命中则短路）
    │
    ├─ target=db-api → resolveConfig / targetSnapshot → DbApiService.executeConfig
    │                     → applyOrchestration → 写缓存信封 {status,headers,data}
    │
    └─ target=mock|api-client → 拼 URL / 出站 HTTP（mock 走 publicBaseUrl+/mock）
                              → 参数绑定（入参绑定 | 静态值；可写 body）
                              → applyOrchestration → 写缓存
```

`targetSnapshot` 用于正式接口冻结；未冻结时按 `targetVersion`（固定版本或跟随最新）解析。mock 目标通过本机 HTTP 自调用，内部可用 `InternalCallToken`。

### 6.3 高级编排（Orchestration）

**权威运行时**：Java `integration/OrchestrationEngine`（~1186 行）。  

**图模型**：节点 + edges；无 edges 时退化为按 `order` 串成链。端点 `__input__` / `__output__`。同层无依赖节点可并行（固定线程池，最多约 8；`IN_POOL` ThreadLocal 防止嵌套 fetch 死锁）。  

**节点类型**：`filter` / `map` / `compute` / `sort` / `fetch` / `join` / `output`。  
`fetch` 上限 **2**；通过 `SourceFetcher` 回调拉取 Mock/Client/DB API/HTTP，写入 `$sources`；支持节点级 Redis 缓存与 `$param` / 路径模板。  

**前端**：React Flow 画布 + AI Chat（`POST /api/forwards/ai-chat`，prompt `orchestration-ai-chat.md`）；调试 `orchestrate` 支持 full / single / upto。

**数据流小结**：转发拿到主响应 → 若有 nodes → DAG 分层执行 → 最终结果（可再缓存）。

### 6.4 DB API

配置：`sql_template` + `{{var}}` + `param_bindings` + 绑定的 `database_instance_id`。  

**执行**：`SqlCompiler` 编译模板 → `SqlSupport` 只读护栏 → `ExternalDatabaseClient.query` → 统一 `{data/rows, columns, summary}`。  

**运行时** `/db-api/**`：按 **最新已发布版本**（无版本则实时配置）执行；带 Redis 缓存头 `X-DB-API-Cache`。编辑器调试走 `/api/db-apis/execute`，跳过缓存写。  

**AI**：`/api/db-apis/ai-chat` 注入 schema / 指标映射生成 SQL。

### 6.5 NL2DATA

实现：`Nl2DataService`（两阶段，**非**文档早期描述的多智能体 Workspace 编排器）。

```
选模型 + 数据源（mysql|pgsql|mongo）
    → schema + SemanticModels.effectiveMappings
    → NER：prompt nl2data-ner.md + 候选实体 → LLM → JSON
    → SQL：prompt nl2data-agent.md + NER + compact schema → LLM
    → normalize（SQL 引擎）+ ensureNl2DataGuardrails（禁注释与写关键字）
    → ExternalDatabaseClient 执行
    → 可选写入 nl2data_session_history（问句 / SQL / 完整 Prompt）
```

`/api/nl2data/execute` 可跳过生成、直接跑已有 SQL（仍过护栏）。语义配置保存在实例的 `semantic_model` / `metric_mappings`，保存后派生统一映射供 NER 与编辑器消费。

### 6.6 正式接口与项目应用（延伸主链）

源类型上架 → `official_api_versions.config` 快照 → `/open` 始终按 **current_version** 执行。  
项目应用持有永久 `api-forge-key`，只放行已绑定且项目启用的正式接口；与 12h 调试 Key **互斥**（过滤器分 kind）。  
可选独立 `openruntime` 进程缩放对外流量；需注意与管理进程之间 **RouteCache 跨进程失效**（见第 8 节）。

---

## 7. 鉴权、配置、部署与运行时依赖

### 7.1 鉴权模型

| 通道 | 机制 |
|------|------|
| 管理 `/api/**` | Cookie `xinsd-api-session`（HttpOnly、SameSite=Lax、TTL 24h）。`/api/auth`、`/api/health` 公开。`SessionFilter` 使用 `RequestPaths.canonical`（UrlPathHelper 解码并去分号），避免编码绕过。 |
| 口令模式 | 设置 `APP_ADMIN_PASSWORD` 后需登录；`AdminBindGuard`：无口令时管理端口强制 `127.0.0.1`，显式非回环地址则拒绝启动。前端 PM2/`bind-host` 无口令时同样只绑回环。 |
| 运行时 12h Key | `POST /api/runtime-keys`；Header `api-forge-key`；绑定 kind+method+path |
| 项目永久 Key | `/open` only；项目关闭 → 401 |
| 内部调用 | `InternalCallToken` Header，供自调用 / 定时任务 |
| 出站 | `SsrfGuard`（`APP_SSRF_ALLOW_PRIVATE`）；`OutboundHttpClient` 超时与响应体大小限制 |
| 限流 | `RateLimitFilter`：运行时与 AI 分配额（`app.ratelimit.*`） |

注意：无口令时「Java 只听回环」并不能单独构成完整边界——若 Next 对公网开放且 rewrite 到回环 Java，仍可能经前端拿到匿名会话（运维上必须口令或前端同样绑本机）。

### 7.2 关键配置

| 来源 | 用途 |
|------|------|
| `backend/.../application.yml` | 端口、数据源、Flyway、会话、HTTP/LLM 超时、限流、CORS、SSRF、ES、XXL、迁移 |
| `application-runtime.yml` | openruntime profile |
| `.env.example` / `.env.production` | 前后端共享运维变量模板 |
| `frontend/next.config.ts` | `JAVA_BACKEND_URL` |
| 模型 / 库实例 | UI 配置落 MySQL（非 .env） |

### 7.3 部署与依赖

**本地最小集**：Node 20、Java 17、Maven 3.9+、MySQL 8（`ai_agent`）、业务 Redis 实例（若启用缓存）、可选 ES / XXL。

**启动**：

```bash
# backend
export APP_CRYPTO_KEY=...   # 必填
export APP_ADMIN_PASSWORD=...  # 公网必填
mvn spring-boot:run

# frontend
JAVA_BACKEND_URL=http://127.0.0.1:8080 npm run dev
```

**Docker Compose**：仅 MySQL（`127.0.0.1:3306`，库 `ai_agent`，用户 `apiforge`）。  

**生产**：见 `docs/ops/deploy-production.md`、`docs/ops/ops-java-backend.md`——Nginx 分流、`pm2` 托管 Next、Java 单独进程；健康检查 `GET /api/health`。

**运行时依赖矩阵**：

| 依赖 | 必需性 |
|------|--------|
| MySQL ai_agent | 必需 |
| 用户配置的业务库 | 按功能 |
| Redis 实例 | 缓存可选 |
| Elasticsearch | 正式调用日志/追踪可选 |
| XXL-Job Admin | 定时任务可选 |
| 外部 LLM | NL2DATA / AI Chat / 诊断可选 |

---

## 8. 关键设计权衡、风险点与可改进方向

### 8.1 设计权衡（有意为之）

1. **契约冻结迁移**：Node → Java 保持路径/JSON/Cookie 形状（`docs/api/endpoints.md`），降低前端改动成本，但 Service 层偏「Map 驱动」而非强类型领域模型。  
2. **管理页与运行时同前缀**：`/db-api`、`/api-forward` 体验统一，依赖 Next `beforeFiles` 与「至少一段 path」约定，运维 Nginx 必须同样分流。  
3. **编排双实现**：Java 权威 + TS 镜像，换取画布即时反馈与 golden 测试；代价是双端漂移风险（靠 `MAX_FETCH_NODES` 与 golden 约束缓解）。  
4. **结果缓存绑业务 Redis 实例**：灵活、多租户可指向不同 Redis；平台不再维护单一 Spring Redis，运维心智略分散。  
5. **正式接口快照隔离**：源变更不穿透已上架版本，适合对外稳定契约；编辑体验「改了源但 open 未变」需版本/回滚心智。  
6. **可选 openruntime 拆分**：对外扩缩容与管理面隔离；当前缓存失效模型偏单进程。

### 8.2 风险点（结合源码与近期 CR）

| 风险 | 说明 |
|------|------|
| 只读 SQL 边界 | 关键词黑名单 + JDBC `readOnly` 不足以覆盖所有方言旁路（历史 CR 曾实证 PG `EXPLAIN ANALYZE CREATE`）；应数据库账号最小权限 + 事务只读强制。 |
| NL2DATA 护栏弱于 DB API | `ensureNl2DataGuardrails` 比 `ensureReadonlySql` 更粗，依赖注释禁止与简单关键字。 |
| 跨进程 RouteCache | 管理进程 `evict` 不影响 openruntime 内存列表，下架/改版可能延迟生效直至重启。 |
| 无口令 + 前端对外 | 回环绑定被 Next 代理穿透的风险仍在文档/CR 中强调。 |
| 编排表达式 / fetch | 表达式有白名单；fetch 外呼仍受 SSRF 与超时约束，但 DAG 并行放大下游压力。 |
| 文档漂移 | `docs/overview/technical-guide.md` 仍混有 SQLite、前端 runtime、多智能体 NL2DATA 等旧叙述；以 README + 源码 + `endpoints.md` 为准。 |
| 密钥与 XXL 默认值 | `application.yml` 中 XXL 示例地址/弱口令需生产覆盖；`APP_CRYPTO_KEY` 轮换会使旧密 字段失效。 |
| 单机内存路由 | 全量 `RouteCache` 适合中等规模；接口海量时匹配为线性扫描。 |

### 8.3 可改进方向

1. **安全**：DB/NL2 统一只读事务与语法策略；持续回归路径规范化与 Key 作用域。  
2. **一致性**：openruntime 引入版本号/短 TTL/ pub-sub 失效；或管理写路径写共享缓存。  
3. **类型化 API**：逐步用 DTO 替换大面积 `Map<String,Object>`，降低契约漂移。  
4. **编排**：抽取共享规格（JSON Schema）生成双端，或只保留一端并让前端调用 `orchestrate` 预览。  
5. **可观测性**：ES span 已较完善，可补管理面审计日志与统一 metrics。  
6. **文档**：以本文 + `endpoints.md` 为架构真源，收敛过时 technical-guide 段落。  
7. **部署**：compose 补齐 Redis/ES 可选 profile；明确「平台 Redis 配置」与「实例 Redis」的运维说明。  
8. **规模**：路由匹配索引（按 method 分桶 / trie）；fetch/并行线程池可配置与隔离。

---

## 附录：源码锚点速查

| 主题 | 路径 |
|------|------|
| Next 代理 | `frontend/next.config.ts` |
| 后端入口 | `backend/.../ApiForgeApplication.java` |
| 正式运行时入口 | `backend/.../openruntime/OfficialRuntimeApplication.java` |
| 会话 / Key | `security/SessionFilter.java`、`ApiForgeKeyFilter.java`、`RequestPaths.java` |
| 编排引擎 | `integration/OrchestrationEngine.java`；前端镜像 `frontend/src/lib/orchestration-engine.ts` |
| 转发执行 | `module/forward/ForwardService.java` |
| DB API | `module/dbapi/DbApiService.java` |
| NL2DATA | `module/nl2data/Nl2DataService.java` |
| 外部库 | `integration/ExternalDatabaseClient.java`、`SqlSupport.java` |
| 元数据迁移 | `resources/db/migration/V*.sql` |
| HTTP 契约 | `docs/api/endpoints.md` |

---

*本文为架构分析文档，不替代运维手册与接口契约；实现细节变更时请同步更新本节与 `docs/api/endpoints.md`。*
