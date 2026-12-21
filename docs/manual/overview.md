# APIForge 平台总览

> 基线：2026-11-07（无 git）。本分册为全局导航与生命周期总览；各模块操作细节见对应分册。
> 验证状态：导航结构与页面渲染经 2026-11-07 本机走查验证（截图 `docs/evidence/shots-20261107/`）；标注「待确认」处见 `docs/gaps.md`。

## 1. 平台是什么

APIForge（API Forge · 研发工作台）是一个 API 全生命周期开发平台：把 Mock 接口、外部 API 接入、数据库查询（DB API）、编排转发开发成接口，统一发布版本后上架为**正式接口**对外服务，并提供调用追踪、自动化测试、定时任务等运行保障能力。

## 2. 导航地图（已验证）

左侧导航分五组（菜单定版顺序）：

| 分组 | 入口 | 路由 | 分册 |
| --- | --- | --- | --- |
| 接口开发 | Mock 接口 | `/` | mock.md |
| | API 接入 | `/api-client` | integration.md |
| | DB API | `/db-api` | dbapi.md |
| | API 编排 | `/api-forward` | forward.md |
| 数据服务 | 自然语言取数 | `/nl2data` | data-service.md |
| | 查询模板与指标 | `/query-library` | data-service.md |
| 发布管理 | 正式接口 | `/official-api` | official.md |
| | 项目应用 | `/project-apps` | app-ops.md |
| 运行与质量 | 自动化测试 | `/test-center` | app-ops.md |
| | 调用追踪 | `/official-trace` | app-ops.md |
| | 定时任务 | `/scheduled-tasks` | ops.md |
| 资源配置 | 数据库实例 | `/database-instances` | data-service.md |
| | 模型管理 | `/model-management` | integration.md |

无侧边栏入口的 3 个页面（从列表/详情页进入）：

- `/db-api-editor/[id]` — DB API 的 SQL/命令编辑页（库表浏览、AI 生成 SQL、运行预览）
- `/official-api/[id]` — 正式接口详情（接口配置/运行调试/接口文档/历史版本 四 tab）
- `/database-instances/metrics` — 实例语义配置（字段语义/角色/NER 开关）

## 3. 接口生命周期

```
开发：Mock 接口 / API 接入 / DB API / API 编排（四来源，均可独立调试）
  ↓ 发布版本（内容快照，正式接口上架要求源有已发布版本※）
上架：正式接口（按版本快照对外服务，自持 Redis 缓存）
  ↓ 分组与绑定
消费：项目应用（api-forge-key + 配额）→ /open/** 网关；运行时数据面 /mock /db-api /api-forward/**（临时密钥 12h 或内部令牌）
  ↓
保障：调用追踪（ES 调用日志）· 自动化测试 · 定时任务（接口轮询/数据同步）
```

※ 仅 db-api / forward / api-client 三类来源要求「源有已发布版本」；Mock 来源上架时冻结实时配置并快照分组变量（后端证据，backend-findings-A）。

## 4. 全局约定（当前部署实况）

| 约定 | 现状 | 依据 |
| --- | --- | --- |
| 认证 | 管理面 `/api/**` 会话 Cookie（24h）；本机部署为**登录未启用模式**（任意口令均建立会话，RUN-AUTH-01）；配置口令后 401 出登录页，失败 5 次锁 15 分钟 | backend-findings-A 认证总览 |
| 角色 | **无角色体系**（单管理员口径，待业务确认 BIZ-02） | frontend/backend 探索 |
| 限流 | 运行时前缀 600/min、AI 端点 30/min（按对端地址） | backend-findings-A |
| 运行时鉴权 | `/mock` `/db-api` `/api-forward` 只认 12h 临时密钥；`/open` 认项目应用永久密钥；进程内部走 `X-Api-Forge-Internal` 令牌 | backend-findings-A |
| 错误脱敏 | 运行时前缀的上游/非法参数错误统一替换为「请求无法完成」，其余异常固定 500 | backend-findings-A/B |
| 运行时进程 | 正式接口另有独立运行时进程（8081，OfficialRuntimeController），与 8081 管理面隔离 | backend-findings-A（启动方式待核对 R-2） |

## 5. 3 分钟上手路径（未验证，供引导）

1. 打开 `/`（Mock 接口）→「新建接口」→ 填名称/路径/方法/响应 → 保存。
2. 列表行「复制命令行调用（cURL）」→ 直接获得带临时密钥的可执行 cURL。
3. 到 `/official-api` 点「上架接口」→ 选 Mock 来源 → 生成对外稳定入口。
4. 到 `/official-trace` 查看调用记录与链路。

（该路径覆盖创建→调用→上架→追踪主干；步骤细节与边界见各分册，未逐项运行验证。）

## 6. 术语表

| 术语 | 含义 |
| --- | --- |
| 正式接口（official） | 从四类来源上架、按版本快照对外提供稳定服务的接口 |
| api-forge-key | 调用运行时/开放接口的密钥：12h 临时密钥（管理页签发）或项目应用永久密钥 |
| 项目应用 | 面向调用方的授权单元：绑定 /open 接口 + QPS/日额度/并发配额 |
| 版本快照 | 发布时冻结的接口配置；运行时按「指定版本→快照 / null→最新已发布 / 无版本→实时配置」解析 |
| 编排（API 转发） | 把入站请求映射到现有端点并加节点式处理逻辑（filter/map/compute/sort/fetch） |
| 调用追踪 | 基于 ES 调用日志的明细/统计/链路视图，含 AI 诊断 |
