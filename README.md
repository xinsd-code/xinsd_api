# API Forge

> 面向研发与数据团队的前后端分离 API 研发辅助平台：Next.js 管理台 + Java 17 Spring Boot 后端，集 Mock 管理、接口转发、数据编排与自然语言取数于一体。

![Next.js](https://img.shields.io/badge/Next.js-16-black) ![React](https://img.shields.io/badge/React-19-blue) ![Java](https://img.shields.io/badge/Java-17-orange) ![Spring_Boot](https://img.shields.io/badge/Spring_Boot-3-6DB33F) ![MySQL](https://img.shields.io/badge/MySQL-8-4479A1)

---

## 模块概览

| 模块 | 功能定位 |
|------|---------|
| **Mock 接口工作台** | 快速创建本地联调接口，支持 RESTful 动态路径、流式响应、JSON Body 匹配 |
| **API 接入 (Client)** | 类 Postman 接口调试工具，内置代理解决跨域，支持 JSON Body 表单化编辑 |
| **API 转发 & 高级编排** | 虚拟接口层 + DAG 数据编排流水线，支持筛选 / 映射 / 计算 / 排序 / 多接口取数 / 关联 / 结果组装节点自由连线，fetch 节点级 Redis 缓存，AI Chat 驱动编排生成 |
| **DB API** | 将只读 SQL 封装为标准化接口，支持变量绑定与 Redis 缓存 |
| **NL2DATA** | 两阶段 NER + SQL 自然语言取数工作台，会话历史持久化，支持 MySQL / PostgreSQL / MongoDB |
| **数据同步任务** | 分页、增量检查点、运行批次、失败重跑与时间段补跑，复用 XXL-Job 和数据库/Redis 写入 |
| **查询模板与指标** | 保存业务 SQL、参数、问句与指标口径，验证样例后发布为 DB API |
| **接口契约与文档门户** | 生成或导入 OpenAPI 3.0 JSON，管理草稿与发布版本、比较差异，在门户浏览、导出和真实调试 |
| **数据库实例管理** | 统一管理 MySQL / PostgreSQL / Redis / MongoDB 实例，含语义配置、结构浏览与语义自动生成 |
| **自动化测试中心** | 从接口配置创建断言用例、异步批量执行、查看并导出持久化报告 |
| **应用级配额** | 项目与正式接口独立的 QPS/QPM、每日额度、流式并发及用量统计 |
| **模型管理** | 管理 OpenAI Compatible 模型来源，支持 Chat / Embedding 两类 |

---

## 核心能力

### 1. 🔀 数据高级编排（Advanced Orchestration）

在 **API 转发**基础上，内置可视化工作流编辑器（React Flow 拖拽画布），节点之间**自由连线组成 DAG**：支持分支、并行、汇聚，连线即数据流向，循环连线会被自动检测拦截；同层无依赖节点由引擎自动并行执行。

**七类处理节点**

| 节点类型 | 功能 | 典型用途 |
|---------|------|---------|
| `filter` | 字段筛选（include / exclude） | 裁剪不必要字段，精简响应体 |
| `map` | 字段重命名 / 路径映射 | 统一前后端字段命名规范 |
| `compute` | 模板表达式计算新增字段 | 生成折扣价、汇总指标等派生字段 |
| `sort` | 数组排序 + 结果限制 | 按指标取 TopN，控制返回数量 |
| `fetch` | 请求其他数据源写入 `$source` 变量 | 聚合 Mock / API 接入 / DB API / 自由 HTTP 多个接口 |
| `join` | 按关联字段左连接两个数组 | 跨接口数据按主键关联补全 |
| `output` | 结果组装（merge / replace） | 从 `$source` / 主流 / 入参自由拼装最终响应 |

**核心特性**

- **DAG 自由连线**：`__input__` / `__output__` 端点 + 任意节点多进多出，画布拖拽连线、一键美化分层布局
- **多 API 结果编排**：fetch 节点拉取多接口结果到 `$source` 变量域，join 关联、compute 引用、output 组装，最终输出自由可控
- **节点级接口缓存**：fetch 节点可开启 Redis 结果缓存，Key 规则支持 `{{字段}}` / `{{$param.入参}}` / `{{$source.变量.路径}}` 模板，命中缓存直接取数不再请求目标接口（仅缓存 2xx，试运行与线上 Key 空间隔离）
- **嵌套路径支持**：使用 `data[].age` 语法直接操作对象数组内的属性
- **表达式引擎**：`{{field}}` 引用数据字段，`{{$param.key}}` 引用接口入参，支持四则运算
- **父子联动**：`map` 节点重命名父路径后，后续子路径规则自动跟随新命名空间
- **AI Chat 驱动**：通过自然语言直接生成或修改整条编排链路；支持"专项修复体检报错"模式
- **单节点调试**：可对任意节点单独调试，实时查看中间输出状态
- **配置持久化**：保存后自动写入 `orchestration` 字段，运行时直接走 `/api-forward/...` 访问

**编排节点 JSON 示例**

```json
{
  "nodes": [
    {
      "id": "filter_1", "type": "filter", "order": 0,
      "config": { "mode": "include", "fields": ["code", "data[].id", "data[].name", "data[].price"] }
    },
    {
      "id": "map_1", "type": "map", "order": 1,
      "config": { "mappings": [{ "from": "data[].price", "to": "amount" }] }
    },
    {
      "id": "compute_1", "type": "compute", "order": 2,
      "config": { "computations": [{ "field": "data[].discountPrice", "expression": "{{amount}} * 0.9" }] }
    },
    {
      "id": "sort_1", "type": "sort", "order": 3,
      "config": { "arrayPath": "data", "sortField": "discountPrice", "order": "desc", "limit": 10 }
    }
  ]
}
```

---

### 2. 🗣 NL2DATA — 自然语言取数工作台

通过自然语言问句快速生成分析 SQL，并在同一页面完成执行、查看与历史管理。

**两阶段链路**

```
用户问句
  │
  ▼
[第一阶段：NER 名词识别]
  • 从语义配置中召回 NER 候选语料（去重 + 压缩 + TopN 限额）
  • AI 识别业务名词并映射到 table.column
  • 输出：matchedMetrics / normalizedTerms / timeHints
  │
  ▼
[第二阶段：SQL 生成]
  • 将 NER 结果注入 SQL Prompt 上下文
  • AI 生成参数化查询 SQL
  • 通过只读校验后执行（拒绝写操作 + 敏感字段阻断）
  │
  ▼
结果表格 + 会话历史持久化
```

**工作台功能**

- 并列布局：当前 SQL 编辑区 / 会话历史面板 / 数据结果表格
- 会话记录持久化到 MySQL，包含：用户问句 / SQL / 完整 Prompt
- 点击历史记录可查看完整上下文，并一键"同步 SQL"回填到编辑区
- 重新执行已有 SQL 不会产生重复历史条目
- MongoDB 以 JSON 命令方式执行，只读查询会自动归一化为可执行命令

---

## 其他功能模块

### DB API（SQL 接口化）
- 将常用只读 SQL 封装为可复用的标准接口（`/query/...`）
- 支持 `{{variable}}` SQL 变量占位符，自动识别并提供入参绑定面板
- 支持 Redis 结果缓存，缓存 Key 规则支持 `{{param}}` / JSONPath 动态拼接

### API 转发（Forwarding）
- 建立"虚拟路径"并映射至 Mock 或真实接口
- 参数绑定支持"接口入参绑定" / "固定静态值"两种模式
- 目标为 `POST application/json` 时，可直接将入参写入目标请求体字段
- Redis 结果缓存支持，默认关闭，按需开启

### 语义配置（Semantic Config）
- 图形化逐字段编辑：语义名称、描述、别名、语义角色（指标 / 维度 / 时间 / 标识符）、计算口径、NER 开关
- 保存后自动派生 NL2DATA / DB API / SQL 编辑器所需的字段映射
- 支持按库表结构与样本数据调用模型自动生成语义草稿，再人工微调保存

---

## 快速开始

### 环境要求
- Node.js `>=20 <21`
- Java 17+
- Maven 3.9+
- MySQL 8（本机 `localhost:3306/ai_agent`，用户 root）

### 安装 & 启动

```bash
# 1. Java 后端（默认连 localhost:3306/ai_agent 与本机 Redis）
cd backend
export APP_CRYPTO_KEY="$(openssl rand -base64 32)"   # 必填，至少 16 位随机密钥
# 未设置时 Java 管理端口和 Next 都只监听 127.0.0.1。要对其他地址提供服务，必须先设置口令
export APP_ADMIN_PASSWORD="your-strong-password"
# 可选：XXL-Job 定时任务（完整变量见 .env.example）
# export XXL_ADMIN_ADDRESSES="http://127.0.0.1:18080/xxl-job-admin"
mvn spring-boot:run

# 2. Next 管理台（同源 rewrite 到 Java :8080）
cd ../frontend
npm install
JAVA_BACKEND_URL=http://127.0.0.1:8080 npm run dev
# 访问 http://localhost:3000
```

### AI 模型配置

```bash
cp .env.example frontend/.env.local
```

启动后进入**模型管理**页，填写：
- 模型名称 + `Base URL`（兼容 OpenAI Chat Completions）
- 鉴权方式：Bearer Token / 自定义 Header
- 至少一个 `Model ID`（添加时实时校验可用性）

DeepSeek 示例：
```
Base URL: https://api.deepseek.com
Model ID: deepseek-chat
```

### 生产部署

```bash
cd frontend
npm run build
npm start
```

**环境变量（`.env.production`）**

```env
NODE_ENV=production
PORT=3000
# 未设置 APP_ADMIN_PASSWORD 时 Next 忽略这里，只监听 127.0.0.1
HOSTNAME=0.0.0.0
JAVA_BACKEND_URL=http://127.0.0.1:8080
MYSQL_URL=jdbc:mysql://localhost:3306/ai_agent?useTimezone=true&useUnicode=true&characterEncoding=utf8
MYSQL_USERNAME=root
MYSQL_PASSWORD=root
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
APP_CRYPTO_KEY=<openssl rand -base64 32 生成的随机密钥>
APP_ADMIN_PASSWORD=<强口令，公网部署必须>
```

**PM2 托管**

```bash
pm2 start frontend/ecosystem.config.js --only xinsd-api
```

**健康检查**

```bash
curl http://localhost:3000/api/health
```

> 详细部署步骤参见 [`docs/ops/deploy-production.md`](docs/ops/deploy-production.md)

---

## 访问路径速查

### 页面入口

| 页面 | 路径 |
|------|------|
| Mock 工作台 | `http://localhost:3000/` |
| API 接入 | `http://localhost:3000/api-client` |
| API 转发 & 编排 | `http://localhost:3000/api-forward` |
| DB API | `http://localhost:3000/db-api` |
| NL2DATA | `http://localhost:3000/nl2data` |
| 查询模板与指标 | `http://localhost:3000/query-library` |
| 接口契约 | `http://localhost:3000/api-contracts` |
| 文档门户 | `http://localhost:3000/api-portal` |
| 数据同步任务 | `http://localhost:3000/scheduled-tasks`，选择任务后打开「同步与补跑」 |
| 数据库实例指标看板 | `http://localhost:3000/database-instances/metrics` |
| 模型管理 | `http://localhost:3000/model-management` |
| 数据库实例 | `http://localhost:3000/database-instances` |

### 运行时接口

```bash
# 请求头 api-forge-key 从列表「复制 cURL」取得，12 小时内只允许访问签发时的那个接口
curl "http://localhost:3000/mock/<path>" -H "api-forge-key: <key>"
curl "http://localhost:3000/api-forward/<path>?param=value" -H "api-forge-key: <key>"
curl "http://localhost:3000/db-api/<path>?param=value" -H "api-forge-key: <key>"
```

开发时 Next 将上述路径以及 `/api/**` 代理到 Java（默认 `http://127.0.0.1:8080`）。详见 `backend/README.md` 与 `docs/ops/ops-java-backend.md`。

同步策略、失败重跑语义和查询服务发布流程见 [数据同步与查询服务](docs/modules/数据同步与查询服务.md)。

---

## 项目结构

```
frontend/src/app/        # Next CSR 管理台
frontend/src/lib/        # 纯前端类型与无副作用校验
backend/                 # Spring Boot 3
  src/main/java/com/xinsd/apiforge/
    module/              # Mock / Client / Forward / DB API / NL2DATA ...
    integration/         # 编排引擎、JDBC/Mongo/Redis、LLM、SSRF
  src/main/resources/db/migration/   # Flyway
docs/                    # 文档中心（总索引见 docs/README.md）
  overview/              # 项目介绍 / 功能 / 操作 / 技术文档
  modules/               # 分模块功能说明
  ops/                   # 部署与运维
  api/endpoints.md       # 冻结的 HTTP 契约
  manual/                # 使用手册（按模块分册，随后端打包）
  features/              # 功能清单与事实表
  reports/               # 验收与测试执行报告
  reviews/               # 架构分析与评审规则
  design/                # UI 改造计划与可交互原型
scripts/verify/          # 隔离环境验证脚本（冒烟 / 页面巡检 / 关键流程，用法见 scripts/verify/README.md）
```

---

## 技术栈

| 层次 | 技术 |
|------|------|
| 前端框架 | Next.js 16 (App Router) + React 19 |
| 语言 | TypeScript + Java 17 |
| 代码编辑器 | Monaco Editor |
| 样式 | CSS Modules + Modern CSS Variables |
| 后端 | Spring Boot 3 + MyBatis + Flyway |
| 元数据 | MySQL 8 |
| 业务数据源 | JDBC / Mongo Driver / Lettuce |

---

## 许可证

MIT License

自动化测试中心及应用配额的操作方法、计数口径和管理 API 见 [使用说明](docs/modules/自动化测试与应用配额.md)。
