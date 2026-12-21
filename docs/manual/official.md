# 正式接口使用手册（任务导向）

> 面向研发/管理员；对外调用章节面向 API 调用方。基线：2026-11-07（无 git，证据以文件路径 + symbol 定位）。
> 验证口径：仅「正式接口列表页浏览」「详情页浏览」经 2026-11-07 本机走查验证（截图 `docs/evidence/shots-20261107/07-official-api.png`、`15-official-detail.png`），以及 `/open` 网关鉴权经 curl 观察（RUN-GATE-01，见 `docs/evidence/runtime-observations.md`）；其余操作步骤均标注**未验证**。错误文案来自后端源码证据（`backend/src/main/java/com/xinsd/apiforge/module/official/OfficialApiService.java` 等），非运行复现。
> 历史口径更正：正式接口上架内容相同时**静默不生成新版本、不报 400**（与编排发布版本报 400 相反，GAP-06）。

---

# 任务一：浏览与筛选正式接口

- 关联功能 ID：F-OFFICIAL-LIST、F-OFFICIAL-CALL-LOGS-STATUS、F-OFFICIAL-LIVE-COUNTS
- 适用角色：研发/管理员（当前系统无角色区分，仅需持有访问会话）
- 基线：2026-11-07
- 验证状态：已验证（列表页浏览，2026-11-07 本机走查；筛选/分页操作未验证）

## 目标
查看全部已上架正式接口的开放状态、来源、版本与调用概况，并按来源筛选定位接口。

## 前置条件
1. 可访问正式接口页 `/official-api`（侧边栏「发布管理 → 正式接口」）。
2. 已有至少一条上架记录（见任务二）。

## 操作步骤
1. 打开 `/official-api` 列表页。（已验证，截图 `docs/evidence/shots-20261107/07-official-api.png`）
2. 顶部统计卡查看：全部 / 开放中 / 已下架 / 分组数量；来源筛选按 Mock / DB API / API 转发 / API 接入过滤。（已验证渲染）
3. 列表行查看：来源标签（配色区分）、版本徽标（vN）、启停开关、「有新版本 vN」提醒（sourceLatestVersion，提示源接口已有更新版本）、复制 cURL、契约导出、版本历史、调用记录入口。（已验证渲染）
4. 分页切换 10/20/50（前端分页）。**未验证**
5. 页面「调用日志已连接」徽标来自 `GET /api/official-call-logs/status`（ES 采集状态）。（已验证徽标渲染；接口未单独运行验证）

## 完成结果
能定位任意正式接口并进入详情页（行内「查看详情」）。

## 限制与注意事项
- 列表走 RouteCache 缓存，增删改后即时失效，通常无需手动刷新。
- 「有新版本」提醒基于生效快照内容反查源版本历史，不落库；不代表 /open 已切到新版本——需手动「上架新版本」。

## 异常处理与故障排查
- 「调用日志」徽标未连接：检查 ES（docker apiforge-es:9200）与 `APP_ES_CALL_INDEX` 配置；ES disabled 时停采停查。
- 加载失败 toast：确认 backend 8080 可达（前端经 Next rewrites 转发 `/api/*`）。

## 未验证或待业务确认事项
- 来源筛选与分页行为仅静态证据，未运行验证。

---

# 任务二：上架新接口

- 关联功能 ID：F-OFFICIAL-PUBLISH、F-OFFICIAL-LIST
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证（列表页浏览已验证，上架步骤未验证）

## 目标
把 Mock / DB API / API 转发 / API 接入 的一已发布版本冻结为正式接口快照，经 `/open` 对外服务。

## 前置条件
1. **版本化来源（DB API / API 转发 / API 接入）必须已发布过版本**——从未发布过版本禁止上架；Mock 无版本概念，冻结实时配置+分组变量快照。
2. 源接口含流式 Mock 目标的编排不可上架。
3. 目标对外路径未被其他正式接口占用。

## 准备数据
| 项 | 说明 | 约束 |
| --- | --- | --- |
| sourceType | 来源类型 | mock / db-api / forward / api-client 四选一 |
| sourceId | 来源接口 | 从对应列表选择 |
| sourceVersion | 绑定版本 | 仅上架新版本时需要（RepublishDialog 版本选择） |
| comment | 版本说明 | 可选 |

