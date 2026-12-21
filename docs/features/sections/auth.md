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
