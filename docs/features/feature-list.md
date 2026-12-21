# 功能清单（docs/features/feature-list.md）

- 基线：2026-11-07（无 git/SVN，证据以「文件路径 + symbol」定位，见 docs/evidence/baseline.md）
- 扫描范围：backend/src/main/java 全部 22 个控制器 + frontend/src 全部 15 个路由页面；排除：frontend/.backup/、node_modules/、backend/target/
- 证据口径：源码证据（文件+symbol）/ 运行观察（docs/evidence/runtime-observations.md）/ 业务确认 —— 三栏独立，不互充
- 汇总统计与分母声明见 `coverage-matrix.md`；疑点与待确认见 `docs/gaps.md`（49 条）
- 预期依据说明：仓库无需求文档，全部业务预期为「当前行为观察」口径

---

# 功能清单 — 模块分节：DB API

## 模块：DB API
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-dbapi.yaml`。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-DBAPI-LIST | DB API 列表查询 | 列出全部 DB API 供管理页/编辑器消费 | 待确认（当前无角色区分） | 侧边栏「接口开发 → DB API」；GET /api/db-apis | RouteCache 全量缓存，增删改后 evict；无 workspace 隔离 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#list；frontend/src/app/db-api/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/03-db-api.png） | 无 | 列表是否按工作空间隔离 |
| F-DBAPI-CREATE | 创建 DB API | 把只读 SQL/命令封装为 HTTP 接口 | 待确认（当前无角色区分） | /db-api 新建表单；POST /api/db-apis | method 仅 GET/POST；数据源限 mysql/pgsql/redis 且须 requireAccess；路径全局唯一（剥 /db-api、/db 前缀比较）；唯一索引兜底 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#validateOrThrow/#ensurePathAvailable/#pathConflict；frontend/src/app/db-api/page.tsx | 无 | 无 | customParams/paramBindings 字段级业务语义 |
| F-DBAPI-GET | DB API 详情查询 | 编辑器加载单条配置 | 待确认（当前无角色区分） | /db-api?edit=<id>、/db-api-editor/[id]；GET /api/db-apis/{id} | 无 workspace 隔离；404「DB API 不存在」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#require | 无 | 无 | 同列表隔离问题 |
| F-DBAPI-UPDATE | 更新 DB API | 修改接口配置 | 待确认（当前无角色区分） | /db-api 编辑视图、/db-api-editor/[id] 保存；PUT\|PATCH /api/db-apis/{id} | 合并旧值后同一校验/路径唯一检查；更新后 evict | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#update | 无 | 无 | — |
| F-DBAPI-DELETE | 删除 DB API | 删除接口及全部版本快照 | 待确认（当前无角色区分） | /db-api 列表删除；DELETE /api/db-apis/{id} | 被编排（目标+fetch 节点）/定时任务/正式接口引用时拒绝；连带删 db_api_versions | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#delete；backend/src/main/java/com/xinsd/apiforge/module/dependency/DependencyService.java#requireApiDeletable | 无 | 无 | — |
| F-DBAPI-VERSIONS | DB API 版本列表 | 查看版本快照与最新标记 | 待确认（当前无角色区分） | /db-api 版本 tab；GET /api/db-apis/{id}/versions | latestVersion 标记最新 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#versions | 无 | 无 | — |
| F-DBAPI-PUBLISH | 手动发布版本 | 把已保存配置快照为新版本 | 待确认（当前无角色区分） | /db-api 发布对话框；POST /api/db-apis/{id}/versions | 与最新版本配置 JSON 全同则 400 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#publishVersion | 无 | 无 | comment 长度上限等约束 |
| F-DBAPI-VERSION-GET | 版本详情查询 | 查看某版本 config 快照 | 待确认（当前无角色区分） | /db-api 版本面板；GET /api/db-apis/{id}/versions/{versionId} | 返回含 config 快照；404「版本不存在」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#version | 无 | 无 | — |
| F-DBAPI-RESTORE | 恢复版本 | 历史快照写回主表进入编辑区 | 待确认（当前无角色区分） | /db-api 版本面板恢复；POST /api/db-apis/{id}/versions/{versionId}/restore | 复用 update 校验与路径唯一检查；不自动发布 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#restoreVersion | 无 | 无 | 恢复后是否自动发布新版本 |
| F-DBAPI-VERSION-DEL | 删除版本 | 删除单个版本快照 | 待确认（当前无角色区分） | /db-api 版本面板删除；DELETE /api/db-apis/{id}/versions/{versionId} | 固定引用（编排目标/fetch 节点/定时任务）拒绝；删最新版本后运行时按 findLatest 回退次新（注释声明，未运行验证） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java 176-185；backend/src/main/java/com/xinsd/apiforge/module/dependency/DependencyService.java#requireVersionDeletable | 无 | 无 | — |
| F-DBAPI-EXECUTE | 编辑器调试执行 | 保存前试跑 SQL/命令，无需先保存 | 待确认（当前无角色区分） | /db-api 运行调试、/db-api-editor/[id] 运行预览；POST /api/db-apis/execute | 先 requireAccess；数据源限 mysql/pgsql/redis；SQL 过 ensureReadonlySql + 开放表白名单；返回 columns/rows/summary/_meta(debug) | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#execute/#executeConfig；backend/src/main/java/com/xinsd/apiforge/integration/SqlSupport.java#ensureReadonlySql | 无 | 无 | 只读/白名单拦截的具体错误文案 |
| F-DBAPI-AICHAT | AI 生成 SQL（DB API AI 助手） | AI 对话生成 SQL，返回 sql/variables/prompt | 待确认（当前无角色区分） | /db-api-editor/[id] AI Chat 面板；POST /api/db-apis/ai-chat（SSE） | 默认 prompt 模板 resources/prompts/db-api-ai-chat.md；只生成不执行，生成阶段不做只读/白名单校验 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#aiChat；frontend/src/app/db-api-editor/[id]/page.tsx | 无 | 无 | 生成侧是否需增加安全校验 |
| F-DBAPI-RUNTIME | DB API 运行时（/db-api/** 对外数据面） | 持密钥调用已封装 SQL 接口 | 待确认（调用方=项目/内部服务） | 无管理 UI；ANY /db-api/**（12h api-forge-key 或内部令牌） | 入参优先级 path<query<body，body 嵌套键展平点路径（a.b 与 $.a.b 双键）；执行最新已发布版本（无版本回退实时配置，resolveConfig 统一规则：指定版本→快照/null→最新已发布/从未发布→实时配置）；未匹配 404；错误统一脱敏「请求无法完成」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#runtime/#resolveConfig/#find；backend/src/main/java/com/xinsd/apiforge/security/ApiForgeKeyFilter.java#doFilterInternal | 无（仅 /open 前缀密钥错误文案在 RUN-GATE-01 观察，/db-api 未单独观察） | 无 | method="\*" 通配通道是否需封堵；运行时审计/限流策略 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-DBAPI-RUNTIME（DB API 运行时数据面）**：无管理 UI。调用方持 `api-forge-key`（12h 临时密钥，前端「复制 cURL」签发）或 `X-Internal-Call` 内部令牌访问 `/db-api/<path>`；响应头 `X-DB-API-ID`/`X-DB-API-Name`，响应体 `{data,columns,summary}`。运行时错误统一脱敏为「请求无法完成」。证据：`backend/src/main/java/com/xinsd/apiforge/module/dbapi/DbApiService.java#runtime`、`backend/src/main/java/com/xinsd/apiforge/security/ApiForgeKeyFilter.java#doFilterInternal`。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端全量盘点无 TODO/FIXME/stub 标记；后端 F-DBAPI 端点均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **文案过期**：db-api 页面文案含「Redis 缓存配置」但页面与编辑页均无 redisConfig 表单；V18 迁移已删除 `db_apis.redis_config`（Redis 缓存迁正式接口）。DB API 当前无 Redis 缓存能力，文案待更新。
  2. **隔离缺口**：DB API 全部管理端点无 workspace/owner 校验（对比 database-instances 的 requireAccess），任意会话可读改删全量。
  3. **通配通道**：运行时 `find()` 放行 method="*" 记录（保存口径仅 GET/POST，"*" 只可能来自历史/手工数据），与「GET/POST 双拦截」表述存在第二通道，实际风险低，备查。

## 覆盖矩阵与缺口索引

- 分母：本模块事实表条目数 **13**（F-DBAPI-LIST/CREATE/GET/UPDATE/DELETE/VERSIONS/PUBLISH/VERSION-GET/RESTORE/VERSION-DEL/EXECUTE/AICHAT/RUNTIME）。
- 有源码证据：13/13。
- 运行验证：1/13（仅 F-DBAPI-LIST 经 RUN-WALK-01 页面走查通过；其余端点未运行验证）。
- 业务确认：0/13（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」3 条 + 事实表各条 open_questions。


---

# 功能清单 — 模块分节：Mock 接口 / API 分组 / 依赖关系