## 操作步骤
1. 在 `/official-api` 点击「上架接口」打开 PublishDialog。（未验证）
2. 按 source tab 切换来源类型，列表数据来自 `GET /api/mocks | /api/db-apis | /api/forwards | /api/api-client`。**未验证**
3. 选择源接口，`POST /api/official-apis` 提交。**未验证**
4. 首次上架自动定对外路径：取源路径剥运行时前缀（`normalizePath`），形如 `/open/<源路径后缀>`；再次上架路径保持稳定、method 跟随源且重新查冲突。**未验证**
5. 回列表页确认新条目与 v1 徽标。（未验证）

## 完成结果
- 正式接口创建（vN 快照写入 `official_api_versions`），路由缓存失效，`/open/<path>` 即刻可按快照对外服务。
- 上架时按新旧快照清 Redis 缓存（自持 + 快照内继承 + fetch 节点实例）。

## 限制与注意事项
- **内容相同的上架静默不生成新版本**（JSON 树语义比较），既不报错也不产生新版本号——重复点击「上架」无副作用（GAP-06）。
- 生效版本一律对齐最新版本；首次上架即生效。
- 流式禁编排为跨模块规则：shared rule see F-FWD-CREATE（上架期为第 5 处拦截点，GAP-07）。

## 异常处理与故障排查
- `400 该DB API尚未发布任何版本，无法上架；请先在「DB API」模块发布版本`（label 随来源为「API 编排」「API 接入」）——先到来源模块发布版本。
- `400 流式接口暂不支持接入 API 编排（<Mock 名>）`——移除流式 Mock 目标（主目标或 fetch 节点）后再上架。
- `400 对外路径 /open<path>（METHOD）已被正式接口「<名称>」占用`——更换源路径或释放占用方。
- `404` 源接口不存在——刷新来源列表。

## 未验证或待业务确认事项
- 全部上架步骤未运行验证；comment 长度上限等约束待核对。

---

# 任务三：上架新版本与版本管理

- 关联功能 ID：F-OFFICIAL-PUBLISH（RepublishDialog）、F-OFFICIAL-VERSIONS、F-OFFICIAL-VERSION-GET、F-OFFICIAL-ROLLBACK、F-OFFICIAL-RESTORE-SOURCE、F-OFFICIAL-CLONE-SOURCE、F-OFFICIAL-VERSION-DELETE
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标
把来源接口的新版本重新冻结为正式接口新版本；查看/回退/清理历史版本。

## 前置条件
正式接口已存在；来源接口已有目标版本（DB API / API 转发 / API 接入）或配置已更新（Mock）。

## 操作步骤
1. 列表行点击「上架新版本」打开 RepublishDialog：版本化来源（db-apis/forwards/api-client）拉取 `GET /api/{db-apis|forwards|api-client}/{sourceId}/versions` 选择绑定版本；Mock 冻结实时配置。**未验证**
2. 提交 `POST /api/official-apis`（携带 sourceVersion）。**未验证**
3. 详情页 `/official-api/[id]`「历史版本」tab：`GET /api/official-apis/{id}/versions` 查看版本列表（含生效标记），版本 diff 为相邻更小版本快照对比（JsonDiffView）。**未验证**
4. 回退：对目标版本 `POST .../versions/{vid}/rollback`——只切生效指针，历史版本不变；回退后 /open 立即按目标快照执行。**未验证**
5. 还原来源：`POST .../versions/{vid}/restore-source` 把快照（剥离冻结键后）覆盖回源接口当前配置，对外行为不变。**未验证**
6. 克隆来源：`POST .../versions/{vid}/clone-source` 不覆盖原接口，新记录名称追加「（vN 备份）」、路径追加 `-v{N}bak{4位}` 后缀。**未验证**
7. 删除历史版本（后端能力 `DELETE .../versions/{vid}`，前端未检索到入口，GAP-03）：生效版本不可删。**未验证**

## 完成结果
- 版本快照演进可控：上架新版本 → 生效对齐最新；rollback → 指针回切；回退/上架均清新旧快照 Redis 缓存。

