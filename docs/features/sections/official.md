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
