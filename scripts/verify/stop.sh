#!/bin/zsh
# 停止验证用进程：默认停后端(8082)与前端开发服务器(3000)，也可只传指定端口（如 stop.sh 8082）。
# 只动指定端口上的监听进程及其父进程（mvn / npm 会随子进程一起退出），不触碰 8080/8081 上其他项目的进程。
PORTS=("$@")
[[ ${#PORTS} -eq 0 ]] && PORTS=(8082 3000)
for port in $PORTS; do
  PIDS=$(lsof -nP -tiTCP:$port -sTCP:LISTEN 2>/dev/null)
  for p in ${=PIDS}; do
    PP=$(ps -o ppid= -p $p | tr -d ' ')
    echo "停止 $port 上的 $p (父 $PP)"
    kill $p
    [[ -n "$PP" && "$PP" != "1" ]] && kill $PP 2>/dev/null
  done
done
FAILED=0
for port in $PORTS; do
  for i in {1..40}; do lsof -nP -tiTCP:$port -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 0.5; done
  if lsof -nP -tiTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "$port 仍被占用"; FAILED=1; fi
done
exit $FAILED