## 限制与注意事项
- 快照与源隔离：源接口后续编辑不影响已上架快照；列表「有新版本」提醒仅在重新上架后才生效。
- 编排来源（forward）详情页多一个「编排版本」tab，可回滚编排生效指针（`POST /api/forwards/{sourceId}/versions/{vid}/activate`），只影响编排接口自身运行时，不影响本接口冻结快照。
- 「编排设置与最新版本 vN 完全相同，未生成新版本」这条 400 文案属于编排发布（F-FWD-PUBLISH-VERSION），不属于本模块。

## 异常处理与故障排查
- `400 该版本已是生效版本`——重复回退同一版本。
- `400 生效版本不能删除；请先回退到其他版本再删除`——删除生效版本被拒。
- `400 对外路径 /open…（METHOD）已被…占用`——回退后快照 method 变化触发冲突重查。
- `404 版本不存在` / `404 正式接口不存在`——版本或接口已被删除。

## 未验证或待业务确认事项
- 全部版本操作未运行验证；是否补「删除历史版本」前端入口待产品确认（GAP-03）。

---

# 任务四：运行调试（JSON Body 双视图）

- 关联功能 ID：F-OFFICIAL-DEBUG-RUN、F-OFFICIAL-DETAIL
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证（详情页浏览已验证，调试步骤未验证）

## 目标
在详情页按线上完全一致的口径（缓存、调用日志、trace）试运行正式接口，无需签发 api-forge-key。

## 前置条件
正式接口已上架且开放中；详情页可访问 `/official-api/[id]`。（详情页渲染已验证，截图 `docs/evidence/shots-20261107/15-official-detail.png`）

## 操作步骤
1. 打开详情页「运行调试」tab。**未验证**
2. 请求参数/JSON 请求体预填自来源定义（Mock 匹配条件 / API 接入模板），支持编辑与视图切换（双视图）。**未验证**
3. 执行 `GET /api/official-apis/{id}/debug-run?<query>`。**未验证**
4. 观察响应与状态。调试与 /open 同副作用：**会写入调用日志与缓存**。**未验证**
5. （可选）版本试运行：历史版本 tab 用冻结快照经 `POST /api/db-apis/execute` 或 `POST /api/forwards/execute` 执行——预览口径，**不读写线上缓存、不计统计**。**未验证**

## 完成结果
获得与线上调用一致的响应结果；调用记录可在 `/official-trace` 与列表行「调用记录」中查到（含本次 debug-run）。

## 限制与注意事项
- debug-run 不需要 api-forge-key（管理会话即可），与 /open 的鉴权路径不同但执行链路相同。
- 流式接口调试同样以流式写回（MockRuntime.writeStreamingTo）。
- 版本试运行与 debug-run 口径差异：前者纯预览（不落缓存/统计），后者与线上完全一致——验证缓存行为请用 debug-run 或 /open。

## 异常处理与故障排查
错误响应同 /open 口径（见任务七/八错误表与 `F-OFFICIAL-OPEN-RUNTIME` 事实条目）。

## 未验证或待业务确认事项
- 调试 UI 步骤未运行验证。

---

# 任务五：查看接口文档与契约导出

- 关联功能 ID：F-OFFICIAL-DETAIL（DocTab）、F-OFFICIAL-LIST（契约导出）
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标
维护单接口 OpenAPI 契约并导出/下载，供调用方对接。

## 前置条件
正式接口已存在。注：历史文档描述的独立路由 `/api-contracts`、`/api-portal`（文档门户）当前前端不存在，仅剩本任务的契约能力（GAP-01）。

## 操作步骤
1. 详情页「接口文档」tab（DocTab）：契约 `GET/POST/PUT /api/api-contracts(/{$id})` 编辑保存；`GET /api/api-contracts/generate/{id}` 自动生成。**未验证**
2. 差异对比与发布流程（发布说明 + 差异查看）在 DocTab 内完成。**未验证**
3. 列表行「契约导出」：`GET /api/api-contracts/generate/{id}` 生成 OpenAPI JSON 下载。**未验证**

## 完成结果
得到该接口的 OpenAPI JSON 契约文件。

## 限制与注意事项
- 契约能力仅到单接口；门户/多接口聚合页缺失（GAP-01，待人工核对是文档超前还是功能裁剪）。

