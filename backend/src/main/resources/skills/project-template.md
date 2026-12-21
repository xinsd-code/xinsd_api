---
name: PROJECT_SKILL_NAME
description: 根据项目接口清单，使用对应项目应用的密钥调用 xinsd-api 已授权的正式接口。
---

先读 [项目接口清单](references/routes.json)，按名称选择接口，核对 HTTP 方法、相对路径及是否流式返回。清单是下载时的快照，接口绑定变化后重新下载。

从运行环境读取 XINSD_API_URL（可信平台根地址）和 XINSD_PROJECT_KEY（该项目当前密钥）。仅向该平台下清单列出的 /open/ 路径发送 api-forge-key 请求头。根据用户提供的数据填写路径、查询参数或 JSON 正文；缺少必要输入时先询问。执行写操作前确认用户意图，超时后先核实执行结果。

例如对于清单内的 GET 接口，将 ROUTE 设为已填写路径参数的相对路径后执行：

```sh
curl --fail-with-body --header "api-forge-key: ${XINSD_PROJECT_KEY}" "${XINSD_API_URL%/}${ROUTE}"
```

返回状态码及业务结果。鉴权失败时核对项目启用状态、接口绑定和密钥是否已轮换。不要记录密钥或将其回显给用户。
