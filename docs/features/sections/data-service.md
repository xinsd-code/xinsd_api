# 功能清单 — 模块分节：数据服务（数据库实例 / 查询资产 / 自然语言取数）

## 模块：数据库实例（DBINST）
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-data-service.yaml`（module: dbinst）。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-DBINST-LIST | 数据库实例列表 | 列出当前工作空间的数据库实例 | 待确认（当前无角色区分） | 侧边栏「资源配置 → 数据库实例」；GET /api/database-instances | workspace 过滤（缺省 default-workspace）；summary 不解密凭据；坏密文容错 | 已实现 | backend/.../module/databaseinstance/DatabaseInstanceService.java#list；frontend/src/app/database-instances/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/12-database-instances.png） | 无 | 缺省 workspace 口径 |
| F-DBINST-CREATE | 创建数据库实例 | 新增跨类型数据库连接 | 待确认 | 实例页新建向导；POST /api/database-instances | 类型限 mysql/pgsql/mongo/redis（非法回退 mysql）；URI 前缀与 host/port/database 校验；创建即连接探测，失败 400 且清理连接池；凭据加密落库 | 已实现 | DatabaseInstanceService.java#create/#validate/#sanitize；ExternalDatabaseClient.java#verify | 无 | 无 | 非法类型静默回退是否合意 |
| F-DBINST-GET | 数据库实例详情 | 查看实例配置（凭据掩码） | 待确认 | 实例详情；GET /api/database-instances/{id} | requireAccess（跨 workspace 403 Forbidden）；password/connectionUri 掩码返回 | 已实现 | DatabaseInstanceService.java#get/#requireAccess/#maskSecret | 无 | 无 | — |
| F-DBINST-UPDATE | 更新数据库实例 | 修改连接与配置 | 待确认 | 实例编辑表单；PUT\|PATCH /api/database-instances/{id} | 掩码/空 = 沿用原值（Mongo 脱敏地址同）；重连验证；成功后 evict 连接池 | 已实现 | DatabaseInstanceService.java#update/#keepOriginalConnectionUri | 无 | 无 | — |
| F-DBINST-DELETE | 删除数据库实例 | 删除实例（含引用保护） | 待确认 | 实例列表/详情删除；DELETE /api/database-instances/{id} | 被 DB API/编排/定时任务 sink/正式接口 Redis 缓存引用时拒绝；删除后 evict（shared rule：see DependencyService） | 已实现 | DatabaseInstanceService.java#delete；DependencyService.java#requireInstanceDeletable | 无 | 无 | — |
| F-DBINST-VALIDATE | 连接验证（测试连接） | 保存前探测连通性 | 待确认 | 表单「测试连接」；POST /api/database-instances/validate | 掩码沿用逻辑同 update；返回 {message,signature}（表单固定键序签名供前端比对）；不落库 | 已实现 | DatabaseInstanceService.java#validateEndpoint/#signature；ExternalDatabaseClient.java#verify | 无 | 无 | — |
| F-DBINST-ENABLED-TABLES | 开放表白名单管理 | 收窄 DB API 与 NL2Data 的可访问表范围 | 待确认 | 实例详情开放表编辑器；PUT /api/database-instances/{id}/enabled-tables | 空列表=不限制；只改不触发连接校验、凭据重新加密落库；三处执行漏斗：① query→ensureTablesAllowed ② upsertRelational/RelationalBatch/upsertMongo ③ NL2Data filterSchemaToEnabled；拦截文案「表 X 未在该数据库实例中开放；请在数据库实例的结构浏览中激活后再使用」 | 已实现 | DatabaseInstanceService.java#setEnabledTables/#filterSchemaToEnabled；ExternalDatabaseClient.java#ensureTablesAllowed | 无 | 无 | 白名单是否覆盖结构浏览入口（GAP-10） |
| F-DBINST-SCHEMA | 结构浏览（Schema） | 查看表/列/主键/注释或 Key 结构 | 待确认 | 实例详情 Schema 树；GET /api/database-instances/{id}/schema | 按类型分发（information_schema / pg_catalog / mongo 采样推断 / redis SCAN） | 已实现 | ExternalDatabaseClient.java#schema | 无 | 无 | — |
| F-DBINST-PREVIEW | 表/Key 预览 | 预览表数据或 Key 值 | 待确认 | 结构浏览点击预览；GET\|POST /api/database-instances/{id}/preview | 缺名 400「缺少要预览的表名或 Key 名」；SQL 预览 SELECT * LIMIT 50（表名仅标识符校验）；不过 enabledTables 过滤（GAP-10） | 已实现 | DatabaseInstanceService.java（preview 链路 168-178） | 无 | 无 | preview 是否纳入白名单 |
| F-DBINST-QUERY | 临时 SQL/命令直查（只读） | 结构浏览内直接执行只读查询 | 待确认 | 实例详情 SQL 直查框；POST /api/database-instances/{id}/query | SQL：ensureReadonlySql（单条只读、双注释形态黑名单）+ 白名单；Mongo：5 类危险操作符 + 白名单命令；Redis：25 个只读命令白名单（与背景「26 个」不符）；Redis/Mongo 不受 enabledTables 约束（GAP-10） | 已实现 | ExternalDatabaseClient.java#query/REDIS_READONLY/MONGO_BLOCKED_OPERATORS；SqlSupport.java#ensureReadonlySql | 无 | 无 | Redis 命令数口径（疑点 5） |
| F-DBINST-SEMANTIC-GET | 读语义模型 | 读取显式语义或推导快照 | 待确认 | 语义配置页加载；GET /api/database-instances/{id}/semantic-model | entities 非空返回存储语义，否则由 schema+metricMappings 推导 | 已实现 | DatabaseInstanceService.java#getSemantic | 无 | 无 | — |
| F-DBINST-SEMANTIC-GEN | 生成语义草稿（AI） | 按表生成字段语义草稿 | 待确认 | 语义配置页「刷新语义模型」；POST /api/database-instances/{id}/semantic-model | collection 缺省取第一个 table 类集合、替换同表旧实体；persist=true 落库；无表 400、表不存在 404 | 已实现 | DatabaseInstanceService.java#generateSemantic | 无 | 无 | 模型缺失行为 |
| F-DBINST-SEMANTIC-PUT | 保存语义模型 | 手工保存字段语义 | 待确认 | 语义配置页保存；PUT /api/database-instances/{id}/semantic-model | sanitize 失败 400「语义模型格式不正确。」；source=manual；同步回写 metricMappings | 已实现 | DatabaseInstanceService.java（保存端点）/#mappingsFromSemantic | 无 | 无 | — |
| F-DBINST-MAPPINGS-GET | 指标映射读取 | 读取指标与字段映射 | 待确认 | 实例详情指标映射面板；GET /api/database-instances/{id}/metric-mappings | requireAccess | 已实现 | DatabaseInstanceService.java（GET 端点） | 无 | 无 | — |
| F-DBINST-MAPPINGS-PUT | 指标映射保存 | 保存指标映射并刷新语义快照 | 待确认 | 实例详情指标映射编辑；PUT /api/database-instances/{id}/metric-mappings | Redis 实例 400「Redis 实例不支持指标映射」；保存后按 schema 推导语义快照落库 | 已实现 | DatabaseInstanceService.java（PUT 端点 263-273） | 无 | 无 | — |

## 模块：查询资产（QUERY）
> 事实表 `docs/features/fact-data-service.yaml`（module: query）。执行漏斗与版本口径为跨模块共享规则（shared rule：see F-DBINST-ENABLED-TABLES / F-DBAPI-RUNTIME），本表不展开。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-QUERY-LIST | 查询资产列表 | 列出查询模板/指标服务资产 | 待确认 | 侧边栏「数据服务 → 查询模板与指标」；GET /api/query-library | workspace 隔离（隔离口径与其他模块不一致见 GAP-11）；config 加密存储 | 已实现 | QueryAssetService.java#list；frontend/src/app/query-library/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/06-query-library.png） | 无 | — |
| F-QUERY-CREATE | 创建查询资产（查询模板/指标服务） | 保存只读 SQL 模板与业务口径 | 待确认 | 「新建资产」或 NL2Data「保存为模板」；POST /api/query-library | 名称 1-255；kind 限 query/metric；数据源仅 mysql/pgsql；只读 SQL；参数 ≤100、命名/类型白名单、与 {{变量}} 一一对应；metric 须值列/单位/口径、维度为结果列名；样例 ≤20 且断言校验；整体 ≤200KB | 已实现 | QueryAssetService.java#validate | 无 | 无 | — |
| F-QUERY-GET | 查询资产详情 | 加载资产配置与验证/发布状态 | 待确认 | 列表「打开」；GET /api/query-library/{id} | 按 id+workspace 过滤；返回 config/verified/publishedApiId/verification；404「查询资产不存在」 | 已实现 | QueryAssetService.java#raw/#get | 无 | 无 | — |
| F-QUERY-UPDATE | 更新查询资产（验证态失效） | 修改模板即清除验证状态 | 待确认 | 编辑器保存；PUT /api/query-library/{id} | 更新即清空 verified_config/verification/verified_at；未发布修改不影响已发布 DB API | 已实现 | QueryAssetService.java#update | 无 | 无 | — |
| F-QUERY-DELETE | 删除查询资产 | 删除模板（保留已发布接口） | 待确认 | 列表删除；DELETE /api/query-library/{id} | 直接删行；不清理 published_api_id（GAP-12：DB API 保留但关联丢失，重复发布产生新副本） | 已实现 | QueryAssetService.java#delete | 无 | 无 | 删除是否需提示/阻止 |
| F-QUERY-VERIFY | 验证样例执行 | 全部样例实际执行并断言 | 待确认 | 「保存并验证」；POST /api/query-library/{id}/verify | 至少 1 个样例；逐样例走只读+白名单漏斗（shared rule：see F-DBINST-ENABLED-TABLES）；metric 值列/维度须在结果列；并发保护 UPDATE AND config=?，0 行改 409「验证期间模板已修改，请重新验证」；全部通过才存 verified_config | 已实现 | QueryAssetService.java#verify | 无 | 无 | — |
| F-QUERY-EXECUTE | 查询资产参数试运行 | 临时参数执行模板 | 待确认 | 编辑器「试运行」；POST /api/query-library/{id}/execute | requireAccess（资产+数据源）；同一 executeConfig 漏斗 | 已实现 | QueryAssetService.java#execute | 无 | 无 | — |
| F-QUERY-PUBLISH | 发布为 DB API | 把已验证资产发布/更新为 DB API 并出版本 | 待确认 | 发布对话框；POST /api/query-library/{id}/publish | 硬闸：已验证且 config==verified_config，否则 409「模板尚未验证，或修改后需要重新验证」；事务 + FOR UPDATE 行锁；path 以 / 开头；newCopy/首次创建、否则更新已发布 API；内容有变才 publishVersion；运行时复用 DB API 既有能力（shared rule：see F-DBAPI-RUNTIME） | 已实现 | QueryAssetService.java#publish | 无 | 无 | path 唯一性行为；重复发布不增版本是否符合预期 |

## 模块：自然语言取数（NL2D）
> 事实表 `docs/features/fact-data-service.yaml`（module: nl2data）。开放表漏斗③（schema 先过 filterSchemaToEnabled）为跨模块共享规则（shared rule：see F-DBINST-ENABLED-TABLES）。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-NL2D-CHAT | 自然语言取数（两阶段 NER→SQL） | 自然语言提问生成并执行只读 SQL | 待确认 | 侧边栏「数据服务 → 自然语言取数」；POST /api/nl2data | 模型/数据源未选 400；类型限 mysql/pgsql/mongo；schema 先过 filterSchemaToEnabled 再喂 AI（漏斗③）；NER 候选来自 enableForNer 字段、按相关度排序、≤24；SQL 提示词 Schema 截断 8000 字符；SQL 空 400；mysql/pgsql 过 Guardrail（禁注释 --、/*；禁 insert/update/delete/drop/alter/truncate/create/grant/revoke）；执行走只读+白名单漏斗（previewLimit=200）；不自动写历史 | 已实现 | Nl2DataService.java#chat/#nerCandidates；SqlSupport.java#ensureNl2DataGuardrails | RUN-WALK-01 页面走查通过（shots-20261107/05-nl2data.png；仅页面浏览，取数未执行） | 无 | 错误是否回灌自纠（疑点 8）；NER 候选 24 与历史文档 16 口径差 |
| F-NL2D-EXECUTE | NL2Data 手动执行 SQL | 修改 AI 生成 SQL 后手动重跑 | 待确认 | SQL 编辑区「重新执行」；POST /api/nl2data/execute | 空参 400「请先选择数据源。」/「请输入要执行的 SQL。」；同类型限制 + 同一 Guardrail + 同一漏斗 | 已实现 | Nl2DataService.java#execute | 无 | 无 | — |
| F-NL2D-HISTORY | 会话历史列表 | 查看最近会话快照 | 待确认 | 右侧历史面板；GET /api/nl2data/history | 固定最近 24 条；无 workspace/user 隔离（GAP-11） | 已实现 | Nl2DataService.java#history（findRecent(24)） | 无 | 无 | 隔离口径；历史文档「SQLite」口径过期 |
| F-NL2D-HISTORY-CREATE | 会话历史保存（快照落库） | 保存问句/SQL/结果快照 | 待确认 | 取数后自动/手动保存；POST /api/nl2data/history | id/timestamp/sql 缺一 400「历史记录参数不完整。」；engine 非白名单回退 mysql；trigger 限 manual\|ai；columns/rows 全量落库无上限（疑点 4）；去重在前端 | 已实现 | Nl2DataService.java#createHistory | 无 | 无 | 快照体积上限与保留策略 |
| F-NL2D-HISTORY-DEL | 会话历史删除 | 删除单条历史 | 待确认 | 历史面板删除；DELETE /api/nl2data/history/{id} | 0 行删除 404「会话历史不存在。」；无隔离（GAP-11） | 已实现 | Nl2DataService.java#deleteHistory | 无 | 无 | — |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- 本分节（DBINST/QUERY/NL2D 三模块共 28 个功能）全部有管理 UI 入口，未发现纯后端无 UI 能力。运行时数据面能力（DB API `/db-api/**`）归属 DB API 模块，见 `docs/features/fact-dbapi.yaml` F-DBAPI-RUNTIME。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端全量盘点无 TODO/FIXME/stub 标记；后端三控制器端点均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **GAP-10**：结构浏览 preview/query 对 Redis/Mongo 不受 enabledTables 白名单约束（preview 表名仅标识符校验，可预览白名单外表）——与 UI「仅允许 DB API 与 NL2DATA 访问所选表」提示存在口径差，边界待业务确认。
  2. **GAP-11**（cross-ref）：workspace 隔离口径不一致——database_instances/query_assets 有隔离，db_apis、nl2data_history 等无隔离；详见各模块事实表与 `docs/evidence/backend-findings-B.md` 疑点 1/7。
  3. **GAP-12**：查询资产删除不清理 published_api_id——已发布 DB API 保留但关联丢失，重复发布会产生新副本（`docs/modules/数据同步与查询服务.md`「删除模板保留已发布接口」口径一致，重复发布语义待确认）。
  4. **NL2Data 历史快照无上限**：columns/rows 全量落库（对比 query_assets 200KB 限制），无清理任务（后端探索疑点 4）。
  5. **口径差**：Redis 只读命令实际 25 个 vs 背景「26 个」（疑点 5）；NL2Data NER 候选 ≤24 vs feature-guide §5「16 条」；feature-guide「历史持久化到 SQLite」与现 Java 后端 nl2data_history 表不符。

## 覆盖矩阵与缺口索引

- 分母：本分节事实表条目数 **28**（DBINST 15：LIST/CREATE/GET/UPDATE/DELETE/VALIDATE/ENABLED-TABLES/SCHEMA/PREVIEW/QUERY/SEMANTIC-GET/SEMANTIC-GEN/SEMANTIC-PUT/MAPPINGS-GET/MAPPINGS-PUT；QUERY 8：LIST/CREATE/GET/UPDATE/DELETE/VERIFY/EXECUTE/PUBLISH；NL2D 5：CHAT/EXECUTE/HISTORY/HISTORY-CREATE/HISTORY-DEL）。
- 有源码证据：28/28。
- 运行验证：3/28（仅浏览类：F-DBINST-LIST、F-QUERY-LIST、F-NL2D-CHAT 经 RUN-WALK-01 页面走查通过；其中 F-NL2D-CHAT 仅页面浏览、取数链路未执行；其余端点未运行验证）。
- 业务确认：0/28（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」5 条 + 事实表各条 open_questions。