## 异常处理与故障排查
- 契约生成失败：确认接口快照可解析；具体错误文案未在证据文件引用（待核对）。

## 未验证或待业务确认事项
- 文档门户页面缺失（GAP-01）；契约发布版本语义（info.version / 文档 vN / 正式接口 vM）待核对。

---

# 任务六：配置 Redis 缓存

- 关联功能 ID：F-OFFICIAL-CACHE-CONFIG、F-OFFICIAL-OPEN-RUNTIME
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标
为正式接口启用自持 Redis 结果缓存，降低重复调用对源接口/数据库的压力。

## 前置条件
1. 已在「数据库实例」页创建 **redis 类型**实例（enabled 时 instanceId 必须是 redis 数据源）。
2. 接口为非流式（流式响应跳过缓存，前端配置卡对流式接口禁用）。

## 操作步骤
1. 详情页缓存配置卡填写：Redis 数据源实例、Key 规则、过期时间。**未验证**
2. 保存 `PUT /api/official-apis/{id}/cache-config`（body 为缓存配置对象或 `{redisConfig:…}`；null/空=关闭）。**未验证**
3. 生效范围：**全部来源类型可用**（mock/db-api/forward/api-client）——V18 迁移后 Redis 缓存仅本模块持有（db_apis.redis_config 已删除）。**未验证**

## 完成结果
- /open 与 debug-run 调用按缓存规则命中：命中还原原始状态码/Content-Type；**仅缓存 2xx 响应**。
- 换实例/换 Key 规则保存时先清旧配置名下的缓存。

## 限制与注意事项
- 缓存清空触发点共三处（上架新版本/回退产生版本变化时按新旧快照清、缓存配置变更时清、下架删除时清）。
- TTL/Key 规则的业务默认值无材料依据，以下发配置为准。

## 异常处理与故障排查
- `400 请选择有效的 Redis 数据源`——instanceId 非 redis 类型或实例不可用。
- RedisConfigs.validate 校验失败 400——按文案补齐配置。

## 未验证或待业务确认事项
- 缓存命中/失效行为未运行验证（QA TC-OFFICIAL-16/17/18 覆盖）。

---

# 任务七：查看调用统计与追踪

- 关联功能 ID：F-OFFICIAL-CALL-LOGS、F-OFFICIAL-CALL-LOGS-STATS、F-OFFICIAL-LIVE-COUNTS、F-OFFICIAL-PROJECT-WINDOWS、F-OFFICIAL-QPS-PEAK-TREND、F-OFFICIAL-TREND、F-OFFICIAL-AI-DIAGNOSE
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证（追踪页属 RUN-WALK-01 走查范围外直达页，未单独截图验证）

## 目标
按时间/状态/接口/项目检索调用明细，查看汇总统计、实时窗口与趋势，并用 AI 诊断故障。

## 前置条件
1. ES 可用（`apiforge-official-calls` 索引；ES disabled 时停采停查）。
2. 有真实调用产生（/open 或 debug-run）。

## 操作步骤
1. 打开 `/official-trace`（侧边栏「运行与质量 → 调用追踪」）：两大 tab「调用统计」/「链路追踪」（后者分按时间 calls、按接口 apis）。**未验证**
2. 筛选：时间 1h/24h/7d/全部、状态 全部/成功/失败、接口（数据源 `GET /api/official-apis`）、项目（`GET /api/project-apps`）、关键词；分页 25/页；视图/页码落 URL 查询参数。**未验证**
3. 明细 `GET /api/official-call-logs`；汇总 `GET /api/official-call-logs/stats`；实时窗口 `GET /api/official-call-logs/live-counts`（分钟/小时窗优先进程内计数器，响应带 sources=live/es）；项目窗口 `GET /api/official-call-logs/project-windows`。**未验证**
4. 详情页图表：QPS 峰值趋势 `GET /api/official-call-logs/qps-peak-trend`、调用量趋势 `GET /api/official-call-logs/trend`（day/month/year）。**未验证**
5. AI 诊断（AiDiagnoseDialog）：aggregate 总体 / single 单次调用；时间窗 60/1440/10080 分钟（全部时间映射 30 天窗口并回落提示）；模型来自模型管理。**未验证**

## 完成结果
可回答「谁在调、调了多少、失败在哪、慢在哪」，并对失败调用给出 AI 诊断。

