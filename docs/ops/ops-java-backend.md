# API Forge 前后端分离运维

目标架构：Next.js 纯前端 + Java 17 Spring Boot 3 后端 + MySQL 元数据。

## 进程与端口

| 组件 | 默认端口 | 职责 |
|------|----------|------|
| Next.js（`frontend/`） | 3000 | 管理台静态/CSR 页面 |
| Java | 8080 | `/api` 管理接口、`/mock` `/db-api` `/api-forward` 运行时 |
| MySQL 8 | 3306 | 平台元数据 |

## 环境变量

```env
MYSQL_URL=jdbc:mysql://localhost:3306/ai_agent?useTimezone=true&useUnicode=true&characterEncoding=utf8&allowMultiQueries=true
MYSQL_USERNAME=root
MYSQL_PASSWORD=root
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
APP_CRYPTO_KEY=<至少 16 字节的应用主密钥>
APP_CORS_ORIGINS=https://your-admin.example.com
APP_PUBLIC_BASE_URL=https://your-api.example.com
APP_SSRF_ALLOW_PRIVATE=false
JAVA_BACKEND_URL=http://127.0.0.1:8080
```

开发启动前端：`cd frontend && JAVA_BACKEND_URL=http://127.0.0.1:8080 npm run dev`。

## Nginx 分流

API 编排运行时前缀为 `/api-forward/**`，与管理页同前缀。

```nginx
upstream apiforge_web {
    server 127.0.0.1:3000;
}
upstream apiforge_api {
    server 127.0.0.1:8080;
}

server {
    listen 80;
    server_name _;

    location /api/ {
        proxy_pass http://apiforge_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Cookie $http_cookie;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }

    location /mock/ {
        proxy_pass http://apiforge_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_buffering off;
    }

    location /db-api/ {
        proxy_pass http://apiforge_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }

    location /api-forward/ {
        proxy_pass http://apiforge_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
    }

    location / {
        proxy_pass http://apiforge_web;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

## 备份与回退

1. 切流前：`bash backend/scripts/backup-sqlite.sh`
2. 导入：`bash backend/scripts/import-sqlite.sh <sqlite> <tables>`
3. 核对日志中的行数与 jsonHash
4. 冒烟失败且尚未恢复写入：直接把流量切回旧实现（本仓库 Phase 5 已删除 Next API，生产回退需使用归档 SQLite + 旧版本镜像）
5. 恢复写入后回退：先 `export-mysql.sh` 把 MySQL 写回 SQLite，再部署归档版本

SQLite 归档文件应保留到最终验收之后。禁止 Java 与旧 Node 同时写同一业务模块。

## 监控基线

- `GET /api/health`：MySQL ping
- 错误率、P99、Hikari 连接数、Lettuce/Mongo 客户端数
- 出站 SSRF 拦截次数（应用日志关键字「目标地址被安全策略拦截」）
- 凭证不得出现在日志；异常信息经过脱敏

## 安全

- 出站 HTTP 仅允许 http/https，拦截回环、链路本地、私网和云元数据
- 重定向会重新校验
- 查询只读、标识符白名单、超时、最大行数
- `database_instances.password` / `connection_uri`、`ai_model_profiles.auth_token` 使用 AES-GCM 落库

## 个人口令与发布审计

需要追溯到具体人员时，通过部署环境注入 `APP_NAMED_PASSWORDS`。它是以稳定用户标识为键、个人口令为值的 JSON 对象，例如 `{"alice":"<Alice 的独立口令>","bob":"<Bob 的独立口令>"}`。修改配置后重启 Java 服务，并让用户在现有登录页输入自己的口令。启用个人口令后，共享口令与原共享会话失效。个人账号沿用部署的默认工作区和管理权限。继续使用共享口令的部署只能追溯到共享身份。

「审计日志」按当前工作区展示。通过 Agent 管理接口发布时，日志记录签发者及令牌 ID，可据此区分同一人员签发的多个令牌。升级前的审计记录无法补推令牌 ID。

## V26 升级后的取数历史

V26 将缺少归属信息的旧记录保存在空工作区。用户首次打开历史列表时可能看不到旧记录，生成 SQL 时也不会选用这些记录作为参考。管理员可用以下查询核对待分配记录：

```sql
SELECT id, timestamp, datasource FROM nl2data_session_history WHERE workspace_id = '';
```

确认归属后，用参数化 SQL 逐条分配。两个参数分别绑定已确认的工作区 ID 和旧记录 ID。每条应更新一行；如目标工作区已有相同 ID，先核对两条记录再处理冲突。

```sql
UPDATE nl2data_session_history SET workspace_id = ? WHERE workspace_id = '' AND id = ?;
```
