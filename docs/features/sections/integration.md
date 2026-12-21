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
