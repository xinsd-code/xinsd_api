# 管理 API v1

平台根地址加 `/api/agent/v1/`。请求为 JSON，使用 Bearer 管理令牌。本文的 kind 可为 datasources、mocks、clients、db-apis、forwards。列举和引用要求对应资源范围。创建要求 write，数据库源创建还需 trial，立即开放运行时路由还需 publish。试运行编排需要其目标资源的 trial 权限。

| 请求 | 请求体与返回值 |
|---|---|
| GET kind | 返回当前工作区的 id、name 列表 |
| POST kind | 传配置和 Idempotency-Key，返回 201 与资源 id、state。重复同一请求返回原结果，换配置复用键返回 409 |
| GET datasources/{id}/schema | 返回可用 collections，要求 trial |
| POST kind/trial | 返回 state=tested 与 result。数据库验连查看 ok；HTTP 检查 status 与 data；SQL 查看 rows 和 columns |
| POST kind/{id}/publish | clients、db-apis、forwards 支持，返回 id、version、published。编排发布后立即切换到该版本 |

- 数据源传 name、type、connectionUri、username、password。MySQL 使用 jdbc:mysql://host:port/db，PostgreSQL 使用 pgsql 与 jdbc:postgresql://host:port/db。验连 trial 传 {"config":配置}。
- Mock 传 name、method、path、responseStatus、responseBody，可附 requestHeaders、requestParams、requestBody 和 enabled。responseBody 为字符串。trial 传 id、method、path，可附 headers、runParams 和 body。禁用的 Mock 也能用匹配器预览。
- HTTP 接入传 name、url、method，可附 requestHeaders、requestParams、requestBody。头和参数形如 [{"key":"Authorization","value":{"$env":"UPSTREAM_AUTH"}}]。平台内 Mock 使用 mockId 代替 url、method，仅支持启用的静态路径。trial 传 id 和 runParams，会上网访问。
- DB API 传 name、method、path、databaseInstanceId、sqlTemplate，SQL 参数写成 {{customer_id}}，customParams 声明类型，paramBindings 绑定变量。trial 传 config、runParams。
- 编排传 name、method、path、targetType、targetId、orchestration。targetType 取 mock、api-client 或 db-api。fetch 引用相同三类目标，最多两个 fetch。join 按 leftKey/rightKey 匹配 left/right 两个数组，右侧首行匹配写入 as 字段，缺失为 null。output 按 fields 的键与引用路径逐行投影，mode 取 replace 或 merge。trial 传 config、runParams。
- v1 编排使用当前有效目标配置。固定版本、快照注入、自由 HTTP 节点与 Redis 缓存配置不在该入口的配置范围内。
- 失败返回 HTTP 状态及 code、field、error。401 检查令牌，403 核对资源和动作范围，409 核对路径及幂等键，422 核对样例匹配条件。数据源创建失败时没有可复用的资源 ID。

在 Skill 目录运行：
```sh
python3 scripts/agent.py GET datasources
python3 scripts/agent.py POST clients --key inventory-client-1 --json client.json
```

完整订单样例见 orders.py。为其设置 ORDER_DB_URI、ORDER_DB_USER、ORDER_DB_PASSWORD、ORDER_RUN_ID（新任务使用唯一的字母数字前缀，重试沿用）和可选 ORDER_CUSTOMER_ID。测试库需提供 orders(order_id,customer_id) 和与样例客户匹配的订单。运行 python3 references/orders.py 会创建五类资源。