## 限制与注意事项
- 实时窗口数据双源：进程内计数器先于 ES 落库，服务重启后本地为 0 时保留 ES 值防清零。
- AI 诊断限流 30 次/分钟（RateLimitFilter）；未指定模型回退「模型管理」默认对话模型。
- 单接口视图钻取（按接口→全部调用）保留浏览器历史，返回键回到按接口视图。

## 异常处理与故障排查
- `404 项目应用不存在`——projectAppId 无效。
- AI 诊断报模型未配置——先到「模型管理」配置对话模型。
- 限流 429——AI 诊断超 30 次/分钟，稍后重试。

## 未验证或待业务确认事项
- 统计端点 counts/qps-series/qps-peaks/stats-by-api 无前端调用方（GAP-03）；/official-trace「按接口」视图实际端点两路证据冲突待核对。

---

# 附录：无 UI 能力（API 调用方 / 管理员）

## 对外调用 /open（F-OFFICIAL-OPEN-RUNTIME、F-OFFICIAL-OPEN-RUNTIME-RT）

- **URL/方法**：`ANY /open/<path>`（管理进程 8080 与独立运行时进程 8081 同一套执行链 `OfficialApiService#runtime`；8081 经 RuntimePathFilter 只放行 /open、/health）。
- **鉴权**（无会话体系，不走 SessionFilter）：
  - 项目应用永久密钥：项目已启用且绑定该接口（`ProjectAppService#gateOfficial`）；配额准入由 ProjectQuotaFilter 执行（shared rule see F-PROJAPP）。
  - 12h 临时密钥：`POST /api/runtime-keys` 签发（kind=official，固化 method+runtimePath）。
  - 内部令牌 `X-Api-Forge-Internal` 直接放行。
- **请求示例**（未验证）：
  ```
  curl -X POST http://<host>:8080/open/chat/completions \
    -H 'api-forge-key: <key>' -H 'Content-Type: application/json' \
    -d '{...}'
  ```
- **行为**：按生效版本快照 dispatch（api-client 源复用 forward 分支）；自持 Redis 缓存仅缓存 2xx、流式跳过；调用日志异步入 ES + 进程内实时计数（body/响应片段截断 4000，错误信息脱敏）。
- **错误响应**（源码原文，`OfficialApiService.java` L197/L201/L444/L456/L463）：
  - `401 {"error":"缺少 api-forge-key"}`
  - `401 {"error":"api-forge-key 无效或已过期"}`
  - `404 {"error":"No matching official API found"}`
  - `404 {"error":"正式接口已下架","path":"..."}`（停用/删除后）
  - `404 {"error":"正式接口暂无生效版本","path":"..."}`
- 鉴权先于路由匹配：无 key 访问任意 /open 路径（含不存在路径）均先 401（RUN-GATE-01 运行观察）。

## 运行时进程健康检查（F-OFFICIAL-HEALTH）

- `GET /health`（8081，公开白名单）→ `{status:"ok", service:"apiforge-runtime"}`。
- 独立进程 OfficialRuntimeApplication（profile=runtime，端口 `${RUNTIME_PORT:8081}`）排除全部管理端点与会话；启动方式待核对（R-2）。

## 管理端点无前端调用方（GAP-03）

- `GET /api/official-call-logs/counts`（F-OFFICIAL-CALL-LOGS-COUNTS）、`/qps-series`（F-OFFICIAL-CALL-LOGS-QPS-SERIES）、`/qps-peaks`（F-OFFICIAL-QPS-PEAKS）、`/stats/by-api`（F-OFFICIAL-CALL-LOGS-STATS-BY-API）、`DELETE /api/official-apis/{id}/versions/{versionId}`（F-OFFICIAL-VERSION-DELETE）：后端已实现、前端未检索到调用，属预留/纯后端能力，调用方式同上表端点（管理会话）。
- 启停（F-OFFICIAL-TOGGLE）、详情（F-OFFICIAL-GET）、下架删除（F-OFFICIAL-DELETE）经列表页/详情页 UI 操作，端点分别为 `POST /api/official-apis/{id}/toggle`、`GET /api/official-apis/{id}`、`DELETE /api/official-apis/{id}`。
