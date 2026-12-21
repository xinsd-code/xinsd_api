# 生产部署文档

本文档适用于当前项目在 Linux 服务器上的生产部署，默认目录结构如下：

- 项目目录：`/var/www/xinsd-api`
- SQLite 数据目录：`/var/www/xinsd-api/data`
- 生产环境文件：`/var/www/xinsd-api/.env.production`
- 进程管理：`PM2`
- 反向代理：`Nginx`

当前方案不使用 GitHub Actions 自动同步代码。发布方式为：服务器保留完整 Git 仓库，手动执行 `git pull`，在 `frontend/` 下执行 `npm ci + npm run build + pm2 reload`。

## 1. 服务器环境要求

- Ubuntu 22.04 / 24.04
- Node.js 20
- npm
- PM2
- Nginx
- Git
- build-essential

## 2. 安装基础环境

```bash
sudo apt update
sudo apt install -y curl git build-essential nginx

curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

sudo npm install -g pm2

node -v
npm -v
pm2 -v
```

## 3. 创建部署目录

```bash
sudo mkdir -p /var/www/xinsd-api
sudo chown -R $USER:$USER /var/www/xinsd-api
chmod -R 755 /var/www/xinsd-api
```

## 4. 拉取项目代码

如果服务器还没有代码：

```bash
cd /var/www
git clone <你的仓库地址> xinsd-api
cd /var/www/xinsd-api
```

如果服务器已经有代码：

```bash
cd /var/www/xinsd-api
git pull origin main
```

## 5. 创建数据目录

```bash
mkdir -p /var/www/xinsd-api/data/backups
chmod -R 755 /var/www/xinsd-api/data
```

当前方案将管理台与运行时拆成两个进程：Next.js 负责前端，Java 17 Spring Boot 负责 `/api`、`/mock`、`/db-api`、`/api-forward`。元数据在 MySQL。详见 [ops-java-backend.md](./ops-java-backend.md)。

## 6. 配置生产环境变量

```bash
cd /var/www/xinsd-api
cp .env.example .env.production
```

推荐内容：

```env
NODE_ENV=production
PORT=3000
HOSTNAME=0.0.0.0
JAVA_BACKEND_URL=http://127.0.0.1:8080
PM2_APP_NAME=xinsd-api

# Java 后端（不要加 allowMultiQueries，只读校验会拒绝多语句）
MYSQL_URL=jdbc:mysql://localhost:3306/ai_agent?useTimezone=true&useUnicode=true&characterEncoding=utf8
MYSQL_USERNAME=root
MYSQL_PASSWORD=<强密码>
# Redis 请用本机或内网私有实例，并设置密码
REDIS_HOST=127.0.0.1
REDIS_PORT=6379

# 必填：至少 16 位随机密钥（openssl rand -base64 32）。缺失或弱默认值时后端启动即失败
APP_CRYPTO_KEY=<openssl rand -base64 32>
# 强烈建议（公网部署必须）：设置后管理台需要口令登录
APP_ADMIN_PASSWORD=<强口令>
APP_CORS_ORIGINS=https://your-web.example.com
APP_PUBLIC_BASE_URL=https://your-api.example.com
APP_SSRF_ALLOW_PRIVATE=false

# XXL-Job（可选）：不使用定时任务可全部留空
# XXL_ADMIN_ADDRESSES=http://<admin-host>:18080/xxl-job-admin
# XXL_ADMIN_USERNAME=admin
# XXL_ADMIN_PASSWORD=<密码>
# XXL_ACCESS_TOKEN=<与 admin 一致的 token，必配否则执行器无法注册>
# XXL_ADDRESS=http://<云端可达的本机地址>:9999/
```

## 7. 安装依赖并构建

```bash
cd /var/www/xinsd-api/frontend
npm ci
npm run build

cd /var/www/xinsd-api/backend
mvn -q -DskipTests package
```

如果这一步失败，不要继续启动服务，先修构建问题。

## 8. 启动 Java 与 Next

先启动 MySQL 与 Java：

```bash
cd /var/www/xinsd-api/backend
docker compose up -d
set -a
source /var/www/xinsd-api/.env.production
set +a
nohup java -jar target/apiforge-backend-0.1.0.jar > /var/www/xinsd-api/data/apiforge-backend.log 2>&1 &
```

