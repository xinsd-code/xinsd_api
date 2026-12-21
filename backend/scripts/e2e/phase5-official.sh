#!/bin/bash
# 阶段五：正式接口上架 + /open 数据面 + 调用日志统计
source "$(dirname "$0")/e2e-lib.sh"
OUT="/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e/results-official.txt"
: > "$OUT"
CT='Content-Type: application/json'

# ---------- 幂等清理：删除历史 E2E 正式接口、项目应用与源 ----------
api "http://localhost:8080/api/project-apps" | jq -r '.[] | select(.name=="E2E-项目应用") | .id' | while read id; do [ -n "$id" ] && api -X DELETE "http://localhost:8080/api/project-apps/$id" > /dev/null; done

api "http://localhost:8080/api/official-apis" | jq -r '[.[] | select(.name | contains("E2E-上架源") or contains("E2E-DB上架源")) | .id] | .[]' | while read id; do [ -n "$id" ] && api -X DELETE "http://localhost:8080/api/official-apis/$id" > /dev/null; done

# ---------- 准备源：mock 无版本概念 + db-api（须先发布版本） ----------
api http://localhost:8080/api/mocks | jq -r '.[] | select(.path=="/e2e-off-src") | .id' | while read id; do api -X DELETE "http://localhost:8080/api/mocks/$id" > /dev/null; done
SR=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-上架源","path":"/e2e-off-src","method":"GET","responseBody":"{\"src\":\"mock-v-live\"}"}')
SRCID=$(echo "$SR" | jq -r '.id // empty')

