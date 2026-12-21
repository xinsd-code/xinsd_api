# API 编排使用手册（/api-forward）

> 基线：2026-11-07（本工作区无 git，操作步骤以源码定位）。
> 关联功能 ID：F-FWD-LIST / CREATE / GET / UPDATE / DELETE / VERSIONS / PUBLISH-VERSION / VERSION-GET / ACTIVATE-VERSION / RESTORE-VERSION / VERSION-DELETE / EXECUTE / ORCHESTRATE / AI-CHAT / RUNTIME（详见 `docs/features/fact-forward.yaml`）。
> 适用角色：平台使用者（当前部署无角色区分，登录模式由访问口令决定）。
> 验证状态：页面入口经 RUN-WALK-01 走查（`docs/evidence/shots-20261107/04-api-forward.png`）；文中其余操作步骤为**未验证**（依据源码路径整理，执行前请按测试环境演练）。

---

## 任务 1：创建转发配置（三步：定义入参 → 绑定目标 → 高级编排）

- 关联功能 ID：F-FWD-LIST、F-FWD-CREATE
- 关联页面：`/api-forward`（列表页含「三步完成：定义入参→绑定目标→高级编排」引导，已走查截图 `docs/evidence/shots-20261107/04-api-forward.png`）
- 验证状态：入口已验证；表单字段与保存行为**未验证**

### 目标
创建一个虚拟接口：定义自己的路径与入参，绑定一个已存在的 Mock / API 接入（api-client）/ DB API 作为目标，可选叠加编排节点。

### 前置条件
1. 已登录管理平台（或部署为免口令模式自动建立会话）。
2. 至少存在一个可用目标：Mock 接口（`/` 页）、API 接入（`/api-client` 页）或 DB API（`/db-api` 页）。

### 操作步骤
1. 进入 **API 编排**（`/api-forward`），点击新建。
2. **第一步 · 定义入参**：填写名称、请求方法（GET/POST/PUT/DELETE）、接口路径（如 `/products/list`），按需定义自定义入参（customParams）。
3. **第二步 · 绑定目标**：
   - 目标类型选 **Mock 接口 / API 接入 / DB API**，下拉加载对应列表；流式 Mock 不会出现在下拉中（页面提示「流式接口暂不支持接入编排」）。
   - API 接入 / DB API 目标可选**固定版本**（不选则跟随最新已发布版本）。
   - 配置参数绑定：接口入参绑定（调用方参数映射到目标）或固定静态值；目标为 POST JSON 时可将入参写入请求体字段。
4. **第三步 · 高级编排**（可选）：见任务 2。
5. 保存。

### 完成结果
列表出现新条目，状态为「草稿」（未发布编排版本）。此时运行时（`/api-forward/<path>`）按**实时配置**执行。

### 限制与注意事项
- 路径全局唯一，重复保存报 400「接口路径 /api-forward<后缀> 已存在（<已有名称>），请修改后重试」。
- 必填项缺失报 400「Missing required fields」（name/path/method/targetType/targetId）。
- 一个编排最多 **2 个** fetch（数据源转发）节点，超限报 400「数据源转发节点最多支持 2 个」（保存与执行双侧校验）。
- 流式 Mock 禁止作为主目标与 fetch 目标（保存期即拦截，报 400「流式接口暂不支持接入 API 编排（<接口名>）」）。
- method 后端仅校验非空，请勿在 API 直调时写入 GET/POST/PUT/DELETE 以外的方法值。

### 异常处理与故障排查
| 现象 | 处理 |
| --- | --- |
| 400「Missing required fields」 | 补齐 name/path/method/targetType/targetId |
| 400「接口路径 … 已存在」 | 换路径；比较时会忽略手写 `/api-forward`、`/forward` 前缀 |
| 400「数据源转发节点最多支持 2 个」 | 删除多余的 fetch 节点 |
| 400「流式接口暂不支持接入 API 编排（…）」 | 换非流式 Mock 目标 |
| 400「请选择有效的 Redis 数据源」/「转发节点结果缓存：…」 | 缓存实例必须是 Redis 类型数据库实例 |

---

## 任务 2：编辑编排节点（含 fetch 节点调试预览）

- 关联功能 ID：F-FWD-ORCHESTRATE、F-FWD-EXECUTE
- 关联页面：`/api-forward?edit=<id>` 编排画布（OrchestrationEditor）
- 验证状态：**未验证**

### 目标
在目标返回结果之上叠加数据处理流水线，并用单节点调试确认每一步输出。

### 前置条件
已按任务 1 创建编排并保存；画布内可先「试运行」拿到样本数据。

