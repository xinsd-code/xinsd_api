# 功能证据库（docs/features）

- 基线：2026-11-07（无 VCS，见 `docs/evidence/baseline.md`）
- 证据源：`docs/evidence/`（前端/后端 A/B 静态发现、运行观察、截图）
- 事实表：每簇一份 `fact-*.yaml`（schema 见 `.agents/skills/project-docs-orchestrator/references/fact-table.schema.yaml`）
- 功能清单：`feature-list.md`（由 `sections/*.md` 汇编，186 功能条目）
- 覆盖矩阵：`coverage-matrix.md`（186/186 源码证据 · 23 运行验证（浏览级） · 0 业务确认）

## 模块索引

| 模块 | 事实表 | 功能 ID 前缀 | 分节 | 手册 | QA 用例 |
| --- | --- | --- | --- | --- | --- |
| DB API | fact-dbapi.yaml | F-DBAPI（13） | sections/dbapi.md | manual/dbapi.md | qa-dbapi.md（20） |
| Mock/分组/依赖 | fact-mock.yaml | F-MOCK/F-GROUP/F-DEP（11） | sections/mock.md | manual/mock.md | qa-mock.md（22） |
| 正式接口 | fact-official.yaml | F-OFFICIAL（29） | sections/official.md | manual/official.md | qa-official.md（25） |
| API 编排 | fact-forward.yaml | F-FWD（15） | sections/forward.md | manual/forward.md | qa-forward.md（22） |
| 认证/代理/密钥 | fact-auth.yaml | F-AUTH/F-PROXY/F-RKEY（8） | sections/auth.md | manual/auth-admin.md | qa-auth.md（20） |
| 数据服务（实例/查询/NL2Data） | fact-data-service.yaml | F-DBINST/F-QUERY/F-NL2D（28） | sections/data-service.md | manual/data-service.md | qa-data.md（28） |
| 接入/模型 | fact-integration.yaml | F-AIMODEL/F-APICL（16） | sections/integration.md | manual/integration.md | qa-integration.md（18） |
| 运维（契约/定时/同步） | fact-ops.yaml | F-CONTRACT/F-SCHED/F-SYNC（46） | sections/ops.md | manual/ops.md | qa-ops.md（28） |
| 应用质量（项目应用/测试中心） | fact-app-ops.yaml | F-PROJAPP/F-TESTC（20） | sections/app-ops.md | manual/app-ops.md | qa-app.md（23） |
