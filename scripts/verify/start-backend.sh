#!/bin/zsh
# 启动 APIForge 后端（验证用隔离环境：空库 apiforge_verify、本机 Docker Redis/ES/XXL、8082、仅回环）。
# 可选环境变量：VERIFY_PASSWORD（设置则启用口令登录）、MYSQL_URL 覆盖库（必须仍是隔离库，见 README）。
W=${0:A:h:h:h}
OUT=${VERIFY_OUT:-/tmp/apiforge-verify}
mkdir -p $OUT
export JAVA_HOME="$(/usr/libexec/java_home -v 17)"   # 项目基线 JDK 17（默认 java 若是更高版本，Mockito 等会出问题）
export PORT=8082 APP_PUBLIC_BASE_URL=http://127.0.0.1:8082
export MYSQL_URL=${MYSQL_URL:-'jdbc:mysql://127.0.0.1:3306/apiforge_verify?useTimezone=true&useUnicode=true&characterEncoding=utf8'}
export MYSQL_USERNAME=root MYSQL_PASSWORD=root
export REDIS_HOST=127.0.0.1 REDIS_PORT=6379
export XXL_ADMIN_ADDRESSES=http://127.0.0.1:18080/xxl-job-admin XXL_CONSOLE_URL=http://127.0.0.1:18080/xxl-job-admin
export APP_CRYPTO_KEY="$(cat $W/backend/.app-crypto-key)"
[[ -n "$VERIFY_PASSWORD" ]] && export APP_ADMIN_PASSWORD="$VERIFY_PASSWORD"
cd $W/backend || exit 1
nohup mvn -o -q spring-boot:run -Dspring-boot.run.arguments=--server.address=127.0.0.1 > $OUT/backend.log 2>&1 &
echo "mvn 父进程 pid=$!  日志 $OUT/backend.log"