## 模块：Mock 接口
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-mock.yaml`（复合事实表，module 字段区分 mock/group/dependency）。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-MOCK-LIST | Mock 列表查询 | 列出全部 Mock 供工作台消费 | 待确认（当前无角色区分） | 侧边栏「接口开发 → Mock 接口」（首页）；GET /api/mocks | RouteCache 全量缓存转 Summary（含 isStream/responseDelay/apiGroup），增删改后 evict；apiGroup null 归一「未分组」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#listSummary；frontend/src/app/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/01-home-mock-workbench.png） | 无 | 管理端点是否按工作空间隔离 |
| F-MOCK-CREATE | 创建 Mock 接口 | 定义可模拟的 HTTP 接口（含匹配条件与响应） | 待确认（当前无角色区分） | 首页「新建」；POST /api/mocks | name/path/method 必填（缺则 400「name, path, and method are required」）；path 强制 / 开头、method 转大写、不限制 method 枚举；path 全局唯一（400「接口地址 … 已存在（…），请修改后重试」）；默认值兜底 enabled=1/responseStatus=200/isStream=0/streamConfig={chunkDelay:100,chunks:[]}/apiGroup=未分组；保存后 evict | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#create/#fromBody/#ensurePathAvailable；frontend/src/components/MockEditor.tsx#validate | 无 | 无 | 匹配条件/流式配置字段级业务约束 |
| F-MOCK-GET | Mock 详情查询 | 编辑器加载单条配置 | 待确认（当前无角色区分） | /?edit=<id>；GET /api/mocks/{id} | 404「Mock not found」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#get | RUN-WALK-01 点击条目进入编辑视图（shots-20261107/14-mock-editor-view.png，走查级） | 无 | — |
| F-MOCK-UPDATE | 更新 Mock 接口 | 修改接口配置 | 待确认（当前无角色区分） | 编辑视图保存；PUT\|PATCH /api/mocks/{id} | 部分更新（字段缺省=保留旧值）；path 唯一查重（排除自身）；更新后 evict | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#update | 无 | 无 | — |
| F-MOCK-TOGGLE | Mock 启停（唯一后端开关入口） | 单条启用/停用 | 待确认（当前无角色区分） | 列表条目启用开关；POST /api/mocks body {action:'toggle', id}（返回 200 非 201） | enabled 1↔0；停用后 /mock 运行时不再匹配（只匹配 enabled=1）；后端唯一 toggle 入口 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#toggle/#listEnabled；frontend/src/app/page.tsx#handleToggle | 无 | 无 | — |
| F-MOCK-DELETE | 删除 Mock 接口 | 删除单条 Mock | 待确认（当前无角色区分） | 列表条目删除；DELETE /api/mocks/{id} | shared rule：删除保护 see F-DEP-REPORT（被编排/定时任务/正式接口引用即 400 拒绝，本条引用不展开）；删除 0 行 404「Mock not found」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockService.java#delete | 无 | 无 | — |
| F-MOCK-RUNTIME | Mock 运行时（/mock/** 对外数据面） | 持密钥调用 Mock 拿到模拟响应 | 待确认（调用方=外部/联调） | 无管理 UI；ANY /mock/**（12h api-forge-key kind=mock 或内部令牌） | 只匹配 enabled=1；匹配链 method（支持 `*`）→路径参数→请求头（键小写归一）→query/body 参数→JSON body 结构匹配；body 对象/数组序列化参与匹配与 {{field}}；渲染=分组变量（读当前分组实时值）+路径参数替换→延迟上限 10s→流式（isStream=1 且 chunks 非空）text/event-stream 分块输出+data: [DONE]（chunkDelay 同钳制 ≤10s）→非流式按用户 Content-Type 优先；错误统一脱敏「请求无法完成」/500「Internal Server Error」；无存储（不写日志/缓存） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/mock/MockRuntime.java#find/#respond/#stream；backend/src/main/java/com/xinsd/apiforge/module/mock/MockController.java#runtime；backend/src/main/java/com/xinsd/apiforge/common/GlobalExceptionHandler.java#runtime | 无（数据面未运行观察） | 无 | /mock 前缀鉴权与脱敏回包未运行观察；分组变量实时读取 vs 正式接口快照的口径差异是否为有意设计 |

## 模块：API 分组
> 分组是 Mock 接口的轻量组织维度（apiGroup 字段）+ 组级共享变量；后端无分组级启停端点。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-GROUP-VARS-GET | 分组变量读取 | 读取组内共享变量（如 baseUrl、Token） | 待确认（当前无角色区分） | Mock 页组头「分组设置」→GroupVarsModal；GET /api/groups/{name}/variables | name 经 URLDecoder 解码；分组不存在返回空数组（非 404） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/group/GroupService.java#getVariables | 无 | 无 | — |
| F-GROUP-VARS-PUT | 分组变量保存 | 保存组内共享变量 | 待确认（当前无角色区分） | GroupVarsModal 保存；PUT /api/groups/{name}/variables | body 必须数组（否则 400「Invalid format: expected array」）；每项 {key,value}；upsert groups；Mock 运行时读当前值实时生效；已上架正式接口用上架时快照（groupVarsSnapshot），改这里不影响已上架快照（跨模块引用 F-OFFICIAL-*） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/group/GroupService.java#saveVariables | 无 | 无 | 变量 key 冲突/条数上限等约束 |
| F-GROUP-TOGGLE | 分组启停（前端组合行为，无后端端点） | 分组级批量启停组内 Mock | 待确认（当前无角色区分） | 组头区域（无后端端点） | 后端无分组级 toggle 端点（GroupController 仅变量读写）；唯一 toggle 入口为 POST /api/mocks {action:'toggle'}；已知背景「组头开关批量 toggle 三态」在当前前端未检索到对应实现——组头仅有展开/收拢与「分组设置」按钮 | 待核对 | backend/src/main/java/com/xinsd/apiforge/module/group/GroupController.java；frontend/src/app/page.tsx（toggleGroup=expandedGroups） | 无 | 无（业务确认项：分组级批量启停是否存在） | 三态语义与批量启停是否规划/被移除 |

## 模块：依赖关系与删除保护
> 引用关系查询 + 删除保护规则的落点；Mock/编排/DB API 等模块的删除端点调用同一保护入口（shared rule）。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-DEP-REPORT | 引用关系报告（shared rule：删除保护） | 查看接口被谁引用/引用了谁；删除保护的规则源 | 待确认（当前无角色区分） | Mock 页「依赖关系」tab；GET /api/dependency/{type}/{id} | type ∈ {mock, api-client, db-api, forward}（否则 400「不支持的接口类型」）、id 空 400「缺少接口 ID」；referencedBy=编排（目标/fetch 节点含固定版本）/定时任务/正式接口；referencesOf=db-api→数据库实例、forward→目标+fetch+Redis 实例（mock/api-client 为空）；删除保护入口 requireApiDeletable/requireVersionDeletable/requireInstanceDeletable，被引用即 400「该资源正在被使用，无法删除。引用方：…（最多列 5 处）。请先在对应功能中解除引用后再删除。」；引用方标签映射：API 编排/定时任务/正式接口/DB API/Redis 实例使用方/数据库使用方 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/dependency/DependencyService.java#report/#referencedBy/#referencesOf/#requireApiDeletable/#deleteBlockedMessage | 无 | 无 | 是否需覆盖更深层引用链路（如正式接口与分组变量快照关系） |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-MOCK-RUNTIME（Mock 运行时数据面）**：无管理 UI。调用方持 `api-forge-key`（12h 临时密钥，kind=mock，method+path 需匹配签发记录）或内部令牌 `X-Api-Forge-Internal` 访问 `/mock/<path>`；平台内调试经 `POST /api/proxy` 间接调用（MockRunPanel），「复制 cURL」签发临时密钥（均属跨模块 F-PROXY-TRIAL / F-RKEY-ISSUE，本表不展开）。运行时错误统一脱敏：`UpstreamException`/`IllegalArgumentException` →「请求无法完成」，其余 500「Internal Server Error」；/mock 不写调用日志/缓存。证据：`backend/src/main/java/com/xinsd/apiforge/module/mock/MockController.java#runtime`、`backend/src/main/java/com/xinsd/apiforge/common/GlobalExceptionHandler.java#runtime`。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端全量盘点无 TODO/FIXME/stub 标记；F-MOCK/F-GROUP/F-DEP 端点均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **分组启停「三态」无实据**：后端无分组级 toggle 端点；当前前端组头仅有展开/收拢与「分组设置」按钮，未检索到组头批量启停开关（F-GROUP-TOGGLE 实现状态=待核对）。
  2. **运行时数据面未验证**：/mock 匹配链、延迟硬顶、流式输出、错误脱敏均为源码推断，无运行观察；/mock 前缀的密钥错误文案未单独观察（仅 /open 在 RUN-GATE-01 观察）。
  3. **管理端点无 workspace 隔离**：Mock/分组/依赖端点均无 workspace/owner 校验，任意有效会话可读写全量。

## 覆盖矩阵与缺口索引

- 分母：本文件条目数 **11**（F-MOCK-LIST/CREATE/GET/UPDATE/TOGGLE/DELETE/RUNTIME + F-GROUP-VARS-GET/VARS-PUT/TOGGLE + F-DEP-REPORT）。
- 有源码证据：11/11。
- 运行验证：2/11（仅 F-MOCK-LIST 列表渲染与 F-MOCK-GET 编辑视图加载经 RUN-WALK-01 页面走查通过，均为浏览类；交互/数据面行为未运行验证）。
- 业务确认：0/11（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」3 条 + 事实表各条 open_questions。


---

# 功能清单 — 模块分节：正式接口