### 节点类型（仅 5 种；join/output 已下线）
| 节点 | 用途 | 要点 |
| --- | --- | --- |
| filter 数据筛选 | 保留/排除字段 | 支持嵌套路径（如 `data[].id`） |
| map 字段映射 | 重命名/路径映射 | 重命名后，后续节点需使用新路径 |
| compute 字段新增 | 模板表达式计算新字段 | `{{field}}` 引用字段、`{{$param.key}}` 引用入参，支持四则运算 |
| sort 排序限制 | 数组排序 + 数量限制 | 指定数组路径、排序字段、方向与限制数 |
| fetch 数据源转发 | 并行取数再合并 | 上限 2 个；数据源可选 自由 HTTP / Mock / API 接入 / DB API |

### 操作步骤
1. 编辑视图进入编排画布，点击「添加节点」选择类型并配置（节点 order 越小越先执行）。
2. **fetch 节点附加能力**：数据源为 Mock / API 接入时，可附**请求头与请求体**——值支持 `{{上游字段}}`、`{{$param.入参}}`、`{{$source.变量}}` 模板，渲染后并入外呼请求（同名字段覆盖目标原值）；DB API 数据源走 SQL 变量，无头/体概念。
3. fetch 节点可单独配置 Redis 结果缓存（数据源实例 + Key 规则 + 过期时间；Key 规则支持 `{{param}}`/JSONPath 拼接；仅缓存 2xx 结果）。
4. **调试预览**：选中节点后单节点调试（TrialDrawer）——`single` 只跑该节点、`upto` 跑到该节点为止，TraceTimeline 展示链路；节点不存在报 404「Node <nodeId> not found」。
5. 保存（更新会清掉该转发名下旧缓存，避免 TTL 内「改了不生效」）。

### 完成结果
编排 JSON 保存在主表。**注意：编排内容需「发布版本」后才对运行时生效**（见任务 3）。

### 异常处理与故障排查
| 现象 | 处理 |
| --- | --- |
| 400「不支持的数据源类型」/「转发节点未选择目标接口」 | fetch 节点选择合法数据源并选定目标 |
| 404「Node … not found」 | 调试目标节点 ID 已变（删改过），重新选择 |
| 节点执行后数据不符预期 | 用单节点调试逐节点查看中间输出；检查 map 重命名后的路径、数组嵌套语法 |

---

## 任务 3：发布版本与生效指针

- 关联功能 ID：F-FWD-PUBLISH-VERSION、F-FWD-VERSIONS、F-FWD-VERSION-GET、F-FWD-ACTIVATE-VERSION、F-FWD-RESTORE-VERSION、F-FWD-VERSION-DELETE
- 关联页面：`/api-forward` 版本面板（VersionHistoryPanel）
- 验证状态：**未验证**

### 目标
把已保存的编排设置快照为版本并让运行时按快照执行；用生效指针在版本间切换。

### 操作步骤
1. 保存编排后点击版本面板「发布」，可填备注（comment）。**发布即生效**：指针推进到新版本。
2. 重复发布会报 400「编排设置与最新版本 vN 完全相同，未生成新版本」——注意这与正式接口上架不同（正式接口内容相同是静默不生成新版本，不报错）。
3. 版本面板可查看版本列表（含 latest 最新 / active 生效标记）、版本详情与 diff。列表查询可带 `orchestrationOnly=true` 折叠编排内容无变化的版本（生效版本始终保留）。
4. **切换生效版本（activate）**：把生效指针指到任意历史版本，只动指针、编辑区不动；即使用户继续编辑主表，运行时仍按指针版本快照执行。
5. **还原（restore）**：把历史版本写回编辑区（生效指针不动），需手动保存并再次发布才会生效。
6. 删除历史版本：生效版本不可删（400「生效版本不能删除；请先切换到其他版本再删除」）；被编排目标/fetch 节点/定时任务固定引用的版本同样拒绝删除。

### 快照口径与生效指针规则（重要）
- 版本快照只含**编排设置**：目标（targetType/targetId/targetVersion）、参数绑定、编排节点、Redis 缓存配置；**不含**接口定义（method/path/customParams）。
- 运行时按指针解析：指针 **0**（从未发布）= 按实时配置执行；指针 **>0** = 指针版本编排设置覆盖实时行，但 **method/path/customParams 恒取实时行**（改路径立即生效，不受快照影响）。

### 异常处理与故障排查
| 现象 | 处理 |
| --- | --- |
| 400「编排设置与最新版本 vN 完全相同，未生成新版本」 | 改动编排设置后再发布；或直接使用现有版本 |
| 运行时 400「编排生效版本 vN 不存在」 | 指针版本已被删除（异常状态），重新发布或 activate 到存在的版本 |
| 改了接口路径/方法但运行时没变 | 确认保存；method/path 恒取实时行，编排设置变化需发布才生效 |

---

## 任务 4：运行调试与对外调用

