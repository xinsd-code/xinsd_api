# 数据服务使用手册（任务导向）

> 面向研发/管理员。覆盖三个模块：数据库实例（`/database-instances`）、查询模板与指标（`/query-library`）、自然语言取数（`/nl2data`）。
> 基线：2026-11-07（无 git，证据以文件路径 + symbol 定位）。
> 验证口径：仅三个模块的「列表/工作台页浏览」经 2026-11-07 本机走查验证（截图 `docs/evidence/shots-20261107/05-nl2data.png`、`06-query-library.png`、`12-database-instances.png`）；其余操作步骤均标注**未验证**。错误文案来自后端源码证据（`backend/src/main/java/com/xinsd/apiforge/module/databaseinstance/DatabaseInstanceService.java`、`module/queryasset/QueryAssetService.java`、`module/nl2data/Nl2DataService.java`、`integration/ExternalDatabaseClient.java`、`integration/SqlSupport.java` 等），非运行复现。

---

# 任务一：新增并验证数据库实例

- 关联功能 ID：F-DBINST-CREATE、F-DBINST-VALIDATE、F-DBINST-LIST
- 适用角色：研发/管理员（当前系统无角色区分，仅需持有访问会话）
- 基线：2026-11-07
- 验证状态：未验证（列表页浏览已验证，其余步骤未验证）

## 目标

登记一个 MySQL / PostgreSQL / MongoDB / Redis 实例并确认连通，供 DB API、查询模板、NL2Data、定时任务等消费。

## 前置条件

1. 可访问 `/database-instances`（侧边栏「资源配置 → 数据库实例」）。
2. 目标库网络可达；SQL 库（mysql/pgsql）需知道账号密码，mongo 账号口令内嵌在 URI 中（系统对 mongo 自动置空独立账号字段），Redis 可无口令。

## 准备数据

| 项 | 说明 | 约束 |
| --- | --- | --- |
| 名称 | 实例展示名 | 必填 |
| 类型 | mysql / pgsql / mongo / redis | 其他值会被后端按 mysql 处理（待业务确认是否应报错） |
| 连接地址 | mysql：`jdbc:mysql://host:port/db`；pgsql：`jdbc:postgresql://host:port/db`；mongo：`mongodb://` 或 `mongodb+srv://` | SQL 库须含 host、port、database；前缀不符会被拒 |
| 用户名/密码 | SQL 库必填用户名；mongo 置空；Redis 可空 | 加密落库，详情页回显掩码 |

## 操作步骤

1. 打开 `/database-instances`，确认类型统计与「新增 → 验证 → 浏览 → 查询」引导正常渲染。（已验证，截图 `docs/evidence/shots-20261107/12-database-instances.png`）
2. 点击「新增」，选择类型并填写连接地址与凭据。**未验证**
3. 点击「测试连接」（`POST /api/database-instances/validate`），等待验证三态（success/error）反馈。**未验证**
4. 保存（`POST /api/database-instances`）：创建时后端会再次做连接探测，通过后写入（201）。**未验证**

## 完成结果

- 实例出现在列表卡片；详情页 password/connectionUri 为掩码回显。
- 凭据加密落库；后续更新时掩码/空值表示沿用原值，不会被当作真实密码写入。

## 限制与注意事项

- 创建即探测：地址不可达/凭据错误时保存直接失败（400），不会留下半成品实例；失败的连接池由后端按实例 id 清理。
- Mongo 不使用独立 username/password 字段（自动置空），凭据写在连接 URI 内。
- 类型不在 mysql/pgsql/mongo/redis 内会被静默按 mysql 处理，建议只从下拉选择。

## 异常处理与故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 400「请输入实例名称」/「请输入连接地址」 | 必填缺失 | 补齐 |
| 400「SQL 数据库用户名不能为空」 | mysql/pgsql 缺用户名 | 填写用户名 |
| 400「连接地址格式不正确，应以 jdbc:mysql:// 开头」（pgsql/mongo 同构文案） | URI 前缀不符 | 按类型修正前缀 |
| 400「连接地址中缺少 host、port 或 database 信息」 | SQL 库 URI 不完整 | 补全 host:port/database |
| 400 连接探测失败（message 为底层异常脱敏） | 网络不可达/凭据错误 | 核对地址与凭据后重试 |
| 401「未登录或会话已过期，请先访问 /api/auth/init 初始化会话」 | 会话失效 | 刷新页面重建会话 |

