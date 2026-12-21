# API Forge — 技术文档

> 本文档面向开发者，系统描述平台的整体架构、核心模块实现细节、API 接口规范与数据模型设计。

---

## 目录

1. [整体架构](#1-整体架构)
2. [技术栈与依赖](#2-技术栈与依赖)
3. [项目结构](#3-项目结构)
4. [API 高级编排 — 技术实现](#4-api-高级编排--技术实现)
   - [编排引擎架构](#41-编排引擎架构)
   - [路径解析系统](#42-路径解析系统)
   - [节点类型与配置](#43-节点类型与配置)
   - [表达式系统](#44-表达式系统)
   - [调试支持](#45-调试支持)
   - [AI Chat 编排助手](#46-ai-chat-编排助手)
   - [运行时分发与集成](#47-运行时分发与集成)
5. [NL2DATA — 技术实现](#5-nl2data--技术实现)
   - [两阶段执行流程](#52-两阶段执行流程)
   - [Fallback 规则引擎](#53-fallback-规则引擎)
   - [多智能体编排器](#61-多智能体编排器)
   - [Workspace 上下文](#62-workspace-上下文)
   - [模型网关](#63-模型网关)
   - [五个 Agent 详解](#64-五个-agent-实现)
   - [只读执行网关（Guardrail）](#guardrail-agent)
   - [知识记忆系统](#65-知识记忆系统)
   - [Catalog 与 Semantic 快照](#66-catalog-与-semantic-快照)
   - [Fallback 规则引擎](#67-fallback-规则引擎)
   - [GEPA 离线评估](#68-gepa-离线评估)
7. [语义配置体系](#7-语义配置体系)
8. [API 接口规范](#8-api-接口规范)
9. [数据模型与存储](#9-数据模型与存储)
10. [安全机制](#10-安全机制)
11. [性能优化](#11-性能优化)
12. [部署架构](#12-部署架构)
13. [扩展指南](#13-扩展指南)

---

## 1. 整体架构

### 1.1 系统架构图

```
Browser
   │
   ▼
Next.js（frontend/，页面）
   │  rewrite /api /mock /db-api /api-forward
   ▼
Spring Boot（backend/，Java 17）
   ├─ /api/*        管理接口
   ├─ /mock/**      Mock 运行时
   ├─ /api-forward/**  API 编排运行时（与管理页同前缀）
   └─ /db-api/**       DB API 运行时（与管理页同前缀）
   │
   ├── MySQL ai_agent     平台元数据
   ├── 外部数据源          MySQL / PostgreSQL / MongoDB / Redis
   └── AI 模型             OpenAI Compatible
```

### 1.2 请求处理流

```
HTTP Request
     │
     ├─ Next 页面路由（/api-forward、/nl2data、...）
     │     → 返回管理台页面
     │
     └─ /api、/mock、/db-api、/api-forward
           → 反代到 Java
           → Controller 校验会话后交给 Service
```

---

## 2. 技术栈与依赖

| 层次 | 技术 | 版本 | 说明 |
|------|------|------|------|
| 运行时 | Node.js | ≥20 <21 | 需通过 `.nvmrc` 锁版本 |
| 框架 | Next.js | 16 | App Router 模式 |
| UI 框架 | React | 19 | Server Components + Client Components |
| 语言 | TypeScript | 5 | 严格类型，全栈统一 |
| 代码编辑 | Monaco Editor | — | SQL / JSON 高亮编辑 |
| 样式 | CSS Modules | — | + CSS Variables 设计系统 |
| 元数据 | MySQL 8 | — | Flyway + MyBatis，库名 ai_agent |
| 路由匹配 | path-to-regexp | — | 动态路径参数匹配 |
| 缓存 | ioredis | — | 可选，Redis 结果缓存 |
| AI 通信 | fetch (native) | — | OpenAI Compatible API |

---

## 3. 项目结构

```
frontend/                         # Next.js 管理台
├── src/app/                      # 页面：mock、api-client、api-forward、db-api、nl2data、database-instances、model-management
├── src/components/               # 编辑器与编排组件
├── src/lib/                      # 前端类型、无副作用校验、黄金测试对照实现
└── tests/golden-engine.test.ts
backend/                          # Spring Boot
├── src/main/java/com/xinsd/apiforge/
│   ├── module/                   # auth、mock、apiclient、group、forward、dbapi、databaseinstance、aimodel、nl2data、proxy、health
│   ├── integration/              # 编排引擎、SQL、出站 HTTP、Redis 缓存、外部数据库
│   └── security/                 # 会话、加密、SSRF
└── src/main/resources/
    ├── db/migration/             # Flyway
    └── prompts/                  # nl2data、编排、DB API 的提示词
```

---

## 4. API 高级编排 — 技术实现

高级编排构建在 **API 转发** 之上，通过在转发链路结尾插入编排管道实现无侵入的数据变换。

配置持久化位置：`forwards` 表中的 `orchestration` JSON 字段（`OrchestrationConfig` 类型）。

```
请求进入 /api-forward/<path>
       │
       ▼
  路由匹配（path-to-regexp）
       │
       ▼
  参数绑定 & 变量替换
       │
       ▼
  HTTP 转发至目标接口
       │
       ▼
  获取响应数据
       │
       ▼ ← orchestration 字段存在时走编排管道
  [Orchestration Engine]
    filter → map → compute → sort（按 order 字段排序执行）
       │
       ▼
  返回处理后的数据
```

### 4.1 编排引擎架构

**核心文件**：`src/lib/orchestration-engine.ts`（744 行）

采用 **函数式管道（Pipeline）** 设计，每个节点是一个纯函数，接受当前数据并返回新数据：

```typescript
// 核心入口
function applyOrchestration(
  data: unknown,
  config: OrchestrationConfig,
  context?: Record<string, unknown>  // 接口入参，用于 $param 引用
): unknown {
  const sortedNodes = [...config.nodes].sort((a, b) => a.order - b.order);
  let result = data;
  for (const node of sortedNodes) {
    result = applyNode(result, node, context);
  }
  return result;
}
```

### 4.2 路径解析系统

引擎实现了完整的 JSON 路径解析。`parsePath()` 将路径字符串解析为 `PathSegment[]`，支持以下语法：

| 路径语法 | 说明 | 示例 | PathSegment |
|---------|------|------|-------------|
| `key` | 顶层字段 | `code` | `{ key: "code", index: null, wildcard: false }` |
| `a.b.c` | 嵌套路径 | `data.user.name` | 3 个普通 segment |
| `a[].b` | 数组通配符（操作所有元素） | `data[].price` | `{ key: "data", wildcard: true }` + `{ key: "price" }` |
| `a[0].b` | 数组指定下标 | `items[0].id` | `{ key: "items", index: 0, wildcard: false }` |

核心操作函数：

```typescript
getByPath(obj, path)     // 读取嵌套值，通配符展开为数组
setByPath(obj, path, v)  // 写入嵌套值，自动创建中间层
removeByPath(data, path) // 删除嵌套值
```

均支持通配符展开与深克隆。

### 4.3 节点类型与配置

#### `filter` — 字段筛选

```typescript
interface FilterNodeConfig {
  mode: 'include' | 'exclude';
  fields: string[];  // 路径列表，支持 data[].age 语法
}
```

**include 模式**：构建选择树（SelectionTree），递归遍历 JSON 结构，仅保留命中路径的值。

```typescript
// Selection Tree 算法
// 1. 将路径列表构建为树形结构
const tree = buildSelectionTree(["code", "data[].id", "data[].name"]);
// 生成：root → code(terminal) / data → __ALL__ → id(terminal) / name(terminal)

// 2. 递归遍历 JSON，仅保留命中节点的值
const result = includeBySelection(data, tree);
```

**exclude 模式**：调用 `removeByPath()` 逐条删除指定路径。

```json
// 示例：只保留 code 字段和 data 数组中的 id、name
{
  "mode": "include",
  "fields": ["code", "data[].id", "data[].name"]
}
```

#### `map` — 字段重命名

```typescript
interface MapNodeConfig {
  mappings: Array<{ from: string; to: string }>;
}
```

- **普通路径**：`getByPath` 读值，`setByPath` 写入新路径，`delete` 删除旧路径
- **数组项路径**（含 `[].`）：调用 `applyArrayItemMapping()`，逐元素操作，同时保留数组结构

**父子路径联动**：若先执行 `data → userlist` 的映射，后续针对 `userlist[].*` 的子级规则会优先从新路径读取，避免路径空间错位。

```json
// 示例：重命名数组内字段
{
  "mappings": [
    { "from": "data[].age", "to": "userAge" },
    { "from": "data[].price", "to": "amount" }
  ]
}
```

#### `compute` — 计算字段

```typescript
interface ComputeNodeConfig {
  computations: Array<{
    field: string;           // 目标路径，支持 data[].discountPrice
    expression?: string;     // 模板表达式，如 "{{amount}} * 0.9"
    sourceField?: string;    // 直接引用已有字段，如 "$param.taxRate"
  }>;
}
```

- `sourceField` 模式：直接从数据或入参中复制值
- `expression` 模式：通过 `safeEvaluate()` 处理模板表达式（见下节）

#### `sort` — 排序限制

```typescript
interface SortNodeConfig {
  arrayPath: string;    // 目标数组路径，如 "data"
  sortField: string;    // 排序字段
  order: 'asc' | 'desc';
  limit?: number;       // 结果数量限制
}
```

### 4.4 表达式系统

`safeEvaluate()` 支持两种引用语法：

**`{{field}}` — 引用数据字段**

```
"{{price}} * 0.9"      → 取 price 字段值，乘以 0.9
"{{a}} + {{b}}"        → 两字段相加
```

**`{{$param.key}}` — 引用接口入参**

```
"{{$param.taxRate}} * {{amount}}"  → 读取接口入参的 taxRate 字段
```

**执行流程**

1. 正则匹配所有 `{{...}}` 占位符
2. 逐个解析引用值（区分 `$param.` 前缀与数据字段）
3. 若表达式仅是单一 `{{ref}}`，直接返回原始值（保留数字类型）
4. 否则将数字替换为字面量，字符串加引号，交由 `Function("use strict; return (expr)")()` 计算
5. 仅允许数字、运算符、括号（`/^[\d\s+\-*/().,\"]+$/`），拒绝任意代码注入

### 4.5 调试支持

```typescript
function applyOrchestrationUpTo(
  data, config, nodeId, context
): { result: unknown; nodeResults: Record<string, unknown> }
```

可在任意节点中断，返回该节点前所有中间结果（深克隆），供前端工作台单步调试使用。

### 4.6 AI Chat 编排助手

- 入口：编排工作区右上角 AI Chat 按钮
- Prompt 模板：`src/prompts/orchestration-ai-chat.md`（独立维护，后端动态读取注入上下文）

**注入的上下文**

| 变量 | 内容 |
|------|------|
| `{{currentScheme}}` | 当前编排节点 JSON |
| `{{nodeFormats}}` | 各节点参数格式说明 |
| `{{apiOutput}}` | 接口响应数据样本 |
| `{{inspectionErrors}}` | 当前体检报错列表 |

**输出格式**

AI 直接输出新的 `OrchestrationConfig` JSON，前端接收后经过同一套规范化 + 体检流程，再渲染到画布。

**"只修复体检报错"模式**：将 `inspectionErrors` 作为最高优先级约束注入 Prompt，引导 AI 最小改动修复当前 schema 的错误，不产生多余变动。

### 4.7 运行时分发与集成

**分发器文件**：`src/app/[...path]/route.ts`

所有 Next.js 标准路由以外的路径会命中根级动态分发器：

```
/api-forward/* → API 编排运行时
/db-api/*      → DB API 运行时
```

支持自动解析：Path Params / Query String / `application/json` body / 表单参数。

**转发运行时文件**：`src/lib/api-forward-runtime.ts`

```typescript
async function executeApiForwardRuntime(requestUrl, forwardConfig, runParams) {
  // 1. 根据 targetType 获取目标接口（mock / api-client / db-api）
  // 2. 参数绑定与变量替换
  // 3. 执行 HTTP 转发
  // 4. 如有编排配置 → applyOrchestration(responseData, config, params)
  // 5. 如有 Redis 缓存配置 → writeRedisCacheValue()
  // 6. 返回处理后数据
}
```

---

## 5. NL2DATA — 技术实现

### 5.1 核心文件

**`src/lib/nl2data/executor.ts`**（1491 行）

NL2DATA 面向快速取数，使用两阶段链路（NER 识别 + SQL 生成），不维护 Workspace。包含执行器、NER 候选集构建和规则降级。

### 5.2 两阶段执行流程

```typescript
// 第一阶段：NER
async function runNerStage(question, schema, metricMappings, profile, endpoint) {
  // 1. buildKeywordSet() - 提取问句关键词
  // 2. buildNerCandidateBundle() - 构建 NER 候选集
  //    - 筛选 enableForNer 字段
  //    - 按关键词评分排序（字段名×2 + 指标名×2 + 别名×2 + 描述×1）
  //    - Hard Limit 截断（16 条）
  // 3. 构建 NER Prompt，注入候选集
  // 4. 调用 AI 模型
  // 5. sanitizeNerPayload() - 规范化输出
  // 失败时 → buildFallbackNerPayload()
}

// 第二阶段：SQL
async function runSqlStage(question, nerPayload, schema, metricMappings, profile, endpoint) {
  // 1. buildSchemaOverview() - 按关键词相关度构建聚焦 Schema 摘要
  //    - 表按评分取 Top 8
  //    - 每表字段按评分取 Top 10
  // 2. 构建 SQL Prompt，注入 NER 结果 + Schema 摘要
  // 3. 调用 AI 模型
  // 4. sanitizeAiPayload() - 提取 SQL + 规范化
  // 5. normalizeSqlForExecution() - SQL 格式规范化
  // 失败时 → buildFallbackSqlPayload()
}
```

### 5.3 Fallback 规则引擎

NL2DATA 内置了三级 Fallback 机制（当 AI 模型不可用时降级）：

#### NER Fallback

```typescript
function buildFallbackNerPayload(question, schema, metricMappings) {
  // 从问句提取关键词
  // 基于关键词评分匹配 schema 中的候选指标
  // 提取时间范围提示（正则匹配"近N天"模式）
  // 推断意图类型（对比/趋势/诊断/可视化/查询）
}
```

#### SQL Fallback

```typescript
function buildFallbackSqlPayload(question, engine, schema, metricMappings, nerPayload) {
  // 1. pickFallbackTable() - 评分选择最相关的表
  // 2. 识别聚合方式（count/sum/avg/max/min/value）
  // 3. pickBestColumn() - 自动选择维度列、指标列、时间列
  // 4. 构建带时间范围过滤的基础 SQL
  // 5. 支持 MySQL / PostgreSQL / MongoDB 三种引擎
}
```

#### MongoDB 特殊处理

```typescript
// MongoDB 使用 JSON 命令格式而非 SQL
// 支持 find / aggregate / count / distinct 操作
// 自动生成 pipeline 聚合查询
function buildFallbackSqlPayload(...) {
  if (engine === 'mongo') {
    // 构建 { collection, filter, pipeline, limit } 格式
    // 自动处理 $group / $match / $sort / $limit 阶段
  }
}
```

### 5.4 安全校验与 Trace

```typescript
void ensureNl2DataGuardrails(String sql) {
  // 1. 禁止注释（-- 和 /*）
  // 2. 禁止危险关键字（insert/update/delete/drop/alter/truncate/create/grant/revoke）
}
```

NL2DATA 自己记录两阶段执行结果：NER 映射和生成的 SQL。执行前用只读校验拦截注释和写操作。

```java
void ensureNl2DataGuardrails(String sql) {
  // 1. 禁止注释（-- 和 /*）
  // 2. 禁止危险关键字（insert/update/delete/drop/alter/truncate/create/grant/revoke）
}
```

## 7. 语义配置体系

语义配置是连接数据库 schema 与 AI 理解能力的核心桥梁。

**配置层次**

```
数据库实例
  └── 表（table）
        └── 字段（column）
              ├── metricName     → 业务指标名称（如"订单金额"）
              ├── description    → 字段语义描述
              ├── aliases        → 别名列表（用于 NER 匹配）
              ├── semanticRole   → metric / dimension / time / identifier / attribute
              ├── calcMode       → 计算口径说明
              └── enableForNer   → 是否纳入 NER 候选集
```

**消费链路**

| 消费方 | 使用内容 |
|--------|---------| 
| NL2DATA | NER 候选集、schema 摘要 |
| DB API SQL 编辑器 | 字段 Hover 提示 |
| 数据库实例详情页 | 字段语义显示 |

**派生机制**

保存语义配置后，系统自动调用 `getEffectiveDatabaseMetricMappings()` 生成 `DatabaseMetricViewMap`，这是所有消费链路统一读取的规范化数据结构，避免各模块直接依赖配置原始格式。

**数据流**

```
语义配置保存
  │
  └─ getEffectiveDatabaseMetricMappings()
       → DatabaseMetricViewMap（规范化映射）
       │
       ├─ NL2DATA → buildNerCandidateBundle() → NER 候选集
       │          → buildSchemaOverview() → Schema 摘要
       │
       └─ DB API → SQL 编辑器字段提示
```

---

## 8. API 接口规范

### 8.1 NL2DATA 执行

```
POST /api/nl2data/execute

Request Body:
{
  "messages": [
    { "role": "user", "content": "查看近7天各渠道订单金额" }
  ],
  "selectedModel": {
    "profileId": "profile_xxx",
    "modelId": "deepseek-chat"
  },
  "databaseInstanceId": "db_xxx"
}

Response Body:
{
  "outcome": "success",
  "reply": "...",
  "trace": [...],
  "artifacts": {
    "sql": "SELECT ...",
    "summary": "...",
    "columns": [...],
    "previewRows": [...]
  },
  "followUps": [...]
}
```

### 8.2 运行时接口

```bash
# API 转发（含编排处理）
GET/POST http://localhost:3000/api-forward/<path>?param=value

# DB API（SQL 执行）
GET/POST http://localhost:3000/query/<path>?param=value

# 健康检查
GET http://localhost:3000/api/health
```

---

## 9. 数据模型与存储

### 9.1 存储层

平台元数据在 MySQL `ai_agent`，由 Flyway 建表、MyBatis 读写。连接串、密码和模型 Token 以 `enc:` 前缀加密保存。

### 9.2 MySQL 关键表

| 表名 | 用途 | 关键字段 |
|------|------|---------|
| `mock_apis` | Mock 接口配置 | method, path, response_body, response_status |
| `api_clients` | API Client 配置 | method, url, request_headers, request_body |
| `api_forwards` | API 转发配置 | method, path, target_type, target_id, orchestration |
| `db_apis` | DB API 配置 | path, sql_template, database_instance_id, redis_config |
| `database_instances` | 数据库实例 | type, connection_uri, metric_mappings, semantic_model |
| `ai_model_profiles` | AI 模型来源 | base_url, auth_type, model_ids, auth_token |
| `nl2data_session_history` | NL2DATA 会话 | question, sql, prompt, datasource |
| `api_groups` | 接口分组 | name, variables |
| `sessions` | 登录会话 | user_id, workspace_id |

### 9.3 数据目录配置

```env
DATA_DIR=/var/lib/api-forge         # 数据根目录
SQLITE_DB_PATH=/path/to/custom.db   # 显式指定 SQLite 路径（可选）
```

---

## 10. 安全机制

### 10.1 SQL 注入防护

| 层次 | 机制 |
|------|------|
| 参数化查询 | 所有 SQL 执行使用 `executeParameterizedDatabaseQuery()`，通过占位符绑定参数 |
| 子查询包裹 | 外层 `SELECT * FROM (...) LIMIT N` 限制返回行数 |
| 只读校验 | 正则检查 SQL 必须以只读关键字开头 |
| 危险关键字 | 正则阻断 INSERT/UPDATE/DELETE/DROP/ALTER 等 |
| 注释阻断 | 阻断 `--` 和 `/* */` 注释（防注释注入） |

### 10.2 敏感数据保护

| 机制 | 说明 |
|------|------|
| 敏感字段检测 | 正则匹配 password/token/email/phone/身份证 等字段名 |
| 知识记忆标记 | 敏感字段自动标记为"边界知识"，提示 AI 回避 |
| Schema 合法性 | 查询计划中的所有表名/字段名必须在实际 schema 中存在 |

### 10.3 表达式引擎安全

编排引擎的 `safeEvaluate()` 使用严格的白名单校验：

```typescript
// 仅允许数字、运算符、括号
if (/^[\d\s+\-*/().,\"]+$/.test(processedExpr)) {
  return Function(`"use strict"; return (${processedExpr})`)();
}
```

---

## 11. 性能优化

### 11.1 Workspace 上下文缓存

基于 `workspaceId + databaseId + updatedAt` 构建缓存 Key，命中时跳过 schema 查询和 catalog/semantic 构建，减少每轮对话 100-500ms 的初始化开销。

### 11.2 Prompt 模板缓存

首次读取后缓存到内存 Map，避免重复磁盘 IO。

### 11.3 Prompt 自适应压缩

Query Agent 根据上下文长度自动降级压缩级别（`QUERY_PROMPT_CHAR_THRESHOLD = 14000`），在 standard → compact → minimal 间自动选择，减少 Token 消耗和模型延迟。

### 11.4 NER 候选集截断

Hard Limit 16 条（可调节到 8-32），按关键词评分排序后截取，确保高相关字段优先，避免 Prompt 过长导致的精度下降和延迟增加。

### 11.5 Schema 摘要聚焦

表按评分取 Top 8（可调节到 2-12），每表字段按评分取 Top 10。关键词匹配度越高、语义配置越完善的实体排名越高。

---

## 12. 部署架构

### 12.1 单机部署

```bash
# 构建
npm run build

# 启动
npm start
# 或
pm2 start ecosystem.config.js --only xinsd-api
```

### 12.2 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `NODE_ENV` | `development` | 运行环境 |
| `PORT` | `3000` | 服务端口 |
| `HOSTNAME` | `localhost` | 监听地址 |
| `DATA_DIR` | `./data` | 数据根目录 |
| `SQLITE_DB_PATH` | `<DATA_DIR>/mock-data.db` | SQLite 路径 |
| `REDIS_URL` | — | Redis 连接地址（可选） |
| `DB_HARNESS_EMPTY_RESULT_RETRY` | — | 空结果自动重试开关 |

### 12.3 健康检查

```bash
curl http://localhost:3000/api/health
```

---

## 13. 扩展指南

### 13.1 新增编排节点类型

1. 在 `src/lib/types.ts` 中添加新节点配置类型
2. 在 `src/lib/orchestration-engine.ts` 中：
   - 新增 `apply<NodeType>()` 函数
   - 在 `applyNode()` 的 switch 中添加分支
3. 更新 `src/prompts/orchestration-ai-chat.md` 的节点格式说明
4. 前端添加对应的节点配置 UI

### 13.2 新增数据库类型支持

1. 在 `src/lib/database-instances-server.ts` 中添加连接驱动
2. 仿照 MySQL/PG 实现 `getDatabaseSchema()` 和 `executeParameterizedDatabaseQuery()`
3. 在 Guardrail 中添加对应的只读校验规则
4. 在 Fallback 规则引擎中添加 SQL 方言生成

### 13.4 Prompt 模板编辑

所有 Prompt 模板位于 `src/prompts/` 目录，使用 Markdown 格式：

- `{{DYNAMIC_CONTEXT}}` — 必需的动态上下文占位符
- 修改模板后需重启服务（模板首次加载后会被缓存）
- 生产环境修改后需重新部署