再用 PM2 启动前端：

```bash
cd /var/www/xinsd-api/frontend
set -a
source ../.env.production
set +a
pm2 start ecosystem.config.js --only xinsd-api
pm2 save
```

查看进程：

```bash
pm2 list
pm2 logs xinsd-api --lines 100
```

## 9. 配置 PM2 开机自启

```bash
pm2 startup systemd -u $USER --hp $HOME
```

执行上面命令输出的那条 `sudo ...` 命令，然后执行：

```bash
pm2 save
systemctl status pm2-$USER
```

## 10. 配置 Nginx

如果你还没有域名，可以先用默认配置：

```nginx
upstream apiforge_web { server 127.0.0.1:3000; }
upstream apiforge_api { server 127.0.0.1:8080; }
server {
    listen 80 default_server;
    server_name _;
    location /api/ { proxy_pass http://apiforge_api; proxy_http_version 1.1; proxy_set_header Host $host; proxy_set_header Cookie $http_cookie; }
    location /mock/ { proxy_pass http://apiforge_api; proxy_http_version 1.1; proxy_set_header Host $host; proxy_buffering off; }
    location /db-api/ { proxy_pass http://apiforge_api; proxy_http_version 1.1; proxy_set_header Host $host; }
    location /api-forward/ { proxy_pass http://apiforge_api; proxy_http_version 1.1; proxy_set_header Host $host; }
    location / {
        proxy_pass http://apiforge_web;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

如果你有域名，比如 `api.example.com`，把 `server_name _;` 改成：

```nginx
server_name api.example.com;
```

启用配置：

```bash
sudo ln -sf /etc/nginx/sites-available/xinsd-api /etc/nginx/sites-enabled/xinsd-api
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl enable nginx
```

如果服务器启用了防火墙：

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

## 11. 健康检查

当前项目已提供健康检查接口：

- `GET /api/health`

验证命令：

```bash
curl http://127.0.0.1:8080/api/health
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1
```

正常情况下，`/api/health` 会返回包含以下字段的 JSON：

- `status`
- `timestamp`
- `nodeEnv`
- `db.mysql`

Java 后端需单独启动，健康检查也可打到 `http://127.0.0.1:8080/api/health`。

## 12. 首次上线流程

```bash
cd /var/www/xinsd-api
cp .env.example .env.production
vi .env.production

mkdir -p /var/www/xinsd-api/data

cd frontend
npm ci
npm run build
cd ../backend && mvn -q -DskipTests package && cd ..

set -a
source .env.production
set +a
java -jar backend/target/apiforge-backend-0.1.0.jar &
cd frontend
pm2 start ecosystem.config.js --only xinsd-api
pm2 save

curl http://127.0.0.1:8080/api/health
```

确认应用本地可访问后，再由 Nginx 对外暴露。

## 13. 日常发布流程

后续每次发布直接在服务器执行：

```bash
cd /var/www/xinsd-api
git pull origin main
cd frontend
npm ci
npm run build
cd ..

set -a
source .env.production
set +a
pm2 restart xinsd-api --update-env
pm2 save
```

如果是首次部署或 PM2 进程不存在，可以执行：

```bash
cd /var/www/xinsd-api/frontend
set -a
source ../.env.production
set +a
pm2 start ecosystem.config.js --only xinsd-api
pm2 save
```

## 14. 常用排查命令

查看应用状态：

```bash
pm2 list
pm2 status xinsd-api
```

查看日志：

```bash
pm2 logs xinsd-api --lines 200
```

查看端口占用：

```bash
ss -lntp | grep 3000
```

查看 Nginx 状态：

```bash
sudo systemctl status nginx
sudo nginx -t
```

## 15. 注意事项

- 前端不再内嵌 SQLite / Route Handler。发布时同时部署 `backend/` 与 Next。
- 不要把本地 `node_modules`、`backend/target` 或本地构建产物直接拷到服务器运行。
- 历史 SQLite 文件归档到 `data/backups/`，不要与 MySQL 双写。
- API 编排对外路径为 `/api-forward/**`，与管理页同前缀。
- 如果后续启用 HTTPS，建议再为 Nginx 配置证书。