## 未验证或待业务确认事项

- 除步骤 1（列表页浏览）外，全部操作步骤未运行验证。
- 非法实例类型静默回退 mysql 的行为是否应改为报错，待业务确认。

---

# 任务二：浏览结构与开放表管理

- 关联功能 ID：F-DBINST-SCHEMA、F-DBINST-PREVIEW、F-DBINST-ENABLED-TABLES、F-DBINST-QUERY
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标

浏览实例的表/字段或 Key 结构，预览数据，配置开放表白名单，并用只读直查做临时验证。

## 前置条件

已完成任务一（实例可用）。跨工作空间访问该实例会得到 403「Forbidden」。

## 准备数据

- 目标表名清单（准备纳入白名单的表）。
- 可选：一条只读验证 SQL（如 `SELECT 1`）。

## 操作步骤

1. 在实例详情打开「结构浏览」：MySQL/PostgreSQL 展示表/列/类型/主键/注释，Mongo 为采样推断，Redis 为 SCAN 枚举。**未验证**
2. 点击表/Key 预览数据（SQL 预览为 `SELECT * FROM <表> LIMIT 50`）。**未验证**
3. 在「开放表」编辑器勾选允许访问的表并保存（`PUT /api/database-instances/{id}/enabled-tables`）；从空名单到非空有确认弹窗提示访问范围收窄。**未验证**
4. 在 SQL 直查框执行只读验证查询（`POST /api/database-instances/{id}/query`）。**未验证**

## 完成结果

- Schema 树与预览数据可见；开放表保存后，后续三类执行链路立即收窄：
  ① DB API / 编辑器调试 / 查询模板执行等 SQL 查询；② 定时任务等 upsert 写入；③ NL2Data 喂给 AI 的 Schema。命中外表的报错为「表 <表名> 未在该数据库实例中开放；请在数据库实例的结构浏览中激活后再使用」。

## 限制与注意事项

- 空白名单 = 不限制；配置后立即生效（只改开放表不触发连接校验）。
- **已知边界（GAP-10，待业务确认）**：结构浏览的预览与 SQL/命令直查对 Redis/Mongo 不受开放表白名单约束；SQL 预览的表名也仅做标识符合法性校验，可预览白名单外表。开放表的约束目标是「执行漏斗」（DB API、upsert、NL2Data），结构浏览属配置入口。
- 直查仅允许单条只读 SQL（SELECT/SHOW/DESCRIBE/DESC/EXPLAIN/WITH 开头），且对注释拆词（如 `IN/**/TO`）做了还原校验；Mongo 拒绝 `$out/$merge/$where/$function/$accumulator`；Redis 仅放行 25 个只读命令白名单。

## 异常处理与故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 400「缺少要预览的表名或 Key 名」 | 预览请求缺 name | 指定表名/Key 名 |
| 400「请输入 SQL 语句」 | 直查内容为空 | 输入 SQL |
| 400「当前仅允许执行单条只读 SQL 语句」 | 含多条语句（分号分隔） | 拆成单条执行 |
| 400「当前仅允许执行只读 SQL 查询」 | 写语句/黑名单关键字（含注释拆词绕过） | 改为只读查询 |
| 400「表 X 未在该数据库实例中开放；请在数据库实例的结构浏览中激活后再使用」 | 开放表白名单命中 | 在结构浏览中把该表加入开放表 |
| 403「Forbidden」 | 实例不属于当前会话 workspace | 使用本工作空间实例 |

## 未验证或待业务确认事项

- 本任务全部步骤未运行验证。
- preview/直查是否应纳入白名单过滤（当前豁免），待业务确认（GAP-10）。

---

# 任务三：语义配置

