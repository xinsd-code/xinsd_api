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
