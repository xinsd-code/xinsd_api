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