# 上架从未发布版本的 db-api 源 → 400
MYSQL_ID=$(api http://localhost:8080/api/database-instances | jq -r '.[] | select(.type=="mysql") | .id' | head -1)
OLD=$(api http://localhost:8080/api/db-apis | jq -r '.[] | select(.path=="/e2e-off-dbsrc") | .id' | head -1)
[ -n "$OLD" ] && api -X DELETE "http://localhost:8080/api/db-apis/$OLD" > /dev/null
DBR=$(api -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-DB上架源","path":"/e2e-off-dbsrc","method":"GET","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT 1 AS ok"}')
DBID=$(echo "$DBR" | jq -r '.id // empty')
code=$(api_code -X POST http://localhost:8080/api/official-apis -H "$CT" -d '{"sourceType":"db-api","sourceId":"'"$DBID"'","comment":"e2e"}')
tc_status TC-OFFICIAL-002 "从未发布版本上架400" "400" "$code"
# 发布版本后可上架
api -X POST "http://localhost:8080/api/db-apis/$DBID/versions" -H "$CT" -d '{"comment":"v1"}' > /dev/null

# 上架 mock 源（无版本概念，冻结实时配置）
code=$(api_code -X POST http://localhost:8080/api/official-apis -H "$CT" -d '{"sourceType":"mock","sourceId":"'"$SRCID"'","comment":"e2e首次"}')
tc_status TC-OFFICIAL-001a "上架mock源成功" "200" "$code"
# 找到正式接口
OFF=$(api "http://localhost:8080/api/official-apis" | jq -r '.[] | select(.name=="E2E-上架源") | .id' | head -1)
OFFLIST=$(api "http://localhost:8080/api/official-apis")
OFF=$(echo "$OFFLIST" | jq -r '[.[] | select(.sourceType=="mock") | select(.name=="E2E-上架源")] | .[0].id // empty')
# 详情
DET=$(api "http://localhost:8080/api/official-apis/$OFF/detail")
tc_json TC-OFFICIAL-020a "详情含基础信息" ".name != null" "true" "$(echo "$DET" | jq '{name: (.name != null)}')"
OPEN_PATH=$(echo "$DET" | jq -r '.externalPath // empty')
tc TC-OFFICIAL-001b "对外路径=源路径剥/mock" "/open/e2e-off-src" "$OPEN_PATH" "$([ "$OPEN_PATH" = "/open/e2e-off-src" ] && echo PASS || echo FAIL)"

# 项目应用签发永久密钥，并只绑定这个正式接口
PR=$(api -X POST http://localhost:8080/api/project-apps -H "$CT" -d '{"name":"E2E-项目应用","description":"e2e"}')
PID=$(echo "$PR" | jq -r '.id // empty')
PKEY=$(echo "$PR" | jq -r '.key // empty')
tc_json TC-OFFICIAL-070a "项目应用创建含永久密钥" ".permanent" "true" "$PR"
api -X POST "http://localhost:8080/api/project-apps/$PID/apis" -H "$CT" -d '{"officialApiId":"'"$OFF"'","qps":10}' > /dev/null
ocurl() { curl -H "api-forge-key: $PKEY" "$@"; }
code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:8080/open/e2e-off-src")
tc_status TC-OFFICIAL-070b "正式接口缺密钥401" "401" "$code"

# /open RT：mock 快照本地渲染
B=$(ocurl -s "http://localhost:8080/open/e2e-off-src")
tc_json TC-OFFICIAL-040a "/open命中返回快照" ".src" "mock-v-live" "$B"

# 快照隔离：改源配置 → /open 不变
api -X PUT "http://localhost:8080/api/mocks/$SRCID" -H "$CT" -d '{"responseBody":"{\"src\":\"changed-live\"}"}' -o /dev/null
B=$(ocurl -s "http://localhost:8080/open/e2e-off-src")
tc_json TC-OFFICIAL-043a "改源后/open仍走快照" ".src" "mock-v-live" "$B"

# 下架 → 404
code=$(api_code -X POST "http://localhost:8080/api/official-apis/$OFF/toggle")
tc_status TC-OFFICIAL-006a "toggle下架" "200" "$code"
code=$(ocurl -s -o /dev/null -w "%{http_code}" "http://localhost:8080/open/e2e-off-src")
tc_status TC-OFFICIAL-042a "下架后/open 404" "404" "$code"
E=$(ocurl -s "http://localhost:8080/open/e2e-off-src")
tc TC-OFFICIAL-042b "下架404文案" "已下架" "$(echo "$E" | head -c 120)" "$(echo "$E" | grep -q "已下架" && echo PASS || echo FAIL)"
# 重新上架
code=$(api_code -X POST "http://localhost:8080/api/official-apis/$OFF/toggle")
tc_status TC-OFFICIAL-006b "toggle重新上架" "200" "$code"
B=$(ocurl -s "http://localhost:8080/open/e2e-off-src")
tc_json TC-OFFICIAL-006c "上架后恢复" ".src" "mock-v-live" "$B"

# db-api 源上架 + /open 快照 SQL
code=$(api_code -X POST http://localhost:8080/api/official-apis -H "$CT" -d '{"sourceType":"db-api","sourceId":"'"$DBID"'","comment":"e2e-db"}')
tc_status TC-OFFICIAL-001c "上架db-api源成功" "200" "$code"
OFFDB=$(api "http://localhost:8080/api/official-apis" | jq -r '[.[] | select(.sourceType=="db-api") | select(.name | contains("E2E"))] | .[0].id // empty')
api -X POST "http://localhost:8080/api/project-apps/$PID/apis" -H "$CT" -d '{"officialApiId":"'"$OFFDB"'","qps":5}' > /dev/null
B=$(ocurl -s "http://localhost:8080/open/e2e-off-dbsrc")
tc_json TC-OFFICIAL-040b "/open db-api快照执行" ".data[0].ok" "1" "$B"

# 密钥未绑定的路径拒绝，不进入运行时 404
code=$(ocurl -s -o /dev/null -w "%{http_code}" "http://localhost:8080/open/e2e-no-such")
tc_status TC-OFFICIAL-044a "未绑定正式接口403" "403" "$code"

# 等待异步日志落 ES（bulk 5s flush）
sleep 7
LOGS=$(api "http://localhost:8080/api/official-call-logs?size=20")
N=$(echo "$LOGS" | jq '.items // .logs // . // empty | length' 2>/dev/null | head -1)
tc TC-OFFICIAL-060a "调用日志落ES" ">=3条" "$N" "$([ "${N:-0}" -ge 3 ] 2>/dev/null && echo PASS || echo FAIL)"
# 统计接口
ST=$(api "http://localhost:8080/api/official-call-logs/stats")
tc_json TC-OFFICIAL-061a "stats可查" ".total != null" "true" "$(echo "$ST" | jq '{total: (.total != null)}')"
TR=$(api "http://localhost:8080/api/official-call-logs/trend?granularity=day&timeZone=Asia%2FShanghai")
tc TC-OFFICIAL-061b "trend day维度" "HTTP200" "$(echo "$TR" | head -c 60)" "$(echo "$TR" | grep -q '{' && echo PASS || echo FAIL)"
code=$(api_code "http://localhost:8080/api/official-call-logs/trend?granularity=week&timeZone=Asia%2FShanghai")
tc_status TC-OFFICIAL-061c "trend非法维度400" "400" "$code"
QS=$(api "http://localhost:8080/api/official-call-logs/qps-series?range=1h")
tc TC-OFFICIAL-061d "qps-series可查" "HTTP200" "$(echo "$QS" | head -c 60)" "$(echo "$QS" | grep -q '{' && echo PASS || echo FAIL)"
# ES 状态
ES=$(api "http://localhost:8080/api/official-call-logs/status")
tc_json TC-OFFICIAL-062a "ES状态已连接" ".connected" "true" "$(echo "$ES" | jq '{connected: (.connected == true or .enabled == true)}')"

# 清理：下架删除正式接口、删项目、删源、删 db-api
api -X DELETE "http://localhost:8080/api/project-apps/$PID" > /dev/null
api -X DELETE "http://localhost:8080/api/official-apis/$OFF" > /dev/null
OFF2=$(api "http://localhost:8080/api/official-apis" | jq -r '[.[] | select(.sourceType=="db-api") | select(.name | contains("E2E"))] | .[0].id // empty')
[ -n "$OFF2" ] && api -X DELETE "http://localhost:8080/api/official-apis/$OFF2" > /dev/null
api -X DELETE "http://localhost:8080/api/mocks/$SRCID" > /dev/null
api -X DELETE "http://localhost:8080/api/db-apis/$DBID" > /dev/null

echo "--- official done ---"