- 关联功能 ID：F-DBINST-SEMANTIC-GET、F-DBINST-SEMANTIC-GEN、F-DBINST-SEMANTIC-PUT、F-DBINST-MAPPINGS-GET、F-DBINST-MAPPINGS-PUT
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证

## 目标

为字段配置业务语义（指标名/描述/别名/角色/口径/NER 开关），让 NL2Data 的 NER 阶段与 DB API 编辑器字段提示能理解业务含义。

## 前置条件

- 已完成任务一；实例有可浏览的表。
- AI 生成草稿需要模型管理（`/model-management`）中已有可用的 chat 模型。

## 准备数据

- 字段业务含义清单（每个字段的指标名、别名、语义角色 metric/dimension/time/identifier/attribute、计算口径、是否参与 NER）。

## 操作步骤

1. 从实例详情深链进入语义配置页 `/database-instances/metrics`（无侧边栏入口），选择实例与表。**未验证**
2. （可选）选择 AI 模型后点击「刷新语义模型」生成草稿（`POST .../semantic-model`，persist:false，不落库；无模型时按 schema 重新生成）。**未验证**
3. 逐字段编辑语义：metricName / description / aliases / semanticRole / calcMode / enableForNer。**未验证**
4. 保存（`PUT .../semantic-model`，成功提示「语义配置已保存」；后端同时回写指标映射）。**未验证**

## 完成结果

- 语义模型落库（source=manual）；NL2Data NER 候选（enableForNer 字段，相关度排序，≤24 条）、DB API 编辑器字段 Hover、实例详情字段语义展示同步生效。
- 未手工保存前读取语义模型会返回由 schema + 指标映射推导的快照。

## 限制与注意事项

- 指标映射与语义模型双写一致：保存语义会回写 metricMappings；直接保存指标映射也会刷新语义快照。
- Redis 实例不支持指标映射（保存会报 400「Redis 实例不支持指标映射」）。
- NER 候选截断上限当前代码为 24 条；历史文档（feature-guide §5）写 16 条，口径不一致，配置过多 enableForNer 字段可能被截断，建议优先保证高频字段。

## 异常处理与故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 400「当前实例没有可生成语义的表」 | 实例无表类集合 | 先建表或换实例 |
| 404「选中的表不存在」 | collection 参数指向已不存在的表 | 重新选择表 |
| 400「语义模型格式不正确。」 | 语义模型结构不合法 | 修正结构后重试 |
| 400「Redis 实例不支持指标映射」 | 对 Redis 实例保存指标映射 | 换 SQL 实例 |

## 未验证或待业务确认事项

- 本任务全部步骤未运行验证。
- NER 候选上限口径（代码 24 vs 文档 16）待核对；AI 草稿质量要求无业务依据。

---

# 任务四：创建查询模板并验证发布为 DB API

- 关联功能 ID：F-QUERY-CREATE、F-QUERY-VERIFY、F-QUERY-EXECUTE、F-QUERY-PUBLISH、F-QUERY-UPDATE、F-QUERY-DELETE
- 适用角色：研发/管理员
- 基线：2026-11-07
- 验证状态：未验证（列表页浏览已验证，其余步骤未验证）

## 目标

把一条只读 SQL 模板（含参数与可选业务口径）保存为查询资产，用真实样例验证通过后一键发布为 DB API 并产生版本。

## 前置条件

1. 已有 mysql/pgsql 实例（查询模板数据源仅支持这两种，且需当前会话对该实例有访问权限）。
2. SQL 为只读且使用 `{{变量}}` 占位。

## 准备数据

| 项 | 说明 | 约束 |
| --- | --- | --- |
| 名称 | 1~255 字符 | 必填 |
| 类型 | 查询模板 query / 指标服务 metric | metric 需值列/单位/业务口径，维度为结果列名 |
| SQL 模板 | 只读，`{{var}}` 参数化 | 参数定义须与变量一一对应 |
| 参数 | key `[A-Za-z_][A-Za-z0-9_]*`，类型 string/integer/number/boolean | ≤100 个，不重复 |
| 验证样例 | 参数 JSON 对象 + 断言 JSON 数组（复用自动化测试中心断言格式） | ≥1 个、≤20 个，全部通过才能发布 |