## 模块：正式接口（/open 对外服务）
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-official.yaml`。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。
> 双进程：管理面 OfficialApiController（8080，随管理进程）；对外运行时 OfficialRuntimeController（OfficialRuntimeApplication，profile=runtime，8081，独立进程，部署/启动方式待核对 R-2）。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-OFFICIAL-LIST | 正式接口列表 | 列出已上架接口与版本/新版本提醒 | 待确认（当前无角色区分） | 侧边栏「发布管理 → 正式接口」；GET /api/official-apis | RouteCache 缓存；sourceVersion 按快照反查、sourceLatestVersion 提醒 | 已实现 | backend/.../module/official/OfficialApiService.java#list/#toSummary；frontend/src/app/official-api/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/07-official-api.png） | 无 | — |
| F-OFFICIAL-PUBLISH | 上架/上架新版本（版本快照冻结） | 从 Mock/DB API/API 转发/API 接入上架，冻结快照对外服务 | 待确认 | /official-api 上架对话框 PublishDialog / RepublishDialog；POST /api/official-apis | 版本化来源须已发布版本否则 400；快照冻结配置+分组变量；首次上架定路径，冲突 400；内容相同静默不生成新版本（GAP-06）；流式 Mock 目标禁上架；生效对齐最新 | 已实现 | backend/.../module/official/OfficialApiService.java#publish/#loadSnapshot/#saveVersion/#ensurePathAvailable | 无 | 无 | comment 长度上限等约束 |
| F-OFFICIAL-GET | 详情（概要） | 各操作前置加载单条 | 待确认 | 列表行操作；GET /api/official-apis/{id} | 404「正式接口不存在」 | 已实现 | backend/.../module/official/OfficialApiService.java#require | 无 | 无 | — |
| F-OFFICIAL-DETAIL | 详情页数据（概要+生效快照+缓存配置） | 详情页四 tab 渲染数据 | 待确认 | 列表行「查看详情」；GET /api/official-apis/{id}/detail | 返回 sourceConfig 生效快照 + redisConfig | 已实现 | backend/.../module/official/OfficialApiService.java#detail；frontend/src/app/official-api/[id]/page.tsx | RUN-WALK-01 详情页走查通过（shots-20261107/15-official-detail.png） | 无 | — |
| F-OFFICIAL-DELETE | 下架并删除 | 删接口+全部版本+项目绑定 | 待确认 | 列表行删除；DELETE /api/official-apis/{id} | 三表删除+清缓存；确认文案含「对外调用立即 404」；404「正式接口不存在」 | 已实现 | backend/.../module/official/OfficialApiService.java#delete | 无 | 无 | — |
| F-OFFICIAL-TOGGLE | 启停开关 | 开放中/已下架切换 | 待确认 | 列表行内开关；POST /api/official-apis/{id}/toggle | 停用后 /open 404「正式接口已下架」 | 已实现 | backend/.../module/official/OfficialApiService.java#toggle | 无 | 无 | — |
| F-OFFICIAL-CACHE-CONFIG | 自持 Redis 结果缓存配置 | 全来源可用的结果缓存 | 待确认 | 详情页缓存配置卡；PUT /api/official-apis/{id}/cache-config | null/空=关闭；实例须 redis 数据源；流式跳过缓存；换实例/换 Key 先清旧缓存 | 已实现 | backend/.../module/official/OfficialApiService.java#updateCacheConfig | 无 | 无 | TTL/Key 规则业务默认值 |
| F-OFFICIAL-VERSIONS | 版本历史 | 查看版本快照与生效标记 | 待确认 | 详情页历史版本 tab；GET /api/official-apis/{id}/versions | 每条含 active 标记 | 已实现 | backend/.../module/official/OfficialApiService.java#versions | 无 | 无 | — |
| F-OFFICIAL-VERSION-GET | 版本详情 | 查看某版本 config 快照 | 待确认 | 详情页版本 diff/预览；GET /api/official-apis/{id}/versions/{versionId} | 404「版本不存在」 | 已实现 | backend/.../module/official/OfficialApiService.java（版本详情端点） | 无 | 无 | — |
| F-OFFICIAL-RESTORE-SOURCE | 用快照还原来源接口 | 把历史快照写回来源接口 | 待确认 | 详情页历史版本 tab；POST .../versions/{vid}/restore-source | 剥冻结键后覆盖源配置；对外行为不变 | 已实现 | backend/.../module/official/OfficialApiService.java#restoreSourceFromVersion | 无 | 无 | — |
| F-OFFICIAL-CLONE-SOURCE | 用快照新建来源备份 | 克隆快照为新来源记录 | 待确认 | 详情页历史版本 tab；POST .../versions/{vid}/clone-source | 名称「（vN 备份）」、路径 -v{N}bak 后缀；不覆盖原接口 | 已实现 | backend/.../module/official/OfficialApiService.java#cloneSourceFromVersion | 无 | 无 | — |
| F-OFFICIAL-VERSION-DELETE | 删除历史版本 | 删除非生效历史版本 | 待确认 | 无管理 UI；DELETE /api/official-apis/{id}/versions/{versionId} | 生效版本不可删 400；无前端调用方（GAP-03） | 已实现 | backend/.../module/official/OfficialApiService.java#deleteVersion | 无 | 无 | 是否补前端入口 |
| F-OFFICIAL-ROLLBACK | 回退生效版本 | 切换生效指针 | 待确认 | 详情页历史版本 tab；POST .../versions/{vid}/rollback | 只切指针；已是生效版本 400「该版本已是生效版本」；method 变化重查冲突；清新旧缓存 | 已实现 | backend/.../module/official/OfficialApiService.java#rollback | 无 | 无 | — |
| F-OFFICIAL-CALL-LOGS | 调用记录查询（ES） | 调用明细检索 | 待确认 | /official-trace 调用明细、列表行调用记录弹层；GET /api/official-call-logs | status/from/to/page/size；ES disabled 停采停查；404「项目应用不存在」 | 已实现 | backend/.../module/official/OfficialApiService.java（调用记录端点） | 无 | 无 | — |
| F-OFFICIAL-CALL-LOGS-STATUS | ES 采集状态 | 健康徽标数据源 | 待确认 | 列表页/追踪页徽标；GET /api/official-call-logs/status | 只读 | 已实现 | backend/.../module/official/OfficialApiController.java（status 端点） | 无 | 无 | — |
| F-OFFICIAL-CALL-LOGS-STATS | 调用统计 | 总量/失败率/分位/Top 错误/慢调用 | 待确认 | /official-trace 汇总视图；GET /api/official-call-logs/stats | projectAppId 校验同调用记录 | 已实现 | backend/.../module/official/OfficialApiService.java（stats 端点） | 无 | 无 | — |
| F-OFFICIAL-CALL-LOGS-STATS-BY-API | 按接口分组统计 | 单次 ES 聚合批量渲染卡片 | 待确认 | 无 UI（GAP-03）；GET /api/official-call-logs/stats/by-api | 前端/后端两路探索对调用方结论相反，待核对 | 已实现 | backend/.../module/official/OfficialApiService.java（stats/by-api 端点） | 无 | 无 | /official-trace「按接口」实际调用端点 |
| F-OFFICIAL-CALL-LOGS-COUNTS | 六窗滚动调用量 | 滚动窗口调用量 | 待确认 | 无 UI（GAP-03）；GET /api/official-call-logs/counts | 页面疑似经 live-counts 覆盖 | 已实现 | backend/.../module/official/OfficialApiService.java（counts 端点） | 无 | 无 | — |
| F-OFFICIAL-CALL-LOGS-QPS-SERIES | QPS 时间序列 | QPS 序列查询 | 待确认 | 无 UI（GAP-03）；GET /api/official-call-logs/qps-series | from 必填 | 已实现 | backend/.../module/official/OfficialApiService.java（qps-series 端点） | 无 | 无 | — |
| F-OFFICIAL-LIVE-COUNTS | 实时窗口统计 | 调用量+峰值 QPS 双源统计 | 待确认 | 列表页/追踪页窗口统计；GET /api/official-call-logs/live-counts | 分钟/小时窗优先进程内计数器，本地 0 保留 ES 值；响应带 sources（live/es） | 已实现 | backend/.../module/official/OfficialApiController.java#paintLive/#overlayLive | 无 | 无 | — |
| F-OFFICIAL-PROJECT-WINDOWS | 项目维度窗口统计 | 项目合计+每接口窗口 | 待确认 | /official-trace StatsPanel；GET /api/official-call-logs/project-windows | projectAppId 必填；已删除接口显示「已删除的接口」 | 已实现 | backend/.../module/official/OfficialApiService.java（project-windows 端点） | 无 | 无 | — |
| F-OFFICIAL-QPS-PEAK-TREND | 峰值 QPS 趋势折线 | 详情/追踪页图表 | 待确认 | 详情页 QPS 峰值图；GET /api/official-call-logs/qps-peak-trend | granularity/timeZone 必填 | 已实现 | backend/.../module/official/OfficialApiService.java（qps-peak-trend 端点） | 无 | 无 | — |
| F-OFFICIAL-QPS-PEAKS | 五窗滚动峰值 QPS | 峰值 QPS 查询 | 待确认 | 无 UI（GAP-03）；GET /api/official-call-logs/qps-peaks | — | 已实现 | backend/.../module/official/OfficialApiService.java（qps-peaks 端点） | 无 | 无 | — |
| F-OFFICIAL-TREND | 调用量趋势 | day/month/year 趋势图 | 待确认 | 详情页调用趋势图；GET /api/official-call-logs/trend | granularity/timeZone 必填 | 已实现 | backend/.../module/official/OfficialApiService.java（trend 端点） | 无 | 无 | — |
| F-OFFICIAL-AI-DIAGNOSE | AI 调用诊断 | 单条/聚合诊断与脱敏 | 待确认 | /official-trace AI 诊断弹层；POST /api/official-call-logs/ai-diagnose | AI 限流 30/min；windowMinutes 钳制 [5,10080]；送 LLM 前脱敏截断 1024 | 已实现 | backend/.../module/official/OfficialApiService.java#diagnose | 无 | 无 | — |
| F-OFFICIAL-OPEN-RUNTIME | /open/** 对外调用入口（管理进程数据面） | 持密钥按生效快照对外服务 | 待确认（调用方=项目应用/临时密钥） | 无管理 UI；ANY /open/**（项目永久密钥或 12h 临时密钥） | 快照 dispatch 四来源；仅缓存 2xx；未匹配/下架/无生效版本 404；配额 shared rule see F-PROJAPP | 已实现 | backend/.../module/official/OfficialApiService.java#runtime/#dispatch/#cachedDispatch | RUN-GATE-01 鉴权观察通过（无 key 401/伪造 key 拦截/鉴权先于路由） | 无 | 生产密钥分发与轮换流程 |
| F-OFFICIAL-DEBUG-RUN | 平台内试运行（debug-run） | 详情页免密钥按线上口径试跑 | 待确认 | 详情页运行调试 tab；GET /api/official-apis/{id}/debug-run | 无需 api-forge-key；执行口径与 /open 一致（含缓存/日志/trace） | 已实现 | backend/.../module/official/OfficialApiController.java#debugRun | 无 | 无 | — |
| F-OFFICIAL-HEALTH | 运行时进程健康检查（/health） | 8081 进程存活探测 | 待确认 | 无管理 UI；GET /health（8081） | {status:"ok",service:"apiforge-runtime"}；仅运行时进程存在；启动方式待核对（R-2） | 已实现 | backend/.../openruntime/OfficialRuntimeController.java（/health） | 无 | 无 | 运行时进程部署/启动方式 |
| F-OFFICIAL-OPEN-RUNTIME-RT | /open/** 对外入口（独立运行时进程 8081） | 独立进程承载对外流量 | 待确认（调用方=外部系统） | 无管理 UI；ANY /open/**（8081） | 与管理进程同一 OfficialApiService.runtime；排除管理端点与会话；非 /open、/health 直接 404；CORS 回显 | 已实现 | backend/.../openruntime/OfficialRuntimeController.java；backend/.../openruntime/RuntimePathFilter.java | 无（RUN-GATE-01 为 8080，8081 未覆盖） | 无 | 双进程 /open 分流策略 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-OFFICIAL-OPEN-RUNTIME（/open 对外入口，管理进程 8080）**：无管理 UI。鉴权链：`ApiForgeKeyFilter` 认项目应用永久密钥（须启用+绑定该接口）或 12h 临时密钥；`X-Api-Forge-Internal` 内部令牌放行。按生效版本快照 dispatch（mock/db-api/forward/api-client），自持 Redis 缓存仅缓存 2xx、流式跳过；调用日志异步入 ES + 进程内实时计数。证据：`backend/src/main/java/com/xinsd/apiforge/module/official/OfficialApiService.java#runtime`、`backend/src/main/java/com/xinsd/apiforge/module/access/ApiForgeKeyService.java#gate`。
- **F-OFFICIAL-OPEN-RUNTIME-RT（/open 对外入口，独立运行时进程 8081）**：无管理 UI。OfficialRuntimeApplication（profile=runtime，${RUNTIME_PORT:8081}）经 RuntimeExclusionFilter 排除全部管理 @RestController 与 SessionFilter，RuntimePathFilter 只放行 /health + /open；与主进程共用 OfficialApiService.runtime。部署事实（8081）如实记录，启动方式待核对（gaps.md R-2）。证据：`backend/src/main/java/com/xinsd/apiforge/openruntime/OfficialRuntimeController.java`、`openruntime/RuntimePathFilter.java`。
- **F-OFFICIAL-HEALTH（/health）**：运行时进程专用健康检查，公开白名单，返回 `{status:"ok", service:"apiforge-runtime"}`。
- **统计端点无前端调用方（GAP-03）**：`GET /api/official-call-logs/counts`（F-OFFICIAL-CALL-LOGS-COUNTS）、`/qps-series`（F-OFFICIAL-CALL-LOGS-QPS-SERIES）、`/qps-peaks`（F-OFFICIAL-QPS-PEAKS）、`/stats/by-api`（F-OFFICIAL-CALL-LOGS-STATS-BY-API，前端/backend 两路探索结论相反，待核对）以及 `DELETE /api/official-apis/{id}/versions/{versionId}`（F-OFFICIAL-VERSION-DELETE）。可能为纯后端/预留能力，cross-ref `docs/gaps.md` GAP-03。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端 official 相关页面无 TODO/FIXME/stub 标记；后端 F-OFFICIAL 端点均有实现）。
- 已知缺口（非 stub，行为/口径层待核对，详见事实表 gaps/open_questions 与 `docs/gaps.md`）：
  1. **内容相同上架静默不生成新版本**（GAP-06）：正式接口上架与编排发布版本行为相反（编排 400），历史文档口径已过期——手册与用例按当前行为记录。
  2. **统计端点无 UI**（GAP-03）：counts/qps-series/qps-peaks/stats-by-api 与 DELETE 版本端点前端未检索到调用方（stats/by-api 两路证据冲突）。
  3. **运行时进程未运行验证**（R-2）：8081 独立进程部署/启动方式待核对，本批试点仅覆盖管理进程 8080。
  4. **流式禁编排拦截点计数**（GAP-07）：上架期为「四层拦截」的第 5 处后端拦截点，语义成立、层数口径不精确。

## 覆盖矩阵与缺口索引

- 分母：本模块事实表条目数 **29**（F-OFFICIAL-LIST/PUBLISH/GET/DETAIL/DELETE/TOGGLE/CACHE-CONFIG/VERSIONS/VERSION-GET/RESTORE-SOURCE/CLONE-SOURCE/VERSION-DELETE/ROLLBACK/CALL-LOGS/CALL-LOGS-STATUS/CALL-LOGS-STATS/CALL-LOGS-STATS-BY-API/CALL-LOGS-COUNTS/CALL-LOGS-QPS-SERIES/LIVE-COUNTS/PROJECT-WINDOWS/QPS-PEAK-TREND/QPS-PEAKS/TREND/AI-DIAGNOSE/OPEN-RUNTIME/DEBUG-RUN/HEALTH/OPEN-RUNTIME-RT）。
- 有源码证据：29/29。
- 运行验证：3/29（F-OFFICIAL-LIST、F-OFFICIAL-DETAIL 经 RUN-WALK-01 页面走查通过，仅浏览类证据，截图 07/15；F-OFFICIAL-OPEN-RUNTIME 经 RUN-GATE-01 鉴权链观察；其余端点未运行验证）。
- 业务确认：0/29（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」4 条 + 事实表各条 open_questions + `docs/gaps.md` GAP-03/GAP-06/GAP-07、R-2。


---

# 功能清单 — 模块分节：API 编排（Forward）

