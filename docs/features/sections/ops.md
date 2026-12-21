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
