#!/bin/zsh
# 用法: VERIFY_PASSWORD=xxx zsh scripts/verify/restart.sh [password|anonymous] —— 重启验证用后端(8082)，等 /api/health 就绪后退出。
# 口令模式必须用 VERIFY_PASSWORD 传入（口令不写在脚本里）；只动 8082，不触碰 8080/8081 上其他项目的进程。
MODE=${1:-anonymous}
D=${0:A:h}
OUT=${VERIFY_OUT:-/tmp/apiforge-verify}
if [[ "$MODE" == password && -z "$VERIFY_PASSWORD" ]]; then echo "口令模式需要 VERIFY_PASSWORD"; exit 1; fi
zsh $D/stop.sh 8082 || exit 1
[[ -f $OUT/backend.log ]] && cp $OUT/backend.log $OUT/backend-prev.log
[[ "$MODE" == anonymous ]] && unset VERIFY_PASSWORD
zsh $D/start-backend.sh
for i in {1..240}; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:8082/api/health 2>/dev/null)
  if [[ "$code" == "200" ]]; then echo "模式=$MODE health 200（约 $((i/2))s）"; exit 0; fi
  sleep 0.5
done
echo "模式=$MODE health 未就绪"; tail -n 8 $OUT/backend.log; exit 1