## 模块：API 编排（Forward）
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-forward.yaml`。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-FWD-LIST | API 编排列表查询 | 列出全部编排供管理页消费 | 待确认（当前无角色区分） | 侧边栏「接口开发 → API 编排」；GET /api/forwards | RouteCache 全量缓存，增删改后 evict | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#list；frontend/src/app/api-forward/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/04-api-forward.png，浏览类证据） | 无 | — |
| F-FWD-CREATE | 创建编排（转发配置） | 定义虚拟接口并入参/目标/编排 | 待确认（当前无角色区分） | /api-forward 新建（三步引导）；POST /api/forwards | 必填 name/path/method/targetType/targetId；固定 targetVersion 校验版本存在；流式 Mock 禁入（保存期主目标拦截）；fetch 上限 2；path 全局唯一（剥 /api-forward、/forward 前缀比较）；新建指针 0=按实时配置执行 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#create/#validateOrThrow/#ensurePathAvailable | 无 | 无 | method 无后端白名单（*" 通配第二通道）；customParams/paramBindings 业务语义 |
| F-FWD-GET | 编排详情查询 | 编辑区加载单条配置 | 待确认（当前无角色区分） | /api-forward?edit=<id>；GET /api/forwards/{id} | 404「API Forward not found」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#require | 无 | 无 | — |
| F-FWD-UPDATE | 更新编排 | 修改接口配置/编排 | 待确认（当前无角色区分） | /api-forward 编辑保存；PUT\|PATCH /api/forwards/{id} | 原始 Map 合并：缺省=保留旧值、显式 null=清空；目标/编排变更后清顶层+fetch 节点缓存 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#update | 无 | 无 | — |
| F-FWD-DELETE | 删除编排 | 删除接口及全部版本快照 | 待确认（当前无角色区分） | /api-forward 列表删除；DELETE /api/forwards/{id} | 删除保护（被正式接口/其他编排目标+fetch/定时任务引用拒绝）；连带删 forward_versions（shared rule：see F-DEP-REPORT） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#delete；backend/src/main/java/com/xinsd/apiforge/module/dependency/DependencyService.java#requireApiDeletable | 无 | 无 | — |
| F-FWD-VERSIONS | 编排版本列表 | 查看版本快照与 latest/active 标记 | 待确认（当前无角色区分） | /api-forward 版本 tab、正式接口详情编排版本 tab；GET /api/forwards/{id}/versions | orchestrationOnly=true 时编排内容无变化的发布版本折叠（生效版本始终保留） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#versions | 无 | 无 | — |
| F-FWD-PUBLISH-VERSION | 发布编排版本（发布即生效） | 把编排设置快照为新版本并推进指针 | 待确认（当前无角色区分） | /api-forward 版本面板发布；POST /api/forwards/{id}/versions | 快照口径=编排设置（不含 method/path/customParams）；内容相同报 400（与正式接口静默相反，shared rule：see F-OFFICIAL-PUBLISH）；发布即生效+双侧清缓存 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#publishVersion/#orchestrationSettings | 无 | 无 | comment 长度上限等约束 |
| F-FWD-VERSION-GET | 编排版本详情查询 | 查看某版本 config 快照（diff/预览） | 待确认（当前无角色区分） | /api-forward 版本面板；GET /api/forwards/{id}/versions/{versionId} | 返回含 config 快照；404「版本不存在」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#version | 无 | 无 | — |
| F-FWD-ACTIVATE-VERSION | 切换生效版本（生效指针） | 指针指向历史版本回滚运行时 | 待确认（当前无角色区分） | /api-forward VersionHistoryPanel、正式接口详情编排版本 tab；POST /api/forwards/{id}/versions/{versionId}/activate | 只动指针编辑区不动；已是生效版本直接返回；新旧版本清缓存 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#activateVersion | 无 | 无 | — |
| F-FWD-RESTORE-VERSION | 版本还原到编辑区 | 历史快照写回主表编辑区 | 待确认（当前无角色区分） | /api-forward VersionHistoryPanel 还原；POST /api/forwards/{id}/versions/{versionId}/restore | 复用 update 校验与缓存清理；生效指针不动 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#restoreVersion | 无 | 无 | 还原后是否自动发布 |
| F-FWD-VERSION-DELETE | 删除编排版本 | 删除单个版本快照 | 待确认（当前无角色区分） | /api-forward 版本面板删除；DELETE /api/forwards/{id}/versions/{versionId} | 生效版本不可删（400「请先切换到其他版本再删除」）；被固定引用拒绝（shared rule：see F-DEP-REPORT） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#deleteVersion | 无 | 无 | — |
| F-FWD-EXECUTE | 调试执行编排（试运行） | 保存前/版本试运行编排全链路 | 待确认（当前无角色区分） | /api-forward 运行调试、正式接口详情版本试运行；POST /api/forwards/execute | 调试缓存隔离（id 改写 preview:{id}，不读写 runtime 缓存）；执行漏斗与运行时共用；流式目标运行期双分支拦截 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#execute/#executeRuntime；backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardController.java#execute | 无 | 无 | preview 缓存 TTL 口径 |
| F-FWD-ORCHESTRATE | 编排预览 / 单节点调试（节点引擎） | 按节点引擎加工样本数据 | 待确认（当前无角色区分） | /api-forward OrchestrationEditor/TrialDrawer；POST /api/forwards/orchestrate | 节点仅 filter/map/compute/sort/fetch 五类（join/output 已下线）；mode full/single/upto；fetch 数据源 http/mock/api-client/db-api；fetch 上限 2 引擎侧同校验（保存与执行双校验）；fetch 注册 mock/api-client 目标可附请求头/请求体（extraHeaders/extraBodyFields，模板渲染后同名字段覆盖） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#orchestrate/#fetchSourceInner；backend/src/main/java/com/xinsd/apiforge/integration/OrchestrationEngine.java#applyNode/#MAX_FETCH_NODES | 无 | 无 | fetch「自由 HTTP」是否正式能力；表达式语法规范 |
| F-FWD-AI-CHAT | AI 编排对话（生成/体检修复） | 自然语言生成/修复编排 JSON | 待确认（当前无角色区分） | /api-forward ChatBubble；POST /api/forwards/ai-chat | prompt 模板 orchestration-ai-chat.md + 动态上下文；AI 限流 30/min（shared rule：see 认证总览）；模型 profile 必须存在 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#aiChat | 无 | 无 | AI 生成结果是否需后端二次校验 |
| F-FWD-RUNTIME | 编排运行时（/api-forward/** 对外数据面） | 持密钥调用编排接口 | 待确认（调用方=持有 12h 临时密钥的服务） | 无管理 UI；ANY /api-forward/**（仅 12h api-forge-key 或内部令牌；项目密钥不适用） | 生效指针：0=实时配置执行；>0=指针版本编排设置覆盖实时行（method/path/customParams 恒取实时行）；未匹配 404；响应过滤 hop-by-hop 头；无项目配额覆盖（仅全局限流 600/min） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#runtime/#executeResolved/#find；backend/src/main/java/com/xinsd/apiforge/security/ApiForgeKeyFilter.java#doFilterInternal | 无（仅 /open 前缀密钥错误文案在 RUN-GATE-01 观察，/api-forward 未单独观察） | 无 | 是否纳入项目配额体系；前缀密钥文案是否与 /open 一致 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-FWD-RUNTIME（编排运行时数据面）**：无管理 UI。调用方持 `api-forge-key`（12h 临时密钥，`POST /api/runtime-keys` kind=forward 签发，前端「复制 cURL」辅助）访问 `/api-forward/<path>`；项目应用永久密钥不适用（与 /open 的关键差异）。运行时按生效指针解析编排设置（0=实时，>0=快照覆盖但 method/path/customParams 恒取实时行）。证据：`backend/src/main/java/com/xinsd/apiforge/module/forward/ForwardService.java#runtime`、`backend/src/main/java/com/xinsd/apiforge/security/ApiForgeKeyFilter.java#doFilterInternal`。
- **F-FWD-AI-CHAT / F-FWD-ORCHESTRATE / F-FWD-EXECUTE 为管理会话端点**（非对外开放 API），但均为纯 JSON API，脚本/集成方可在会话 Cookie 下直调，无额外角色门槛。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端全量盘点无 TODO/FIXME/stub 标记；后端 F-FWD 15 端点均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **method 无白名单**：后端 `validateOrThrow` 仅校验 method 非空（任意字符串可保存），运行时 `find()` 放行 `method="*"` 通配记录；前端下拉仅提供 GET/POST/PUT/DELETE。与 DB API「method 仅 GET/POST」双拦截口径不一致。
  2. **fetch「自由 HTTP」通道**：fetch 节点 sourceType=http 可直连外网取数（走 sendTrial/SSRF 守卫内），历史文档未提该能力，业务口径待确认。
  3. **运行时无项目配额**：/api-forward 前缀仅 RateLimitFilter 全局 600/min，无 ProjectQuotaFilter 项目级配额（与 /open 不同）。

## 覆盖矩阵与缺口索引

- 分母：本模块事实表条目数 **15**（F-FWD-LIST/CREATE/GET/UPDATE/DELETE/VERSIONS/PUBLISH-VERSION/VERSION-GET/ACTIVATE-VERSION/RESTORE-VERSION/VERSION-DELETE/EXECUTE/ORCHESTRATE/AI-CHAT/RUNTIME）。
- 有源码证据：15/15。
- 运行验证：1/15（仅 F-FWD-LIST 经 RUN-WALK-01 页面走查通过，浏览类证据；其余端点未运行验证）。
- 业务确认：0/15（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」3 条 + 事实表各条 open_questions。


---

# 功能清单 — 模块分节：认证与网关（Auth + Proxy + RuntimeKey）

