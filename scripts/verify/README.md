# 隔离环境验证脚本

改完后端或前端后，在**隔离环境**里做一轮回归：空库 `apiforge_verify` + 后端 `8082` + 前端 `3000`。脚本会造数据、跑完清理，**不要指向连着真实库（`ai_agent`）的后端**——`wipe.mjs` 会按模块清空数据；`smoke.mjs` / `wipe.mjs` / `fe-*.mjs` 启动时会检查目标端口上的后端进程连的是不是隔离库，不是就直接中止。另外任何脚本登录时都会在目标库的 `sessions` 表新增一行会话（匿名的 `/api/auth/init` 和口令登录都一样），所以对着真实库做只读核对也会留下这一行，核对完要删掉。（建会话时后端会顺带清掉早已过期的会话行，但刚建的这一行要等 24 小时 TTL 过后才会被清。）

## 前置条件

- 本机 Docker：MySQL（容器 `my-mysql`，3306）、Redis（`redis`）、ES（`apiforge-es`）、XXL-Job Admin（`xxl-job-admin-local`，18080）在运行。
- 已建隔离库（只需一次）：

  ```bash
  docker exec my-mysql mysql -uroot -proot -e "CREATE DATABASE IF NOT EXISTS apiforge_verify CHARACTER SET utf8mb4"
  ```

  后端首次启动时 Flyway 会把表建齐。
- JDK 17、`backend/.app-crypto-key`（后端启动必填的加密密钥文件）。
- Playwright（仅 `fe-sweep.mjs` / `fe-flows.mjs` 需要）：前端工程没有声明这个依赖，脚本默认 `require('playwright')`，装不到时用 `PLAYWRIGHT_MODULE=/path/to/node_modules/playwright` 指向一个已安装的包。

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `VERIFY_PASSWORD` | 空 | 传了就用口令模式（后端以 `APP_ADMIN_PASSWORD` 启动，脚本用它登录）；不传是匿名模式 |
| `BASE` / `WEB` | `http://127.0.0.1:8082` / `http://127.0.0.1:3000` | 验证用后端 / 前端地址 |
| `VERIFY_OUT` | `/tmp/apiforge-verify` | 结果 JSON、截图、日志的输出目录（不在仓库里） |
| `VERIFY_DB` | `apiforge_verify` | 隔离库名（Docker 直连的 SQL 只落在它里面） |
| `MYSQL_CONTAINER` / `REDIS_CONTAINER` | `my-mysql` / `redis` | 本机 Docker 容器名 |

## 步骤

```bash
cd <仓库根目录>

# 1. 起隔离后端（口令模式：VERIFY_PASSWORD=xxx zsh scripts/verify/restart.sh password）
zsh scripts/verify/start-backend.sh          # 或 restart.sh anonymous：先停旧的 8082 再起，并等 /api/health 就绪
zsh scripts/verify/start-frontend.sh         # 前端 3000，代理到 8082

# 2. 后端冒烟：逐模块验证读接口与核心写链路（匿名 / 口令两种模式各跑一遍）
node scripts/verify/smoke.mjs                # 口令模式加 VERIFY_PASSWORD=xxx；默认跑完自动清理
node scripts/verify/wipe.mjs                 # 中途失败留下残留时手动清理（口令模式同样要带 VERIFY_PASSWORD=xxx）

# 3. 前端：先造数据并逐页巡检（20+ 路由，收集控制台错误 / 页面异常 / 失败请求），再走关键流程
node scripts/verify/fe-sweep.mjs             # 产出 fe-sweep.json，里面的 ids 供下一步使用
node scripts/verify/fe-flows.mjs
node scripts/verify/wipe.mjs                 # 清理巡检数据

# 4. 收尾
zsh scripts/verify/stop.sh                   # 停 8082 与 3000；只停后端用 stop.sh 8082
```

任一步有失败项时进程退出码为非 0；逐项结果在 `$VERIFY_OUT`（`smoke-<模式>.json`、`fe-sweep.json`、`fe-flows.json`），失败明细同时打印在终端。

## 脚本一览

| 脚本 | 作用 |
|------|------|
| `lib/common.mjs` | 共用配置与助手：地址、输出目录、会话登录、MySQL/Redis 访问、隔离性校验、Playwright 加载 |
| `start-backend.sh` / `start-frontend.sh` | 起验证用后端（8082，连隔离库）/ 前端（3000） |
| `stop.sh` / `restart.sh` | 停 / 重启验证用进程 |
| `smoke.mjs` | 后端冒烟。`--no-cleanup` 跑完不清理；`--with-lock` 追加登录限流用例（会锁登录 15 分钟） |
| `wipe.mjs` | 清理隔离库里的测试数据（按依赖顺序逐模块 DELETE，再清 Redis 键、测试模型行和 `verify_sink` 表） |
| `fe-sweep.mjs` | 页面巡检（含登录页、带未知节点类型的编排编辑器） |
| `fe-flows.mjs` | 关键流程：Mock 新建/运行/删除、DB API 预览、编排发布与执行、测试中心、定时任务、实例指标、接入调试、正式接口试运行 |

## 注意

- 冒烟会读写 Redis（`verify:*` 键）并往 ES 写调用日志；这些是本机 Docker 里的共享实例，日志可按 `verify-` 路径清理。
- 后端必须用 `MYSQL_URL` 环境变量指定库（`start-backend.sh` 就是这样做的），隔离性校验靠读进程的这个环境变量；用系统属性等方式配置库会被校验拒绝。
- 跑 `mvn -o test` 前先停掉 `spring-boot:run` 的后端（两者共用 `backend/target`）；并用 JDK 17（`export JAVA_HOME="$(/usr/libexec/java_home -v 17)"`），更高的 JDK 上 Mockito 会初始化失败。
- 每轮冒烟 / 巡检之间先 `wipe.mjs`：巡检数据带固定路径，上一轮没清干净时造数据会重名，`fe-sweep.mjs` 遇到造数据失败会直接停下并报出原因。
- 口令模式下所有 node 脚本（含 `wipe.mjs`）都要带 `VERIFY_PASSWORD=xxx`。没带时脚本在登录这一步就停下（`未拿到会话 Cookie（HTTP 401 …）`），一条 DELETE 都不会执行；之后残留的数据要带上口令再清一遍，否则下一轮巡检造数据会重名。
- 巡检用的编排故意用不带 `id` 的连线：画布拿连线 `id` 当 React key，而经 API / 导入写入的连线没有 `id`，曾让开发模式每开一次画布报一条「unique "key" prop」。`ensureGraph` 现在会给这类连线补 `e_源_目标`，所以这条报错再出现会被巡检判为失败。
