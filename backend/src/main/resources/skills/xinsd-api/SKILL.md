---
name: xinsd-api
description: 通过 xinsd-api 平台配置数据库源、Mock、HTTP 接入、只读 DB API 与 API 编排，试跑样例并按请求发布版本。
---
使用平台管理 API v1。运行环境提供 XINSD_API_URL（平台根地址）和 XINSD_API_TOKEN。通过 scripts/agent.py 发起请求，凭证由环境注入。不要读取、复述或把令牌、连接密码写入请求示例文件。

按任务选择操作，字段和命令见 [管理契约](references/contract.md)。通过 GET 列出当前工作区的资源，根据资源 ID 建立引用。数据库源创建会验连，查结构后用参数化只读 SQL 和样例入参测试 DB API。Mock 使用样例请求核对匹配和状态码。登记 HTTP 接口后，仅在用户要求联调时试调用。编排先验证依赖和试跑结果，然后按用户要求保存。

启用的 Mock、DB API 和编排保存后即可经运行时鉴权访问。只要求预览时使用 trial。用户要求创建这些路由时说明其即时效果。只有明确要求发布版本时调用 publish。超时后复用相同的创建请求和幂等键；试跑可能发出真实请求，对有副作用的上游先核对执行结果。

返回资源 ID、样例结果、路由是否可用、版本是否发布。订单示例 [orders.py](references/orders.py) 将创建五类资源并验证关联结果，在用户授权的测试环境运行。