## 操作步骤

1. 打开 `/query-library`（侧边栏「数据服务 → 查询模板与指标」），确认类型 tab、验证/发布状态列渲染正常。（已验证，截图 `docs/evidence/shots-20261107/06-query-library.png`）
2. 点击「新建资产」，填写名称、选择 mysql/pgsql 数据源、编写只读 SQL 与参数定义；metric 类型补齐值列/单位/口径/维度。**未验证**
3. （可选）「试运行」用临时参数执行（`POST /{id}/execute`），核对 `{columns,rows,summary}` 结果。**未验证**
4. 配置至少一个验证样例（参数 + 断言，如 `{"target":"body","path":"/rows/0/total","operator":"equals","expected":42}`）。**未验证**
5. 点击「保存并验证」（`POST /{id}/verify`）：全部样例实际执行，查看断言预期/实际值与错误。**未验证**
6. 全部通过后「发布」（`POST /{id}/publish`）：填写接口路径（以 `/` 开头）、方法、分组；首次或勾选 newCopy 创建新 DB API，否则更新已发布接口；结果返回 `{apiId,version,versionSaved,url}`，可跳转 `/db-api?edit=<id>`。**未验证**

## 完成结果

- 资产列表显示「已验证 + 已发布」状态，并展示关联 DB API 的 path/method。
- 已发布接口的调用密钥、版本、运行时协议复用 DB API 既有能力（版本解析规则 shared rule：see F-DBAPI-RUNTIME）；重复发布相同配置不重复增加版本（versionSaved=false）。

## 限制与注意事项

- **验证是发布硬闸**：任何修改都会清除验证状态（verified_config 清空），修改后必须重新验证才能发布；硬闸文案「模板尚未验证，或修改后需要重新验证」（409）。
- 验证与试运行都走只读 + 开放表白名单漏斗；并发修改保护：验证提交时模板已变更会得到 409「验证期间模板已修改，请重新验证」。
- **删除模板保留已发布接口**（GAP-12）：删除资产不会下线 DB API，但资产与接口的关联（published_api_id）随之丢失；此后再发布会创建新的 DB API 副本。下线服务请到 DB API 页操作。

## 异常处理与故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 400「名称须为 1～255 个字符」/「请选择查询模板或指标服务」/「请选择数据源」 | 基本校验 | 补齐 |
| 400「SQL 模板支持 MySQL 和 PostgreSQL」 | 数据源类型不符 | 换 mysql/pgsql 实例 |
| 400「参数定义须与 SQL 中的 {{变量}} 一一对应」 | 参数与变量不一致 | 对齐参数定义与模板 |
| 400「请填写指标值列、单位和业务口径」/「维度须为结果列名」 | metric 字段缺失/非法 | 补齐且确认维度是 SQL 结果列 |
| 400「发布前请至少配置一个验证样例」 | 无样例 | 至少配 1 个样例 |
| 400「指标值列或维度不在 SQL 结果列中」 | metric 校验失败（验证阶段） | 调整 SQL 输出列或 metric 定义 |
| 409「模板尚未验证，或修改后需要重新验证」 | 发布硬闸（未验证或 config 与验证快照不一致） | 重新「保存并验证」后再发布 |
| 409「验证期间模板已修改，请重新验证」 | 验证期间模板被并发修改 | 重新验证 |

## 未验证或待业务确认事项

- 除步骤 1（列表页浏览）外，全部操作步骤未运行验证。
- 发布时接口路径冲突的具体行为（是否复用 DB API 路径唯一校验）未在证据中确认，待核对；重复发布不增版本是否符合业务预期待确认。

---

# 任务五：NL2Data 取数（选数据源模型 → 发问 → 校验结果 → 存模板）

- 关联功能 ID：F-NL2D-CHAT、F-NL2D-EXECUTE、F-NL2D-HISTORY、F-NL2D-HISTORY-CREATE、F-NL2D-HISTORY-DEL
- 适用角色：研发/管理员/业务分析（无角色区分）
- 基线：2026-11-07
- 验证状态：未验证（工作台页浏览已验证，取数链路未执行）

## 目标

