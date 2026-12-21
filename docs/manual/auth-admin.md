# 全局认证与网关管理手册（管理员）

> 面向部署/运维管理员：会话与登录、部署安全兜底、试运行代理、临时运行密钥、限流与配额。
> 基线：2026-11-07（无 git，证据以「文件路径 + symbol」定位）。
> **验证状态：全部步骤「未验证」**（本簇无专门页面截图与端到端操作记录）；已运行观察处引用 `docs/evidence/runtime-observations.md` 的 RUN-* 条目。

---

# 任务一：会话初始化与口令登录（含 APP_ADMIN_PASSWORD 配置与失败锁定）

- 关联功能 ID：F-AUTH-INIT / F-AUTH-LOGIN / F-AUTH-THROTTLE / F-AUTH-EXPIRE
- 适用角色：部署/运维管理员；平台使用者（登录）
- 基线：2026-11-07
- 验证状态：未验证（免口令模式行为经 RUN-AUTH-01 观察通过）

## 目标
配置平台访问口令、完成首次登录，并理解登录未启用（免口令）模式与失败锁定的行为边界。

## 前置条件
- backend 已启动（管理进程 8080）；环境变量可通过启动命令或 `backend/src/main/resources/application.yml` 配置。
- 口令配置键：环境变量 `APP_ADMIN_PASSWORD`（映射 `app.auth.password`，application.yml:43-45）。

## 准备数据
- 一个访问口令字符串（建议高强度随机值）。

## 操作步骤
1. 配置口令：启动时设置 `APP_ADMIN_PASSWORD=<口令>`。留空 = 登录未启用（免口令模式），此时管理端口强制只监听 127.0.0.1（见任务二）。〔未验证〕
2. 打开平台任意页面。前端全局守卫 `AuthInit.tsx` 首屏调用 `GET /api/auth/init`：已配口令且未登录时返回 401，自动展示口令登录页；未配口令时自动建立匿名会话。〔未验证〕
3. 在登录页输入口令，前端 `POST /api/auth/login`（body `{"password":"…"}`）。成功后写入会话 Cookie `xinsd-api-session`（HttpOnly、SameSite=Lax，TTL 24h）。〔未验证〕
4. 若连续失败 5 次，该来源地址锁定 15 分钟，期间返回 429「尝试次数过多，请稍后再试」；登录成功后自动清除失败记录。〔未验证；锁定参数见 `backend/src/main/java/com/xinsd/apiforge/module/auth/LoginThrottle.java` MAX_FAILURES=5 / LOCK_MILLIS=15min〕

## 完成结果
- 登录成功：可访问全部 `/api/**` 管理接口与页面；会话 24h 内有效。
- 未配置口令（免口令模式，RUN-AUTH-01 已观察）：`POST /api/auth/login` 任意 body 均返回 `200 {"sessionInitialized":true,"message":"登录未启用"}` 并下发会话 Cookie。

## 限制与注意事项
- 免口令模式下**任意口令也能建立会话**（RUN-AUTH-01 观察），生产部署必须评估是否启用口令（BIZ-01 待确认）。
- 失败锁定状态存于进程内存：进程重启即清零；多实例部署不共享（F-AUTH-THROTTLE gaps）。
- 会话过期后业务接口统一返回 `401 {"error":"未登录或会话已过期，请先访问 /api/auth/init 初始化会话"}`，前端自动切回登录页。

## 异常处理与故障排查
- 429「尝试次数过多，请稍后再试」：等待 15 分钟自动解锁，或重启管理进程（注意重启即清零所有锁定，属于应急手段而非常规操作）。
- 401「未登录」：口令模式未登录，重新走 init/login。
- 200「登录未启用」但预期应为口令模式：检查 `APP_ADMIN_PASSWORD` 是否真正注入启动进程。

## 未验证或待业务确认事项
- 生产环境是否启用口令（BIZ-01，待确认）。
- 上述步骤 1~4 均未做端到端运行验证。

---

# 任务二：部署安全兜底——未配置口令时的回环绑定