## 模块：认证与全局（auth-global）
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-auth.yaml`。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-AUTH-CHAIN | 认证与权限过滤器链（总览型） | 会话/密钥/限流/配额/进程隔离的跨切面鉴权链，供其他分册引用 | 待确认（无角色区分） | 无 UI；SessionFilter / RateLimitFilter / ApiForgeKeyFilter / ProjectQuotaFilter / RuntimeExclusionFilter | /api/** 走会话（公开前缀 /api/auth、/api/health）；运行时前缀 /mock /db-api /api-forward /open 走 api-forge-key；限流 600/min + AI 30/min；配额归属 F-PROJAPP；内部令牌 X-Api-Forge-Internal 放行运行时前缀 | 已实现 | backend/src/main/java/com/xinsd/apiforge/security/{SessionFilter,ApiForgeKeyFilter,RateLimitFilter,ProjectQuotaFilter}.java；backend/src/main/java/com/xinsd/apiforge/module/access/ApiForgeKeyService.java#gate | RUN-GATE-01：/open 无 key 401「缺少 api-forge-key」、伪造 key 文案（状态码待回填）、鉴权先于路由匹配 | 无 | BIZ-02 无角色体系是否定版 |
| F-AUTH-INIT | 会话初始化/探活（init） | 首屏建立/复用会话，驱动登录门控 | 待确认（无角色区分） | 全站守卫 AuthInit；GET /api/auth/init | 已有会话复用返回 {authenticated,userId,workspaceId}；配口令且未登录 → 401「未登录」；未配口令 → 自动建匿名会话写 Cookie | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/auth/{AuthController,SessionService}.java#init；frontend/src/components/AuthInit.tsx | RUN-WALK-01：匿名会话全站 13 页渲染正常（走查级） | 无 | userId/workspaceId 字段语义（BIZ-02）；生产是否启用口令（BIZ-01） |
| F-AUTH-LOGIN | 口令登录 | 持访问口令换取会话 Cookie | 待确认（无角色区分） | AuthInit 登录表单；POST /api/auth/login | 口令未配置 →「登录未启用」模式直接建会话；常量时间比较；成功清节流记录 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/auth/SessionService.java#login/#matches | RUN-AUTH-01：免口令模式任意口令 200「登录未启用」+ Set-Cookie | 无 | BIZ-01 免口令模式是否允许上生产 |
| F-AUTH-THROTTLE | 登录失败节流与锁定 | 防口令爆破 | 待确认（无角色区分） | 无 UI；内嵌于登录接口 | 5 次失败锁 15 分钟（按来源地址）；429「尝试次数过多，请稍后再试」；成功清除记录 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/auth/LoginThrottle.java | 无 | 无 | 进程内存储多实例不共享；15min 是否定版参数 |
| F-AUTH-EXPIRE | 会话过期与全局 401 处理 | 过期会话统一 401 并切回登录页 | 待确认（无角色区分） | 全站 fetch 补丁；跨切面 /api/** | TTL 24h；401 文案含 /api/auth/init 标记；前端命中标记切回登录页、认证接口豁免 | 已实现 | backend/src/main/java/com/xinsd/apiforge/security/SessionFilter.java L75；frontend/src/components/AuthInit.tsx | 无 | 无 | 过期后是否需保留现场 |
| F-AUTH-BINDGUARD | 部署安全兜底（未配口令强制回环绑定） | 防止免口令管理端口对外暴露 | 待确认（部署运维） | 无 UI；启动期配置 | 未配口令且未指定地址 → 只监听 127.0.0.1（WARN）；未配口令且显式绑非回环地址 → 启动失败；仅管理进程生效 | 已实现 | backend/src/main/java/com/xinsd/apiforge/config/AdminBindGuard.java#decide/#customize；backend/src/main/resources/application.yml:43-45 | 无 | 无 | — |

## 模块：试运行代理（proxy）

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-PROXY-TRIAL | 平台内试运行代理 | Mock/API 接入页调试出站请求，免 api-forge-key | 待确认（无角色区分） | Mock 运行调试 / API 接入调试；POST /api/proxy | url/method 必填；平台运行时前缀改写+注入 X-Api-Forge-Internal 免 key；同主机目标改写 localhost 走 sendToSelf；SSRF 守卫拦私网（allow-private 默认 false）；重定向 ≤3；响应体上限 2MB；发送异常包 ProxyFailure 不抛 500 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/proxy/ProxyService.java#proxy/#rewriteSelfOriginToLoopback；backend/src/main/java/com/xinsd/apiforge/integration/OutboundHttpClient.java#sendTrial/#send；backend/src/main/java/com/xinsd/apiforge/security/SsrfGuard.java | 无 | 无 | 任意公网地址是否允许（无目标白名单）；2MB/重定向参数定版 |

## 模块：运行密钥（rkey）

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-RKEY-ISSUE | 签发 12 小时临时 api-forge-key | 为「复制 cURL」生成运行时调用密钥 | 待确认（无角色区分） | 各列表/详情「复制 cURL」；POST /api/runtime-keys | {kind,apiId} 必填；kind 白名单 mock/db-api/forward/official（无 api-client）；固化 method+path（official 存剥前缀 runtimePath）；源缺失 404；签发顺带清理全表过期 key；TTL 12h、token 32 字节 hex | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/access/ApiForgeKeyService.java#issue/#lookup；frontend/src/lib/curl.ts | RUN-GATE-01（间接）：伪造 key「api-forge-key 无效或已过期」文案与校验链一致（状态码待回填） | 无 | 12h TTL 是否定版；api-client 是否需支持 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-AUTH-CHAIN（过滤器链）**：基础设施能力，无管理 UI。SessionFilter（/api/** 会话）、RateLimitFilter（运行时 600/min、AI 端点 30/min，429「请求过于频繁，请稍后再试」）、ApiForgeKeyFilter（运行时前缀密钥）、ProjectQuotaFilter（项目配额，归属 F-PROJAPP）、RuntimeExclusionFilter/RuntimePathFilter（运行时进程只暴露 /health+/open）。证据：`backend/src/main/java/com/xinsd/apiforge/security/`、`backend/src/main/java/com/xinsd/apiforge/openruntime/`。
- **F-AUTH-BINDGUARD（部署安全兜底）**：部署期启动配置，无 UI。未配口令强制回环绑定，详见手册「部署安全兜底」任务。证据：`backend/src/main/java/com/xinsd/apiforge/config/AdminBindGuard.java`。
- **F-AUTH-THROTTLE（失败锁定）**：纯后端安全能力，无 UI，内嵌于登录接口。证据：`backend/src/main/java/com/xinsd/apiforge/module/auth/LoginThrottle.java`。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/不可达项；F-AUTH/F-PROXY/F-RKEY 端点均有实现。
- 开关控制项：
  1. **口令登录开关**：`APP_ADMIN_PASSWORD` 留空 = 登录未启用（免口令模式，RUN-AUTH-01 已观察）+ 管理端口强制回环绑定；配置后 init 401 门控生效（application.yml:43-45 注释）。
  2. **SSRF 私网放行开关**：`APP_SSRF_ALLOW_PRIVATE`（默认 false）开启后 SsrfGuard 放行私网地址（application.yml:70-71）。
- 已知缺口（非 stub，详见事实表 gaps/open_questions）：
  1. 伪造 api-forge-key 的 HTTP 状态码未运行记录（RUN-GATE-01），待回填。
  2. 前端代理白名单提示与后端实际放行范围不一致（疑点 6）。
  3. 登录失败锁定为进程内存储，多实例不共享。

## 覆盖矩阵与缺口索引

- 分母：本簇事实表条目数 **8**（F-AUTH-CHAIN/INIT/LOGIN/THROTTLE/EXPIRE/BINDGUARD + F-PROXY-TRIAL + F-RKEY-ISSUE）。
- 有源码证据：8/8。
- 运行验证：4/8（F-AUTH-INIT 经 RUN-WALK-01 走查级；F-AUTH-LOGIN 经 RUN-AUTH-01；F-AUTH-CHAIN 经 RUN-GATE-01；F-RKEY-ISSUE 经 RUN-GATE-01 间接——伪造 key 状态码待回填）。
- 业务确认：0/8（BIZ-01 登录未启用模式、BIZ-02 无角色体系等全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」3 条缺口 + 事实表各条 open_questions。


---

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


---

# 功能清单 — 模块分节：AI 模型管理 + API 接入

## 模块：AI 模型管理
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-integration.yaml`（module: aimodel 条目）。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-AIMODEL-LIST | 模型来源列表与默认对话模型解析 | 各 AI 功能的模型选择数据源与默认解析 | 待确认（当前无角色区分） | 侧边栏「资源配置 → 模型管理」；GET /api/ai-models | summary 不含 authToken 明文、坏密文容错；defaultChat：默认标记→第一个 chat→无 chat 报 400；无 workspace 隔离（GAP-11） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/aimodel/AiModelService.java#list/#defaultChat；frontend/src/app/model-management/page.tsx | RUN-WALK-01 走查通过（shots-20261107/13-model-management.png） | 无 | 兜底顺序是否为承诺口径；隔离（GAP-11） |
| F-AIMODEL-CREATE | 创建模型来源 | 配置 OpenAI Compatible 来源（对话/Embedding 双类型） | 待确认（当前无角色区分） | /model-management 新建表单；POST /api/ai-models | modelIds 至少一个；defaultModelId 必填、不在列表内回退首个；isDefault=true 先清同类型旧默认（chat/embedding 互不相干）；authToken 加密落库 | 已实现 | AiModelService.java#create/#validate/#sanitize | 无 | 无 | modelIds 是否需逐个连通可用 |
| F-AIMODEL-GET | 模型来源详情查询 | 编辑器加载单条配置 | 待确认（当前无角色区分） | /model-management 编辑视图；GET /api/ai-models/{id} | authToken 掩码返回；404「模型配置不存在」 | 已实现 | AiModelService.java#get/#toResponse/#require | 无 | 无 | — |
| F-AIMODEL-UPDATE | 更新模型来源 | 修改来源配置 | 待确认（当前无角色区分） | /model-management 编辑表单；PUT\|PATCH /api/ai-models/{id} | token 掩码/空/缺省=沿用原值；默认互斥同 create | 已实现 | AiModelService.java#update | 无 | 无 | — |
| F-AIMODEL-DELETE | 删除模型来源 | 删除来源 | 待确认（当前无角色区分） | /model-management 列表删除；DELETE /api/ai-models/{id} | chat 类型最后一个禁止删除（400 文案见事实表）；embedding 无此保护；无引用检查（按请求选择） | 已实现 | AiModelService.java#delete | 无 | 无 | embedding 是否也应有最后保护 |
| F-AIMODEL-VALIDATE | 模型连通性验证 | 保存前实调 baseUrl 探测连通 | 待确认（当前无角色区分） | /model-management「测试连接」；POST /api/ai-models/validate | 掩码沿用逻辑；成功 {valid,message,signature}（signature 含掩码 token）；失败 400 透出 message | 已实现 | AiModelService.java#validate | 无 | 无 | 失败 message 原文依赖上游 |

## 模块：API 接入
> 基线：2026-11-07（无 git）；事实表详见 `docs/features/fact-integration.yaml`（module: apiclient 条目）。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-APICL-LIST | API 接入列表（分组与环境变量徽标） | 接口收藏夹：分组管理外部 API 配置 | 待确认（当前无角色区分） | 侧边栏「接口开发 → API 接入」；GET /api/api-client | 分组名右侧环境变量徽标仅数量>0 显示（0 不显示）；页头「草稿/已发布」标记；无 workspace 隔离（GAP-11）；临时密钥 kind 白名单无 api-client（GAP-04 cross-ref，口径冲突如实记录见事实表） | 已实现 | backend/…/apiclient/ApiClientService.java#list；frontend/src/app/api-client/page.tsx（groupVarCounts） | RUN-WALK-01 走查通过（shots-20261107/02-api-client.png，接口收藏夹+1 个变量徽标） | 无 | 隔离（GAP-11）；复制 cURL 签发范围（GAP-04） |
| F-APICL-CREATE | 创建 API 接入 | 新建外部 API 接入配置 | 待确认（当前无角色区分） | /api-client 新建；POST /api/api-client | name/url/method 必填（400「name, url, and method are required」原文英文）；method 大写归一、后端无白名单；前端方法白名单 GET/POST/PUT/DELETE/PATCH/OPTIONS/HEAD（GAP-17 cross-ref）；sample 可空 | 已实现 | ApiClientService.java#create；page.tsx（HTTP_METHODS/saveCurrent） | 无 | 无 | 保存期是否应加 method 白名单 |
| F-APICL-GET | 接入详情查询 | 编辑器加载单条（含样例） | 待确认（当前无角色区分） | /api-client?client=；GET /api/api-client/{id} | 404「API Client not found」；含 sample | 已实现 | ApiClientService.java（详情读取） | 无 | 无 | — |
| F-APICL-UPDATE | 更新接入与运行调试样例留存 | 修改配置；调试；样例留存 | 待确认（当前无角色区分） | /api-client 编辑/运行调试；PUT\|PATCH /api/api-client/{id} | 原始 Map 合并：缺省=保留、null=清空；主保存 payload 不含 sample；样例为独立 PUT 仅 {sample:lastRunSample}；调试按钮仅运行调试视图渲染并直接发送（与「跳转/发送双行为」口径差异待核对）；配置设计为四段堆叠（基本信息/请求头/查询参数/请求体），无「后置处理」模块（口径差异待核对）；调试走 POST /api/proxy（shared rule：see F-PROXY-*）；非 GET/HEAD 自动补 Content-Type | 已实现 | ApiClientService.java#fromBody；page.tsx（saveCurrent/saveSample/doSaveSample/handleSend） | 无 | 2 项（后置处理模块、调试按钮双行为，均待确认） | 两处口径差异（详见事实表 gaps） |
| F-APICL-DELETE | 删除接入 | 删除接入及全部版本快照 | 待确认（当前无角色区分） | /api-client 删除；DELETE /api/api-client/{id} | 引用保护 shared rule：see F-DEP-*；连带删 api_client_versions | 已实现 | ApiClientService.java#delete | 无 | 无 | — |
| F-APICL-VERSIONS | 接入版本列表 | 查看版本快照 | 待确认（当前无角色区分） | /api-client 版本 tab；GET /api/api-client/{id}/versions | — | 已实现 | ApiClientService.java | 无 | 无 | — |
| F-APICL-PUBLISH | 发布接入版本 | 把已保存配置快照为新版本 | 待确认（当前无角色区分） | /api-client 发布对话框；POST /api/api-client/{id}/versions | 快照不含 sample 与 id/时间戳；全同 400「配置与最新版本 vN 完全相同，未生成新版本」；版本解析统一规则 shared rule：see F-DBAPI-RUNTIME | 已实现 | ApiClientService.java#publishVersion/#versionConfig | 无 | 无 | — |
| F-APICL-VERSION-GET | 版本详情查询 | 查看某版本快照 | 待确认（当前无角色区分） | /api-client 版本面板；GET /api/api-client/{id}/versions/{versionId} | 404「版本不存在」 | 已实现 | ApiClientService.java | 无 | 无 | — |
| F-APICL-RESTORE | 恢复接入版本 | 历史快照写回主表 | 待确认（当前无角色区分） | /api-client 版本面板恢复；POST /api/api-client/{id}/versions/{versionId}/restore | 样例与时间戳不变；内部 restoreFromSnapshot 供正式接口还原（非 HTTP） | 已实现 | ApiClientService.java | 无 | 无 | — |
| F-APICL-VERSION-DEL | 删除接入版本 | 删除单个版本快照 | 待确认（当前无角色区分） | /api-client 版本面板删除；DELETE /api/api-client/{id}/versions/{versionId} | 固定引用拒绝 shared rule：see F-DEP-*；已上架正式接口的冻结快照不受影响 shared rule：see F-OFFICIAL-* | 已实现 | ApiClientService.java 155-164 | 无 | 无 | — |

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端无 TODO/FIXME/stub 标记；AiModelController 6 端点、ApiClientController 10 端点均有实现）。
- 已知缺口（非 stub，口径差异与行为待核对，详见事实表 gaps/open_questions）：
  1. **口径差异（新）**：任务/历史口径记载 API 接入「配置设计三模块堆叠（请求/响应/后置处理）」，当前源码为四段堆叠（基本信息/请求头/查询参数/请求体）+ 右侧样例面板，全前端无「后置」字样——设计意图未实现或口径过期，待核对。
  2. **口径差异（新）**：任务口径记载「接口调试按钮跳转/发送双行为」，源码中按钮仅存在于运行调试视图并直接发送（单行为），待核对。
  3. **临时密钥不支持 api-client 来源（GAP-04 cross-ref）**：runtime-keys kind 白名单仅 mock/db-api/forward/official；frontend-findings 与 GAP-04 复核结论冲突（5 种 vs 4 种），如实记录，以 GAP-04（已证实、以前端 curl.ts 为准）暂作准。
  4. **方法白名单**：OPTIONS/HEAD 已支持但历史文档未列（GAP-17 cross-ref，待核对）；后端保存期无 method 白名单（仅大写归一），与 DB API 保存期白名单口径不同。
  5. **隔离缺口**：ai_models、api_clients 均无 workspace 隔离（GAP-11 cross-ref），任意会话可读写全量。

