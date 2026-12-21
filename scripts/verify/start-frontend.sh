#!/bin/zsh
# 启动 APIForge 前端开发服务器（3000），代理指向验证用后端 8082。
W=${0:A:h:h:h}
OUT=${VERIFY_OUT:-/tmp/apiforge-verify}
mkdir -p $OUT
cd $W/frontend || exit 1
JAVA_BACKEND_URL=http://127.0.0.1:8082 nohup npm run dev > $OUT/frontend.log 2>&1 &
echo "npm 父进程 pid=$!  日志 $OUT/frontend.log"
