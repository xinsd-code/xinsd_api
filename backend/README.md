# API Forge Java 后端

Spring Boot 3 / Java 17 管理 API 与运行时网关。元数据在 MySQL，由 Flyway 管理。

## 本地启动

默认连本机 MySQL `ai_agent`（root/root）和 Redis `127.0.0.1:6379`。请先确保库已存在：

```sql
CREATE DATABASE IF NOT EXISTS ai_agent DEFAULT CHARACTER SET utf8mb4;
```

```bash
cd backend
# 主密钥：首次使用先生成并保存（openssl rand -base64 32 > .app-crypto-key），之后固定复用同一把
export APP_CRYPTO_KEY="$(cat .app-crypto-key)"
mvn spring-boot:run
```

可用环境变量覆盖：`MYSQL_URL`、`MYSQL_USERNAME`、`MYSQL_PASSWORD`、`REDIS_HOST`、`REDIS_PORT`。

前端开发：

```bash
cd ../frontend
JAVA_BACKEND_URL=http://127.0.0.1:8080 npm run dev
```

Next 会把 `/api`、`/mock`、`/db-api`、`/api-forward` 同源代理到 Java，Cookie 保持在 `xinsd-api-session`。

## 测试

```bash
cd backend && mvn test
cd ../frontend && npm run test:golden
```
