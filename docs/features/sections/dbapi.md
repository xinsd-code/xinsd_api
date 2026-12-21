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