- 关联功能 ID：F-FWD-EXECUTE、F-FWD-RUNTIME
- 关联页面：`/api-forward` 运行调试面板
- 验证状态：**未验证**（运行时密钥文案依据 RUN-GATE-01 在 /open 前缀的观察推断，/api-forward 前缀未单独观察）

### 目标
保存前试跑编排；对外发布临时密钥供 12 小时内调用。

### 操作步骤
1. **平台内试运行**：运行调试面板填入 runParams 执行（`POST /api/forwards/execute`）。结果为执行信封，**信封里的 `data` 才是调用方收到的内容**；TraceTimeline 可查各节点链路。
2. 调试执行与线上缓存隔离：调试请求的缓存作用域被改写为 `preview:{id}`，不会读写运行时缓存，也不会污染线上结果。
3. **对外调用**：列表「复制 cURL」会经 `POST /api/runtime-keys` 签发 12 小时临时密钥（kind=forward，只对该接口的 method+路径有效），命令形如：

```bash
curl "http://<host>:3000/api-forward/<path>?<参数>" \
  -H "api-forge-key: <签发密钥>"
```

4. 密钥过期（12h）后重新复制 cURL 签发即可。

### 限制与注意事项
- `/api-forward` 运行时**只认 12h 临时密钥**；项目应用的永久密钥不适用（与 `/open` 正式接口不同）。
- 运行时受全局出站限流约束（按来源 IP 600 次/分钟）；无项目级配额。
- 未匹配到任何编排时返回 404 `{"error":"No matching API Forward found","path":…,"method":…}`。
- 无密钥/密钥无效时被网关拦截（401「缺少 api-forge-key」/「api-forge-key 无效或已过期」——同一过滤器在 /open 前缀已观察，/api-forward 前缀文案未单独验证）。

### 异常处理与故障排查
| 现象 | 处理 |
| --- | --- |
| 401「缺少 api-forge-key」 | 用「复制 cURL」签发并在请求头携带密钥 |
| 404「No matching API Forward found」 | 检查 method 与路径是否匹配（路径比较忽略手写前缀） |
| 命中缓存结果未变化 | 更新/发布/切换版本都会清缓存；若仍命中，确认 fetch 节点缓存 Key 规则是否过宽 |
| 试运行结果与对外调用不一致 | 确认是否已发布版本（对外按指针快照执行，试运行按编辑区实时配置） |

---

## 任务 5：AI 生成编排

- 关联功能 ID：F-FWD-AI-CHAT、F-FWD-ORCHESTRATE
- 关联页面：`/api-forward` 编排画布 ChatBubble
- 验证状态：**未验证**

### 目标
用自然语言让 AI 生成或修复编排节点 JSON（生成模式 / 体检修复模式）。

### 前置条件
1. 已在 **模型管理**（`/model-management`）配置至少一个对话模型来源（shared rule：see F-AIMODEL）。
2. 建议先完成一次试运行，让 AI 拿到样本输出（sampleOutput）上下文。

### 操作步骤
1. 打开编排画布右上角 **AI Chat**，选择模型。
2. 用自然语言描述需求，例如：
   - 「只保留 data 数组中的 id、name、price 字段」
   - 「把 price 重命名为 amount，再计算 discountPrice = amount * 0.9」
   - 「按 discountPrice 降序取前 10 条」
3. AI 返回 `{message, config}`，配置自动应用到画布；可再用单节点调试验证（任务 2）。
4. 画布体检报错时，可用「修复体检报错」模式让 AI 以最小改动修复。

### 限制与注意事项
- AI 端点限流 **30 次/分钟**（与其他 AI 能力共享口径）。
- 模型 profile 缺失会明确报错；prompt 模板为 `orchestration-ai-chat.md` + 当前配置/样本输出等动态上下文。
- AI 生成的编排 JSON 最终以画布校验 + 保存期校验为准（fetch 上限、流式拦截等同样生效）。

### 异常处理与故障排查
| 现象 | 处理 |
| --- | --- |
| 提示模型未配置/不可用 | 前往 `/model-management` 配置对话模型 |
| 429 限流 | 等待窗口重置后重试 |
| AI 生成的节点保存被拦 | 按保存期校验文案调整（多为 fetch 超 2 个或引用流式 Mock） |

---

## 未验证或待业务确认事项

1. 本手册全部操作步骤除列表页入口截图外均为**未验证**（源码路径整理，未在运行环境逐步执行）。
2. fetch 节点「自由 HTTP」数据源（直连外网取数，SSRF 守卫内）是否为正式对外口径待业务确认。
3. `/api-forward` 前缀的网关密钥错误文案是否与 /open 前缀观察到的「缺少 api-forge-key」「api-forge-key 无效或已过期」完全一致，待运行核对。
4. `/api-forward` 运行时是否应纳入项目应用密钥/配额体系（当前仅 12h 临时密钥 + 全局限流），待业务确认。
