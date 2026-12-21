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