- 关联功能 ID：F-AUTH-BINDGUARD
- 适用角色：部署/运维管理员
- 基线：2026-11-07
- 验证状态：未验证（依据为源码 `config/AdminBindGuard.java` 静态证据）

## 目标
理解并正确配置管理端口的监听地址，避免免口令部署意外对外暴露。

## 前置条件
- 管理进程（`spring.application.name=apiforge-backend`）；正式运行时进程（8081）不走此限制。

## 操作步骤
1. 不设置 `APP_ADMIN_PASSWORD`、不设置 `server.address` 启动：管理端口自动只监听 `127.0.0.1`，启动日志输出 WARN「未配置 APP_ADMIN_PASSWORD，管理端口只监听 127.0.0.1」。〔未验证〕
2. 不设置口令但需要监听回环地址：显式配置 `server.address=127.0.0.1`（或 `localhost` / `::1`），可正常启动。〔未验证〕
3. 需要监听非回环地址（如 0.0.0.0）：**必须先设置 `APP_ADMIN_PASSWORD`**，否则启动直接失败，报 `IllegalStateException: 未配置 APP_ADMIN_PASSWORD，拒绝监听 <address>。请设置口令，或只绑定 127.0.0.1 / ::1`。〔未验证〕

## 完成结果
免口令部署仅本机可访问；配口令后允许对外监听。

## 限制与注意事项
- 该兜底仅作用于管理进程；正式接口运行时进程（`/open`）按自身配置独立暴露。
- 回环判定包含 `localhost`（大小写不敏感）与 `InetAddress.isLoopbackAddress`。

## 异常处理与故障排查
- 启动失败提示拒绝监听：要么补配口令，要么把 `server.address` 改回回环地址。

## 未验证或待业务确认事项
- 三种分支均未运行验证，以源码 `AdminBindGuard#decide` 为准。

---

# 任务三：试运行代理的使用与边界（免 key 原理、SSRF 防护）

- 关联功能 ID：F-PROXY-TRIAL
- 适用角色：平台使用者（Mock/API 接入调试）；管理员（安全审计）
- 基线：2026-11-07
- 验证状态：未验证

## 目标
使用平台内试运行代理调试接口，理解「免 api-forge-key」的两种原理与出站安全边界。

## 前置条件
- 已持有管理会话（代理要求会话，不要求 api-forge-key）。

## 操作步骤
1. 在 Mock 页「运行调试」或 API 接入页调试器发起请求，前端调用 `POST /api/proxy`，body `{url, method, headers, requestBody}`。〔未验证〕
2. 读取响应信封 `{statusCode, headers, data, elapsedMs}`。〔未验证〕

## 完成结果
调试请求经平台统一出站，返回状态码/响应头/响应体/耗时。

## 限制与注意事项
- **免 key 原理一（平台运行时目标）**：目标为本平台运行时前缀（`/mock`、`/db-api`、`/api-forward`、`/open`）时，后端改写到 `publicBaseUrl` 并注入内部令牌头 `X-Api-Forge-Internal`，`ApiForgeKeyFilter` 见该头直接放行。
- **免 key 原理二（同主机目标）**：目标与请求 Host 同主机时改写为 `localhost`，命中 loopback 白名单走 `sendToSelf` 免 key。
- **SSRF 防护**：私网/内网地址默认拦截（`APP_SSRF_ALLOW_PRIVATE` 默认 false）；拦截原因包含 host:port，不包含路径与查询（防凭据泄露）。
- 重定向最多 3 次；响应体上限 2MB；发送异常包装为 `{error, status:500, elapsedMs}`，不会抛 500。
- **提示口径修正**：前端提示「只放行平台自身 /mock 地址与公网地址」不完整，后端实际放行范围见上（含 /db-api、/api-forward、/open 与同主机改写），以本文为准。
- 平台对任意公网地址开放（无目标白名单，仅私网拦截），是否符合安全预期待业务确认。

## 异常处理与故障排查
- 400「url and method are required」：补齐 url/method。
- SSRF 拦截：目标为私网地址被拒；如确需访问私网，由管理员评估 `APP_SSRF_ALLOW_PRIVATE=true`（有安全风险）。

