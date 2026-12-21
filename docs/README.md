# API Forge — 文档中心

本目录是 API Forge（xinsd-api）项目文档的唯一入口。顶层只保留本索引，其余文档按用途分目录存放。

## 目录结构

```
docs/
├── README.md            # 本索引
├── overview/            # 项目基础文档：介绍 / 功能 / 操作 / 技术
├── modules/             # 分模块功能说明（2026-11 新增批次）
├── ops/                 # 部署与运维
├── api/                 # 冻结的 HTTP 契约
├── manual/              # 使用手册（按模块分册，随 Java 后端打包）
├── features/            # 功能清单、事实表与覆盖矩阵（证据库）
├── design/              # UI 改造计划与可交互原型
├── reports/             # 验收与测试执行报告
└── reviews/             # 架构分析与评审规则
```

## 推荐阅读顺序

1. `overview/project-overview.md` — 项目定位、价值与整体能力
2. `overview/feature-guide.md` — 各模块功能规格（面向产品/业务）
3. `overview/operation-guide.md` — 核心模块操作步骤（面向日常使用者）
4. `overview/technical-guide.md` — 架构、实现细节与数据模型（面向开发者）
5. `modules/` — 后续批次的模块功能说明
6. `ops/` — 生产部署与前后端分离运维
7. `api/endpoints.md` — 冻结的端点契约（实现对齐基准）
8. 其余目录按需查阅：`manual/`（操作手册）、`features/`（功能证据库）、`reports/`（验证记录）、`reviews/`（架构分析）、`design/`（UI 改造计划与原型）

## 各目录文档清单

### overview/ — 项目基础文档

| 文档 | 内容 |
| --- | --- |
| [project-overview.md](overview/project-overview.md) | 项目定位、目标用户、核心价值与模块总览 |
| [feature-guide.md](overview/feature-guide.md) | 功能文档：8 个功能模块的规格与使用场景 |
| [operation-guide.md](overview/operation-guide.md) | 操作文档：环境准备、编排/NL2DATA 操作与常见问题 |
| [technical-guide.md](overview/technical-guide.md) | 技术文档：整体架构、编排引擎、NL2DATA 实现、数据模型 |

> 说明：`technical-guide.md` 部分章节（SQLite、前端内建运行时、多智能体 NL2DATA 等）为历史叙述，当前实现以 `README.md`、源码和 `api/endpoints.md` 为准（详见 `reviews/ARCHITECTURE_ANALYSIS.md`）。

### modules/ — 模块功能说明

| 文档 | 内容 |
| --- | --- |
| [数据同步与查询服务.md](modules/数据同步与查询服务.md) | 定时任务同步增强（分页/增量/补跑）、查询模板与指标 |
| [接口契约与文档门户.md](modules/接口契约与文档门户.md) | OpenAPI 契约草稿/发布/差异比较与文档门户 |
| [自动化测试与应用配额.md](modules/自动化测试与应用配额.md) | 自动化测试中心、应用级配额与用量统计 |

### ops/ — 部署与运维

| 文档 | 内容 |
| --- | --- |
| [deploy-production.md](ops/deploy-production.md) | 生产部署：目录、环境变量、Nginx、PM2、数据库 |
| [ops-java-backend.md](ops/ops-java-backend.md) | 前后端分离运维：进程与端口、启动、健康检查、常见问题 |

### api/ — 接口契约

| 文档 | 内容 |
| --- | --- |
| [endpoints.md](api/endpoints.md) | 迁移期冻结的 HTTP 端点清单（路径、方法、状态码、请求/响应形状） |

### manual/ — 使用手册

按模块分册的任务导向操作手册，另含汇总版 `APIForge使用手册-20261110.docx`。`*.md` 会通过 `backend/pom.xml` 打包进后端的 `platform-manual` 资源目录。分册索引见 [manual/README.md](manual/README.md)。

### features/ — 功能证据库

186 条功能条目的事实表（`fact-*.yaml`）、分节说明（`sections/*.md`）、汇编清单 `feature-list.md` 与覆盖矩阵 `coverage-matrix.md`。索引见 [features/README.md](features/README.md)。

### design/ — 设计与原型

| 文档 | 内容 |
| --- | --- |
| [APIForge-UI改造计划-v2.md](design/APIForge-UI改造计划-v2.md) | UI 改造目标、问题清单、P0/P1/P2 方案与实施记录 |
| [apiforge.md](design/apiforge.md) | Forge 设计系统 v2.1 令牌的机器可读定义 |
| `原型/` | 可交互原型与无限画布 HTML 及其源码、构建/校验脚本 |

### reports/ — 验收与测试报告

| 文档 | 内容 |
| --- | --- |
| [测试执行报告-20261027.md](reports/测试执行报告-20261027.md) | 全量功能测试执行记录（首轮） |
| [测试执行报告-20261031.md](reports/测试执行报告-20261031.md) | 全量自动化回归执行报告 |
| [自动化测试与配额验收报告-20261101.md](reports/自动化测试与配额验收报告-20261101.md) | 自动化测试中心与应用级配额验收 |
| [数据同步与查询服务验收报告-20261101.md](reports/数据同步与查询服务验收报告-20261101.md) | 数据同步增强与查询模板/指标验收 |
| [数据同步与查询服务页面测试报告-20261101.md](reports/数据同步与查询服务页面测试报告-20261101.md) | 上述模块的页面级测试与修复记录 |
| [接口契约与文档门户验收报告-20261101.md](reports/接口契约与文档门户验收报告-20261101.md) | 契约与文档门户验收 |

### reviews/ — 架构与评审

| 文档 | 内容 |
| --- | --- |
| [ARCHITECTURE_ANALYSIS.md](reviews/ARCHITECTURE_ANALYSIS.md) | 技术架构分析：模块边界、运行时、文档漂移与改进方向 |
| [CODE_REVIEW.md](reviews/CODE_REVIEW.md) | Code Review 执行规则与关注点 |

## 维护约定

- 新增文档按用途归入对应目录，不直接在 `docs/` 顶层散放文件。
- `manual/` 的路径被 `backend/pom.xml` 依赖，不要改名或移走。
- `features/`、`manual/`、`reports/` 等基线文档按 2026-11 的代码快照编写，引用到的源码位置可能已漂移；状态与行为以当前源码和 `README.md` 为准。

## 历史引用说明

2026-12-18 清理了过程产物目录与文件：`evidence/`、`screenshots/`、`testing/`、`plans/`、`gaps.md`、`reports/*.xlsx`、`reviews/` 中的逐轮 CODE_REVIEW 稿与 `SECURITY_FIX_REPORT.md`（均已移入 macOS 废纸篓）。`features/`、`manual/`、`reports/` 正文中指向这些路径的引用属历史溯源记录，链接已悬空，不再一一改写。