## 覆盖矩阵与缺口索引

- 分母：本文件两个模块事实表条目数合计 **16**（AI 模型管理 6 + API 接入 10）。
- 有源码证据：16/16。
- 运行验证：2/16（仅 F-AIMODEL-LIST、F-APICL-LIST 经 RUN-WALK-01 页面走查通过；其余端点未运行验证）。
- 业务确认：0/16（全部待确认，其中 2 项为新发现的口径差异）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」5 条 + 事实表各条 open_questions。


---

# 功能清单 — 模块分节：运维三模块（接口契约 / 定时任务 / 数据同步）

## 模块：接口契约
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-ops.yaml`（module=contract）。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。
> 前端承载说明：契约全部功能承载于正式接口详情页 DocTab（`/official-api/[id]`）；docs/modules/接口契约与文档门户.md 描述的独立路由 `/api-contracts` 与 `/api-portal` 前端不存在 → **GAP-01**。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-CONTRACT-TARGETS | 可选正式接口列表 | 契约生成/创建的来源接口数据 | 待确认（当前无角色区分） | DocTab；GET /api/api-contracts/targets | 透传正式接口列表 | 已实现 | ApiContractController（targets） | 无 | 无 | — |
| F-CONTRACT-GENERATE | 从接口生成契约快照 | 读取接口元数据生成契约草稿 | 待确认 | DocTab「从接口生成」；GET /api/api-contracts/generate/{officialId} | 只取路径/方法/参数元数据，不复制密钥/SQL/请求体 | 已实现 | OpenApiContract#generate | 无 | 无 | — |
| F-CONTRACT-VALIDATE | 校验契约 | 结构/路径/方法一致性与来源版本校验 | 待确认 | DocTab「校验结构」；POST /api/api-contracts/validate | 来源版本已变 409 | 已实现 | ApiContractService#validate | 无 | 无 | — |
| F-CONTRACT-LIST | 契约列表 | 按工作空间列出契约 | 待确认 | DocTab；GET /api/api-contracts | workspace 隔离；summary 附 available/enabled/stale | 已实现 | ApiContractService#list | 无 | 无 | — |
| F-CONTRACT-CREATE | 创建契约 | 为正式接口建契约草稿 | 待确认 | DocTab 新建；POST /api/api-contracts | specification 加密；一接口一契约；重复 409 | 已实现 | ApiContractService#create | 无 | 无 | — |
| F-CONTRACT-GET | 契约详情查询 | 加载契约与版本历史 | 待确认 | DocTab；GET /api/api-contracts/{id} | 404「接口契约不存在」 | 已实现 | ApiContractService#get | 无 | 无 | — |
| F-CONTRACT-SAVE | 保存草稿（三重并发保护） | 保存契约草稿 | 待确认 | DocTab 保存；PUT /api/api-contracts/{id} | 绑定不可换 400；revision 乐观锁 409；无变化不递增 revision | 已实现 | ApiContractService#save；OpenApiContract#tree | 无 | 无 | — |
| F-CONTRACT-PUBLISH | 发布文档 | 草稿发布为门户可见版本 | 待确认 | DocTab 发布；POST /api/api-contracts/{id}/publish | 事务+行锁；草稿 revision 不符 409；全同不新发；comment ≤1000 | 已实现 | ApiContractService#publish | 无 | 无 | comment 超长精确文案 |
| F-CONTRACT-UNPUBLISH | 下架文档 | 从门户下架 | 待确认 | DocTab；POST /api/api-contracts/{id}/unpublish | visible=0，历史保留 | 已实现 | ApiContractService#unpublish | 无 | 无 | — |
| F-CONTRACT-DELETE | 删除契约 | 删除契约与历史 | 待确认 | DocTab；DELETE /api/api-contracts/{id} | 版本表删除依赖 V16 外键级联（未核对）→ GAP-13 | 已实现（级联待核对） | ApiContractService#delete | 无 | 无 | V16 外键定义 |
| F-CONTRACT-VERSION | 历史版本查询 | 查看发布快照 | 待确认 | DocTab；GET /api/api-contracts/{id}/versions/{version} | 404「契约版本不存在」 | 已实现 | ApiContractService#version | 无 | 无 | — |
| F-CONTRACT-DIFF | 版本差异比较 | 版本/草稿 diff | 待确认 | DocTab「查看差异」；GET /api/api-contracts/{id}/diff | from=0 已发布、to=0 草稿；≤200 条截断 | 已实现 | ApiContractService#diff；OpenApiContract#diff | 无 | 无 | — |
| F-CONTRACT-EXPORT | 导出 OpenAPI JSON | 下载契约/生成结果 | 待确认 | 正式接口列表「契约导出」/DocTab；GET /api/api-contracts/{id}/openapi | 附件下载；门户展示走 document()（visible=1 且 published_version>0）→ GAP-01 | 已实现 | ApiContractController（openapi）；ApiContractService#document | 无 | 无 | 门户能力去留 |

## 模块：定时任务
> 前端承载：`/scheduled-tasks` 双 tab「接口策略 / 调度任务」；接口策略编辑器四 tab（基本信息/写入配置/执行记录/同步与补跑）。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-SCHED-LIST | 定时任务列表（接口策略） | 按工作空间列出任务 | 待确认 | /scheduled-tasks；GET /api/scheduled-tasks | workspace 隔离；任务被引用保护见 shared rule F-DBAPI-DELETE | 已实现 | ScheduledTaskService#list | RUN-WALK-01 页面走查通过（11-scheduled-tasks.png，浏览级） | 无 | — |
| F-SCHED-HANDLERS | JobHandler 目录 | 枚举 @XxlJob Bean | 待确认 | 表单下拉；GET /api/scheduled-tasks/handlers | 反射扫描；当前 scheduledApiTask/scheduledApiTask2 | 已实现 | XxlJobHandlerCatalog#names | RUN-WALK-01 Bean 下拉可见（浏览级） | 无 | — |
| F-SCHED-CONSOLE | XXL 控制台地址 | 跳转 XXL Admin | 待确认 | 顶栏「打开 XXL-Job」；GET /api/scheduled-tasks/xxl-console | 返回 consoleUrl | 已实现 | XxlJobProperties#consoleUrl | RUN-WALK-01 入口可见（浏览级，未点击验证跳转） | 无 | — |
| F-SCHED-XXL-GROUPS | 执行器分组查询 | 原生任务表单执行器下拉 | 待确认 | 调度任务 tab；GET /api/scheduled-tasks/xxl-jobs/groups | 代理 Admin REST | 已实现 | XxlJobAdminClient#listGroups | 无 | 无 | Admin 不可达错误形态 |
| F-SCHED-XXL-LIST | XXL 原生任务列表 | 列出非受管 BEAN 任务 | 待确认 | 调度任务 tab；GET /api/scheduled-tasks/xxl-jobs | 排除受管任务（xxl_job_id 已登记）；仅 BEAN | 已实现 | XxlNativeJobService#list | 无 | 无 | — |
| F-SCHED-XXL-CREATE | 新建 XXL 原生任务 | 直接建调度任务 | 待确认 | 调度任务 tab；POST /api/scheduled-tasks/xxl-jobs | 策略白名单；创建后强制 stop；回查不可见 400 | 已实现 | XxlNativeJobService#create | 无 | 无 | — |
| F-SCHED-XXL-UPDATE | 修改 XXL 原生任务 | 修改非受管任务 | 待确认 | 调度任务 tab；PUT\|PATCH …/xxl-jobs/{id} | 受管任务拒绝 400 | 已实现 | XxlNativeJobService#rejectOwned | 无 | 无 | — |
| F-SCHED-XXL-DELETE | 删除 XXL 原生任务 | 删除非受管任务 | 待确认 | 调度任务 tab；DELETE …/xxl-jobs/{id} | 受管任务拒绝；确认弹窗提示不可恢复 | 已实现 | XxlNativeJobService（rejectOwned） | 无 | 无 | — |
| F-SCHED-XXL-START | 启动 XXL 原生任务 | 开始调度 | 待确认 | 调度任务 tab；POST …/xxl-jobs/{id}/start | 受管任务拒绝 | 已实现 | XxlNativeJobService（start） | 无 | 无 | — |
| F-SCHED-XXL-STOP | 停止 XXL 原生任务 | 暂停调度 | 待确认 | 调度任务 tab；POST …/xxl-jobs/{id}/stop | 受管任务拒绝 | 已实现 | XxlNativeJobService（stop） | 无 | 无 | — |
| F-SCHED-XXL-TRIGGER | 手动触发 XXL 原生任务 | 立即执行一次 | 待确认 | 执行记录 tab；POST …/xxl-jobs/{id}/trigger | 走 Admin 触发，异步看报表 | 已实现 | XxlJobRunService#trigger | 无 | 无 | — |
| F-SCHED-XXL-RUNS | XXL 运行报表 | 运行记录与计数 | 待确认 | 执行记录 tab；GET …/xxl-jobs/{id}/runs | Admin 日志分页 + 成败/运行中计数 | 已实现 | XxlJobRunService#report | 无 | 无 | — |
| F-SCHED-XXL-RUN-DETAIL | XXL 运行详情 | 查看日志正文 | 待确认 | 执行记录 tab；GET …/runs/{logId} | 日志正文限 8000 字符 | 已实现 | XxlJobRunService（LOG_LIMIT） | 无 | 无 | — |
| F-SCHED-XXL-ANALYZE | XXL 运行日志 AI 分析 | LLM 分析失败日志 | 待确认 | 运行详情「AI 分析」；POST …/runs/{logId}/analyze | 需配置 chat 模型；外部 LLM 调用 | 已实现 | XxlJobRunService#analyze | 无 | 无 | — |
| F-SCHED-CREATE | 创建接口策略任务 | 配置定时取数入库/写缓存并注册 XXL | 待确认 | /scheduled-tasks「保存并发布」；POST /api/scheduled-tasks | apiType 白名单；cron Quartz 校验；sink 双 JSON；创建即 addJob+enabled startJob，失败回滚 | 已实现 | ScheduledTaskService#create/#rollbackCreate；ScheduledTaskSink#validate | 无 | 无 | Admin 不可达回滚路径 |
| F-SCHED-GET | 定时任务详情查询 | 加载任务配置 | 待确认 | /scheduled-tasks；GET /api/scheduled-tasks/{id} | 跨空间一律 404 | 已实现 | ScheduledTaskService#require | 无 | 无 | — |
| F-SCHED-UPDATE | 更新定时任务 | 修改任务并同步 XXL | 待确认 | 编辑保存；PUT\|PATCH /api/scheduled-tasks/{id} | 同步中禁止修改 409；enabled 决定 start/stop；版本树比较 | 已实现 | ScheduledTaskService#update | 无 | 无 | — |
| F-SCHED-DELETE | 删除定时任务 | 删除任务并移除 XXL | 待确认 | /scheduled-tasks；DELETE /api/scheduled-tasks/{id} | assertIdle；removeJob；删主表+版本表 | 已实现 | ScheduledTaskService#delete | 无 | 无 | — |
| F-SCHED-RUN | 手动立即执行 | 同步执行一轮取数写入 | 待确认 | 任务卡「立即执行」；POST /api/scheduled-tasks/{id}/run | 同步执行走同步管线；返回 databaseRows/redisKeys | 已实现 | ScheduledTaskService#runScheduled | 无 | 无 | — |
| F-SCHED-VERSIONS | 定时任务版本列表 | 查看版本记录 | 待确认 | 版本历史弹窗；GET …/{id}/versions | — | 已实现 | ScheduledTaskVersionMapper#findByTask | 无 | 无 | — |
| F-SCHED-VERSION-GET | 定时任务版本详情 | 查看版本 config | 待确认 | 版本历史弹窗；GET …/versions/{versionId} | 含 config 快照 | 已实现 | ScheduledTaskVersionMapper#findVersion | 无 | 无 | — |
| F-SCHED-RESTORE | 恢复定时任务版本 | 回退配置并同步 XXL | 待确认 | 版本历史弹窗；POST …/versions/{versionId}/restore | assertIdle；保存「回退至 vN」版本 | 已实现 | ScheduledTaskService#restore | 无 | 无 | — |
| F-SCHED-DEBUG | 任务调试 | 调接口/预览映射/试写 sink | 待确认 | 写入配置 tab；POST /api/scheduled-tasks/debug | invoke 给字段候选与 ≤8 行预览；写 sink 前 requireAccess；sink mappings 空回退顶层旧映射 | 已实现 | ScheduledTaskService#debug/#debugSink/#debugFields | 无 | 无 | — |
| F-SCHED-ENGINE | @XxlJob 处理器 Bean | XXL 调度触发的执行链 | 调度系统 | 无管理 UI；@XxlJob("scheduledApiTask"/"scheduledApiTask2") | 按 taskId 走 TaskSyncService（与手动 run 同管线）；周期由 Admin 按 cron | 已实现 | ScheduledApiTaskHandler（15/30 行） | 无 | 无 | — |

## 模块：数据同步
> 前端承载：`/scheduled-tasks` 接口策略编辑器「同步与补跑」tab（TaskSyncPanel）；引擎本体无 UI。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-SYNC-POLICY-GET | 读同步策略与游标 | 加载策略/检查点/运行态 | 待确认 | 同步与补跑 tab；GET …/{taskId}/sync-policy | 无策略行时 ensure 默认（分页关/增量关/since/id/number/0） | 已实现 | TaskSyncService#policy；SyncPolicy#defaults | 无 | 无 | — |
| F-SYNC-POLICY-SAVE | 保存同步策略 | 配置分页/增量/时间窗 | 待确认 | 同步与补跑 tab；PUT …/sync-policy | 分页参数须不同、页大小 1-500、页范围 1-100；增量来源/游标定义变更须先重置；策略加密落库 | 已实现 | TaskSyncService#savePolicy；SyncPolicy#validate | 无 | 无 | — |
| F-SYNC-RESET | 重置同步游标 | 清除检查点 | 待确认 | 同步与补跑 tab；POST …/sync-policy/reset | 仅无活跃租约时可重置 | 已实现 | TaskSyncService#reset | 无 | 无 | — |
| F-SYNC-RUN | 手动同步（异步批次） | 发起一轮异步同步 | 待确认 | 同步与补跑 tab；POST …/sync-runs | 2 线程 worker；满 429；202 返回 | 已实现 | TaskSyncService#sync/#enqueue | 无 | 无 | — |
| F-SYNC-BACKFILL | 时间段补跑 | 按窗口拆分重放历史区间 | 待确认 | 补跑对话框；POST …/backfill | 窗口 1-744h；每批最多 31 窗；ISO8601 带时区；从 initialCursor 读取不推进增量检查点 | 已实现 | TaskSyncService#modeCheck | 无 | 无 | — |
| F-SYNC-RUNS | 同步批次列表 | 查看最近 100 批 | 待确认 | 同步与补跑 tab；GET …/sync-runs | 读取前先 expire 过期租约批次为 interrupted | 已实现 | TaskSyncService#expire/#runs | 无 | 无 | — |
| F-SYNC-REPORT | 同步批次报告 | 逐页参数/错误回放 | 待确认 | 批次报告；GET …/sync-runs/{id} | pages 快照解密；配置/策略/起点加密快照 | 已实现 | TaskSyncService#report | 无 | 无 | — |
| F-SYNC-RETRY | 重跑失败/中断批次 | 从批次起点重放 | 待确认 | 批次列表「重跑」；POST …/sync-runs/{id}/retry | 仅 failed/interrupted；任务或策略已改 409 | 已实现 | TaskSyncService#retry | 无 | 无 | — |
| F-SYNC-ENGINE | 同步执行引擎 | 租约/分页/检查点/写入 | 调度系统 | 无管理 UI；TaskSyncService#perform | 租约 120s+15s 心跳；每批 ≤1000 页；同批固定游标起点；完成时任务被改 409 不推进 | 已实现 | TaskSyncService#perform（130-196 行）；ScheduledTaskSink#write | 无 | 无 | 同步执行是否占异步 worker 名额 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-SCHED-ENGINE（@XxlJob 处理器 Bean）**：`ScheduledApiTaskHandler` 注册 `@XxlJob("scheduledApiTask")` 与 `@XxlJob("scheduledApiTask2")`（逻辑相同），从 XxlJobHelper 取参数 taskId → `ScheduledTaskService#runScheduled(taskId)` → `TaskSyncService#execute(task,"scheduled")`；周期由 XXL-Job Admin 按 `scheduled_tasks.cron` 执行，代码内无固定 cron；全仓无 Spring `@Scheduled` 注解、`@EnableScheduling` 未启用。证据：`backend/src/main/java/com/xinsd/apiforge/module/scheduledtask/ScheduledApiTaskHandler.java`。
- **F-SYNC-ENGINE（同步执行引擎）**：`TaskSyncService#perform` 租约 120s + 15s 心跳续期、每批 ≤1000 页、同批固定游标起点、完成事务校验任务未被改才推进检查点；写入经 `ScheduledTaskSink#write`（关系库单连接单事务 / Mongo 逐行 / Redis setex）。后台常驻 daemon 线程（非注解驱动）：TaskSyncService 租约心跳线程 + ProjectQuotaService 配额租约线程，均 @PreDestroy 收尾（配额租约 shared rule：see F-PROJAPP-*）。证据：`backend/src/main/java/com/xinsd/apiforge/module/scheduledtask/TaskSyncService.java`（构造器 31-34、perform 130-196）。
- **F-CONTRACT-EXPORT（门户 document() 消费）**：`ApiContractService#document(id)`（visible=1 且 published_version>0，否则 404「文档尚未发布或已下架」）为门户前端间接消费，非独立 HTTP 端点；docs/modules/接口契约与文档门户.md 描述的门户页面缺失 → GAP-01。
- **XXL-Job 原生任务管理（F-SCHED-XXL-*）**：属「透传管理」能力——本服务不实现调度逻辑，仅代理 XXL-Job Admin 的增删改查/启停/触发/日志，受管任务与原生任务双向隔离（接口策略任务不出现在原生面板、原生面板不可改受管任务）。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端全量盘点无 TODO/FIXME/stub 标记；后端 44 个端点 + 2 个引擎能力均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **GAP-01**：docs/modules/接口契约与文档门户.md 描述的独立「接口契约」（/api-contracts）与「文档门户」（/api-portal）路由及门户能力（搜索/分组/在线调试）前端不存在；契约仅承载于正式接口详情 DocTab，门户 document() 无前端承载。是文档超前于代码还是功能被裁剪，需人工核对。
  2. **GAP-13**：F-CONTRACT-DELETE 删除契约仅删主表，`api_contract_versions` 连带删除依赖 V16 迁移外键级联，迁移文件未逐条核对该外键定义（后端探索疑点 9）；若级联缺失将产生孤儿版本行。
  3. **门户口径与 DocTab 的差异**：历史文档描述「文档 vN / info.version / 正式接口 vM 三种版本标识」与「在线调试」，前端 DocTab 可见的只有发布/差异/导出链路；版本语义吻合但门户交互缺失（GAP-01 关联）。