用自然语言向已配置的数据源提问，AI 两阶段（NER → SQL）生成并执行只读查询，人工校验结果后把 SQL 存为查询模板。

## 前置条件

1. `/model-management` 中已有可用 chat 模型。
2. 数据源为 mysql/pgsql/mongo 实例（Redis 不支持）。
3. （可选但推荐）已完成任务三的语义配置，并给关键字段打开 enableForNer——NER 候选只来自这些字段。

## 准备数据

- 一个业务问句（如「上个月各渠道订单金额」）。
- 需要校验结果的预期值（人工判断）。

## 操作步骤

1. 打开 `/nl2data`，确认数据源/模型双选择器与历史面板渲染正常。（已验证，截图 `docs/evidence/shots-20261107/05-nl2data.png`）
2. 选择数据源与模型。**未验证**
3. 输入问题发送（`POST /api/nl2data`）：AI 先做 NER 实体识别，再生成 SQL 并执行；对话区展示 SQL、摘要、行数、追问建议；「两阶段上下文」面板可查看 NER 与查询生成的完整 Prompt。**未验证**
4. 校验结果：在 SQL 编辑区检查生成的 SQL（确认只读、表范围正确），必要时修改后点「重新执行」（`POST /api/nl2data/execute`）。**未验证**
5. 满意后点击「保存为模板」（`POST /api/query-library`，kind:query，携带问句/SQL/数据源/变量；仅 MySQL/PostgreSQL 数据源可选）：后续按任务四完成验证与发布。**未验证**
6. 会话历史：取数成功后自动保存快照（trigger:ai；手动执行为 manual）；历史面板可回填、删除。**未验证**

## 完成结果

- 得到经人工校验的查询结果与 SQL；模板进入查询库（未验证状态，需按任务四验证发布）。
- 历史快照含完整结果（columns/rows），可在历史面板回看。

## 限制与注意事项

- Guardrail（仅 mysql/pgsql）：SQL 含注释（`--`、`/*`）或 8 类写关键字（insert/update/delete/drop/alter/truncate/create/grant/revoke）都会被拒，文案「当前回合未通过 Guardrail Agent 校验：…」。
- 配置了开放表白名单后，AI 看不见白名单外表（Schema 先过滤再进 Prompt）；执行同样只读 + 白名单拦截，结果预览上限 200 行。
- 单轮链路：SQL 执行报错不会自动回灌 LLM 自纠，需人工改 SQL 后重跑。
- 历史全库共享（无 workspace/用户隔离，GAP-11），且快照全量落库无上限；勿把含敏感数据的问答当作私密内容。
- 结果导出 CSV 带公式注入防护；同一 SQL 重复保存不建新历史条目（前端去重）。

## 异常处理与故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 400「请先在模型管理中配置并选择可用模型。」 | 未选模型 | 到 /model-management 配置并选择 |
| 400「请先选择数据源。」 | 未选数据源 | 选择实例 |
| 400「NL2DATA 暂时仅支持 MySQL、PostgreSQL 和 MongoDB 数据源。」 | 选了 Redis 等不支持类型 | 换 mysql/pgsql/mongo |
| 400「AI 没有返回可用的 SQL」 | LLM 输出解析不到 SQL | 换模型/改写问句重试 |
| 400「当前回合未通过 Guardrail Agent 校验：SQL 不能包含注释。」/「…SQL 包含危险关键字。」 | SQL 触发 Guardrail | 手动去掉注释/写语句后重跑 |
| 400「表 X 未在该数据库实例中开放；请在数据库实例的结构浏览中激活后再使用」 | 执行命中白名单外表 | 到实例结构浏览开放该表 |
| 400「历史记录参数不完整。」/ 404「会话历史不存在。」 | 历史保存/删除参数问题 | 重新发起取数后再保存 |

## 未验证或待业务确认事项

- 除步骤 1（工作台页浏览）外，全部步骤未运行验证。
- 执行错误不回灌 LLM 自纠是否符合预期（nl2data-improvement-plan 中的多轮自愈设想是否落地），待核对；历史是否应按 workspace/用户隔离待确认。