## 未验证或待业务确认事项
- 全部操作步骤未运行验证；SSRF 拦截错误文案原文未逐字核对（待核对）。

---

# 任务四：临时运行密钥（复制 cURL）的签发与使用

- 关联功能 ID：F-RKEY-ISSUE
- 适用角色：平台使用者；外部调用方（拿到 cURL 命令者）
- 基线：2026-11-07
- 验证状态：未验证（伪造 key 拦截文案经 RUN-GATE-01 观察通过）

## 目标
通过「复制 cURL」获得带 12 小时临时 api-forge-key 的可执行命令，理解其有效期与适用前缀。

## 前置条件
- 已持有管理会话；目标接口已存在（mock / db-api / forward / official）。

## 操作步骤
1. 在列表/详情点击「复制 cURL」。前端 `POST /api/runtime-keys`，body `{kind, apiId}`；kind 取值 `mock` / `db-api` / `forward` / `official`。〔未验证〕
2. 粘贴生成的 cURL 命令到终端执行，请求头携带 `api-forge-key`。〔未验证〕

## 完成结果
- 密钥有效期 12 小时，token 为 32 字节 hex 随机数；签发时顺带清理全表过期 key。
- cURL 命令直接可执行：/mock、/db-api、/api-forward 校验 method+路径须与签发记录匹配；/open（official）按去前缀 runtimePath 校验。

## 限制与注意事项
- kind 白名单仅 4 种，**不支持 api-client**（后端 400「kind 必须是 mock、db-api、forward 或 official」；前端 curl.ts 同为 4 种）。
- 密钥只能用于运行时前缀，不能访问 `/api/**` 管理接口。
- 无独立吊销接口：过期或下次签发时全表清理；如需提前失效，当前只能等待 12h TTL（待业务确认是否满足运维要求）。

## 异常处理与故障排查
- 401「缺少 api-forge-key」：请求未携带 key（RUN-GATE-01 已观察 /open 前缀）。
- 401「api-forge-key 无效或已过期」：key 错误、伪造或过期（RUN-GATE-01 已观察文案；HTTP 状态码未运行记录，待回填）。
- 400/404 签发报错：核对 kind 与 apiId。

## 未验证或待业务确认事项
- 步骤 1~2 未端到端验证；12h TTL 与无吊销是否为定版口径待确认。

---

# 任务五：限流与配额总览

- 关联功能 ID：F-AUTH-CHAIN（配额规则归属 F-PROJAPP 分册）
- 适用角色：部署/运维管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标
掌握平台两级限流与项目配额的触发条件与处置方式。

## 操作步骤（均为查阅/配置，无页面操作）
1. 运行时限流：运行时前缀（/mock /db-api /api-forward /open）按 TCP 对端 **600 次/分钟**（`APP_RATELIMIT_RUNTIME_PER_MINUTE` 可调）；超限返回 429「请求过于频繁，请稍后再试」。〔未验证〕
2. AI 限流：AI 端点（`/api/forwards/ai-chat`、`/api/official-call-logs/ai-diagnose`）**30 次/分钟**。〔未验证〕
3. 项目配额：`/open` 请求在密钥鉴权通过后，按项目应用绑定的并发/QPS/日额度准入，超限 429 并带 `Retry-After`；配额字段与编辑入口详见项目应用分册（F-PROJAPP）。〔未验证〕
4. 配额服务异常时返回 503「配额服务不可用」。〔未验证〕

## 限制与注意事项
- 限流按来源地址（TCP 对端）计数，进程内存实现；共享出口 IP（如办公网）会共享限额。
- 登录失败锁定（5 次/15 分钟）独立于上述限流，见任务一。

## 异常处理与故障排查
- 429 运行时限流：降低调用频率或调大 `APP_RATELIMIT_RUNTIME_PER_MINUTE`。
- 429 + Retry-After：项目日额度/QPS 超限，按 Retry-After 等待或调整项目应用配额。

## 未验证或待业务确认事项
- 全部数值未运行验证；限流数值（600/30）是否为业务定版参数待确认。