## 覆盖矩阵与缺口索引

- 分母：本分节覆盖事实表条目数 **46**（接口契约 13 + 定时任务 24 + 数据同步 9）。
- 有源码证据：46/46。
- 运行验证：3/46（仅 F-SCHED-LIST、F-SCHED-HANDLERS、F-SCHED-CONSOLE 经 RUN-WALK-01 `/scheduled-tasks` 页面走查，**浏览级**：页面双 tab/任务卡/Bean 下拉/「打开 XXL-Job」入口可见；未交互验证任何写操作）。RUN-WALK-01 条目 8 曾观察到 `/official-api/{id}` 四 tab 含「接口文档」，属页面存在性观察，不计入本表运行验证口径（未交互验证契约功能本身）。
- 业务确认：0/46（全部待确认）。
- 缺口索引：GAP-01（契约/门户独立页面缺失，影响全部 F-CONTRACT-* 条目入口）、GAP-13（契约删除版本级联待核对，影响 F-CONTRACT-DELETE）；其余见事实表各条 open_questions。
- 关联产物：任务导向手册 `docs/manual/ops.md`；人工 QA 用例 `docs/testing/qa/qa-ops.md`（TC-CONTRACT-01~08 / TC-SCHED-01~11 / TC-SYNC-01~09，共 28 条）。


---

# 功能清单 — 模块分节：应用与质量（项目应用 + 自动化测试中心）

## 模块：项目应用
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）；事实表详见 `docs/features/fact-app-ops.yaml`（F-PROJAPP-* 条目，module=projapp）。
> 证据口径：源码证据（文件+symbol）/ 运行观察 / 业务确认 三栏独立，不互充。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-PROJAPP-LIST | 项目应用列表查询 | 列出全部项目应用及绑定计数 | 待确认（当前无角色区分） | 侧边栏「发布管理 → 项目应用」；GET /api/project-apps | key 明文返回；无 workspace 隔离（GAP-11） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#list/#toSummary；frontend/src/app/project-apps/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/08-project-apps.png） | 无 | 列表是否按工作空间隔离 |
| F-PROJAPP-CREATE | 创建项目应用（生成 api-forge-key） | 建项目并发 32 字节 hex 永久密钥 | 待确认（当前无角色区分） | /project-apps 新建；POST /api/project-apps | 名称 1-255；创建即 enabled=1；201 返回详情 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#create/#requireName/#randomToken | 无 | 无 | — |
| F-PROJAPP-GET | 项目应用详情查询 | 加载项目与绑定接口列表（含 stream 标记与配额字段） | 待确认（当前无角色区分） | /project-apps 详情；GET /api/project-apps/{id} | 404「项目应用不存在」；无 workspace 隔离（GAP-11） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#get/#toDetail/#toApi | 无 | 无 | — |
| F-PROJAPP-UPDATE | 更新项目应用 | 改名称/描述 | 待确认（当前无角色区分） | /project-apps 编辑；PUT /api/project-apps/{id} | 同 create 名称校验；不动 token/enabled | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#update | 无 | 无 | — |
| F-PROJAPP-USAGE | 调用配额视图（今日用量） | 查看每绑定接口当日放行/拦截/活跃连接 | 待确认（当前无角色区分） | /project-apps 用量面板；GET /api/project-apps/{id}/usage | 按 Asia/Shanghai 当日；返回 {date,timeZone,items[{officialApiId,accepted,rejected,active}]} | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectQuotaService.java#usage | 无 | 无 | — |
| F-PROJAPP-TOGGLE | 启停项目应用 | 关闭后项目密钥即时失效 | 待确认（当前无角色区分） | /project-apps 启停开关；POST /api/project-apps/{id}/toggle | 关闭后除 /open 外全部前缀 401「api-forge-key 已停用」；/open 要求 enabled 且已绑定（shared rule：密钥链 see F-AUTH-CHAIN） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#toggle/#rejectElsewhere/#gateOfficial | RUN-GATE-01 部分（/open 鉴权链缺失/无效密钥分支；停用分支未单独运行） | 无 | 停用分支待运行复现 |
| F-PROJAPP-ROTATE-KEY | 重置（轮换）项目密钥 | 旧密钥立即失效、无宽限 | 待确认（当前无角色区分） | /project-apps 密钥重置；POST /api/project-apps/{id}/rotate-key | 新 token 32 字节 hex；旧 token 查无即 401「api-forge-key 无效或已过期」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#rotateKey/#gateOfficial | RUN-GATE-01 部分（invalid 文案分支旁证；rotate 动作未单独运行） | 无 | 轮换分支待运行复现 |
| F-PROJAPP-DELETE | 删除项目应用 | 删项目并连带删绑定 | 待确认（当前无角色区分） | /project-apps 删除；DELETE /api/project-apps/{id} | 连带删 project_app_apis；**不清理用量计数/并发租约**（与历史文档级联清理口径不符，见下方缺口 1） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#delete | 无 | 待确认（级联清理口径） | 配额计数/租约是否应级联清理 |
| F-PROJAPP-ADD-API | 绑定正式接口（含配额互斥校验） | 项目绑定 /open 正式接口并设初始配额 | 待确认（当前无角色区分） | /project-apps 绑定；POST /api/project-apps/{id}/apis | 重复绑定 400；互斥规则：非流式只配 QPS、流式只配 QPM、并发上限仅流式、额度 ≥0 整数（流式判定 shared rule：see F-FWD-CREATE） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#addApi/#limitsFor/#limitValue | 无 | 无 | — |
| F-PROJAPP-UPDATE-API | 更新绑定限流配额 | 行内编辑 qps/qpm/dailyLimit/concurrentLimit | 待确认（当前无角色区分） | QuotaEditor；PUT /api/project-apps/{id}/apis/{officialApiId} | 未绑定 404；整组替换保存；修改不清空已产生计数 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#updateApi/#limitsFor；frontend/src/app/project-apps/page.tsx（QuotaEditor） | 无 | 无 | — |
| F-PROJAPP-REMOVE-API | 解绑正式接口 | 移除项目-接口绑定 | 待确认（当前无角色区分） | /project-apps 解绑；DELETE /api/project-apps/{id}/apis/{officialApiId} | 解绑后 /open 403「api-forge-key 无权访问该接口」/配额 403「项目未绑定该接口」；删除正式接口时级联解绑；不清理计数/租约（缺口 1） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/project/ProjectAppService.java#removeApi；backend/src/main/java/com/xinsd/apiforge/module/official/OfficialApiService.java#delete | 无 | 待确认（级联清理口径） | — |
| F-PROJAPP-QUOTA-ENGINE | 项目配额过滤器与并发租约引擎（无 UI） | /open 运行时限流：日额度/QPS/QPM/流式并发，429+Retry-After | 待确认（运行时过滤器） | 无管理 UI；security/ProjectQuotaFilter + ProjectQuotaService | 事务+行锁共享额度；Asia/Shanghai 零点切日；超限 429 带 Retry-After（日额度=距次日零点秒数、QPM=60-秒%60、QPS/并发=1）；配额异常 503「配额服务不可用」；租约 60s TTL + 15s daemon 续期（shared rule：密钥链 see F-AUTH-CHAIN） | 已实现 | backend/src/main/java/com/xinsd/apiforge/security/ProjectQuotaFilter.java#doFilterInternal；backend/src/main/java/com/xinsd/apiforge/module/project/ProjectQuotaService.java#acquireBinding/heartbeat | 无 | 无 | 级联清理缺口见 F-PROJAPP-DELETE |

## 模块：自动化测试中心
> 基线：2026-11-07（无 git）；事实表详见 `docs/features/fact-app-ops.yaml`（F-TESTC-* 条目，module=testcenter）。
> 证据口径同上，三栏独立。

| 功能 ID | 名称 | 用途 | 角色 | 入口/API | 规则与限制 | 实现状态 | 源码证据 | 运行观察 | 业务确认 | 待确认项 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-TESTC-LIST | 测试用例列表查询 | 列出本工作空间用例 | 待确认（当前无角色区分） | 侧边栏「运行与质量 → 自动化测试」；GET /api/test-center/cases | workspace 隔离；config 加密存储解密返回；按 updated_at 倒序 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#cases/#caseRow；frontend/src/app/test-center/page.tsx | RUN-WALK-01 页面走查通过（shots-20261107/09-test-center.png） | 无 | — |
| F-TESTC-CREATE | 创建测试用例（断言配置与目标预检） | 保存接口预期为用例 | 待确认（当前无角色区分） | /test-center 新建；POST /api/test-center/cases | 名称 1-255；参数 ≤100/请求头 ≤50；断言 1-50 条（status/duration/body × equals/notEquals/contains/exists/lt/lte/gte，body 用 JSON Pointer）；配置 ≤100KB；保存即 resolve 预检（目标类型五类，official 须指定已绑定项目） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#save；backend/src/main/java/com/xinsd/apiforge/module/testing/TestAssertions.java#validate | 无 | 无 | 「字段不存在时 notEquals 也不通过」为历史文档+代码一致口径，无需求材料确认 |
| F-TESTC-UPDATE | 更新测试用例 | 修改用例配置 | 待确认（当前无角色区分） | /test-center 编辑；PUT /api/test-center/cases/{id} | 同 create 校验链；跨 workspace 404「测试用例不存在」 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#save/#getCase | 无 | 无 | — |
| F-TESTC-DELETE | 删除测试用例 | 删用例 | 待确认（当前无角色区分） | /test-center 删除；DELETE /api/test-center/cases/{id} | 0 行 404；**删除用例保留历史报告**（runs 表不级联） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#delete | 无 | 无 | — |
| F-TESTC-RUN | 批量运行用例（异步） | 勾选 1~20 条用例异步执行并出报告 | 待确认（当前无角色区分） | /test-center 批量运行；POST /api/test-center/runs | 每批 1~20 个不重复用例（400 文案「每批请选择 1～20 个不同的用例」）；并发批次上限 2（429「已有两批测试运行中，请稍后再试」）；202 {id,status}；运行行 10 分钟租约，超时 interrupted；official 目标真实计项目配额 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#run/#executeRun | 无 | 无 | — |
| F-TESTC-RUNS | 运行列表查询（历史批次） | 查看最近 100 批运行摘要 | 待确认（当前无角色区分） | /test-center 运行报告 tab；GET /api/test-center/runs | 先 expireRuns（租约过期标 interrupted）再列最近 100 条；workspace 隔离 | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#runs/#expireRuns | 无 | 无 | — |
| F-TESTC-REPORT | 运行报告查询（逐项结果与下载） | 逐项断言结果、响应预览、JSON 导出 | 待确认（当前无角色区分） | /test-center 报告页；GET /api/test-center/runs/{id} | 404「测试报告不存在」；响应预览截断 16000 字符、断言实际值预览 4000 字符（截断仅影响展示）；敏感头值替换 [已隐藏凭据]；JSON 下载为前端 Blob | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestCenterService.java#report；backend/src/main/java/com/xinsd/apiforge/module/testing/TestAssertions.java#evaluate/#preview | 无 | 无 | — |
| F-TESTC-EXECUTOR | 测试目标执行器（五类目标解析与真实调用，无 UI） | 把用例解析为真实 HTTP 调用（与接口类型关联） | 待确认（内部组件） | 无管理 UI；module/testing/TestTargetExecutor | 五类目标：mock/db-api/forward/official/api-client；内部目标注入 X-Internal-Call 并剥离伪造凭据头；official 注入项目 api-forge-key；测试中心自打 app.public-base-url；30s 超时、响应 ≤2MB、不跟随重定向；内部路径禁 .. \ #；目标跟随当前生效配置不冻结版本（shared rule：版本解析 see F-DBAPI-RUNTIME） | 已实现 | backend/src/main/java/com/xinsd/apiforge/module/testing/TestTargetExecutor.java#resolve/#execute/#LimitedBody | 无 | 无 | 「跟随生效配置不冻结版本」无需求材料确认；api-client 外部 SSE 长响应未验证 |

## 无 UI 能力（开放 API / 定时任务 / 管理员能力）

- **F-PROJAPP-QUOTA-ENGINE（项目配额过滤器与并发租约引擎）**：纯后端运行时组件。ProjectQuotaFilter（@Order HIGHEST+21）仅在 ApiForgeKeyFilter 放行 /open 永久项目密钥并注入 `apiForge.projectAppId` 属性时介入（12h 临时密钥与内部令牌不经项目配额）；ProjectQuotaService 在同一 MySQL 事务 + 绑定行锁内完成 日额度→QPS→QPM→流式并发 判定与计数，超限 429 + Retry-After（429 文案：「今日调用额度已用完」「超过项目接口 QPS 限额」「超过项目接口 QPM 限额」「超过流式并发上限」），配额链路异常 503「配额服务不可用」；放行写 60s 并发租约，daemon 线程「project-quota-leases」每 15s 续期并清理过期租约，@PreDestroy 收尾。管理侧对应 F-PROJAPP-ADD-API/UPDATE-API（配额配置）与 F-PROJAPP-USAGE（用量视图）。证据：`backend/src/main/java/com/xinsd/apiforge/security/ProjectQuotaFilter.java#doFilterInternal`、`backend/src/main/java/com/xinsd/apiforge/module/project/ProjectQuotaService.java#acquireBinding/heartbeat`。
- **F-TESTC-EXECUTOR（测试目标执行器）**：纯后端执行组件。五类目标解析（mock/db-api/forward → 内部路径 + 内部令牌；official → /open 前缀 + 项目密钥；api-client → 外部出站），内部目标 base = `app.public-base-url`（测试中心自打本机运行时端点）；30s 超时、响应体 ≤2MB、不跟随重定向；敏感头值在报告中替换 [已隐藏凭据]。证据：`backend/src/main/java/com/xinsd/apiforge/module/testing/TestTargetExecutor.java#resolve/#execute`。

## stub/mock、未完成、不可达与开关控制项

- 未发现 stub/mock/假数据/不可达项（前端盘点无 TODO/FIXME/stub 标记；F-PROJAPP/F-TESTC 后端端点均有实现）。
- 已知缺口（非 stub，行为层待核对，详见事实表 gaps/open_questions）：
  1. **配额数据级联清理与历史文档不符（新疑点，2026-11-07）**：现码删除项目（`ProjectAppService#delete` 94-98）、解绑接口（`removeApi`）、删除正式接口（`OfficialApiService#delete` → deleteByOfficialApi）均只删 `project_app_apis` 绑定行，**不清理 `project_api_usage` 计数与 `project_api_leases` 租约**；而 `docs/modules/自动化测试与应用配额.md`「解绑接口或删除项目时，同步清理该绑定的配额计数和并发租约」与验收报告（20261101）「孤立计数 0、孤立并发租约 0」均描述了级联清理。待核对：验收时行为与现码不一致，或文档超前/回退。租约最迟 60s 过期后由 daemon 心跳清理，用量计数无清理路径。
  2. **隔离口径不一致（GAP-11 cross-ref）**：project_apps / api_forge_keys 无 workspace 隔离（任意会话可读写全量项目与密钥），而 api_test_cases / api_test_runs 有 workspace 隔离；同一产品内两套口径待统一。
  3. **项目密钥明文暴露**：F-PROJAPP-LIST/GET 明文返回 key（无掩码），属设计取舍（密钥属项目凭据）还是泄露面，待业务确认。

## 覆盖矩阵与缺口索引

- 分母：本分节事实表条目数 **20**（projapp 12：F-PROJAPP-LIST/CREATE/GET/UPDATE/USAGE/TOGGLE/ROTATE-KEY/DELETE/ADD-API/UPDATE-API/REMOVE-API/QUOTA-ENGINE；testcenter 8：F-TESTC-LIST/CREATE/UPDATE/DELETE/RUN/RUNS/REPORT/EXECUTOR）。
- 有源码证据：20/20。
- 运行验证：4/20（RUN-WALK-01 仅算浏览类：F-PROJAPP-LIST、F-TESTC-LIST 页面走查通过；RUN-GATE-01 可作 /open 鉴权链的运行证据：F-PROJAPP-TOGGLE、F-PROJAPP-ROTATE-KEY 记为「部分」——仅覆盖缺失/无效密钥分支，停用项目与轮换分支未单独运行验证）。其余 16 条未运行验证。
- 业务确认：0/20（全部待确认）。
- 缺口索引：见上方「stub/mock、未完成、不可达与开关控制项」3 条 + 事实表各条 open_questions（含配额级联清理、隔离口径、密钥明文）。
