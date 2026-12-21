#!/bin/bash
# 阶段二：Mock 模块（配置 API + 数据面 RT + 分组变量）
source "$(dirname "$0")/e2e-lib.sh"
OUT="/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e/results-mock.txt"
: > "$OUT"
CT='Content-Type: application/json'

# ---------- 幂等清理 ----------
api http://localhost:8080/api/mocks | jq -r '.[] | select(.path=="/e2e-mock-tc" or .path=="/e2e-user/:id" or .path=="/e2e-min-1" or .path=="/e2e-probe-1") | .id' | while read id; do [ -n "$id" ] && api -X DELETE "http://localhost:8080/api/mocks/$id" > /dev/null; done

# ---------- 配置管理 ----------
code=$(api_code -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E缺路径"}')
tc_status TC-MOCK-002 "name/path/method缺失400" "400" "$code"

R=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-Mock测试","path":"/e2e-mock-tc","method":"post","description":"e2e","responseBody":"{\"code\":0,\"msg\":\"{{name}}\",\"data\":{\"id\":\"{{id}}\"}}","requestParams":[{"key":"type","value":"a"}],"requestHeaders":[{"key":"X-Tag","value":"t1"}],"responseDelay":50}')
MID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-MOCK-001 "创建成功含id" ".id != null" "true" "$R"

P=$(api "http://localhost:8080/api/mocks/$MID" | jq -r '.path')
M=$(api "http://localhost:8080/api/mocks/$MID" | jq -r '.method')
tc TC-MOCK-004 "路径补斜杠+方法大写" "/e2e-mock-tc POST" "$P $M" "$([ "$P" = "/e2e-mock-tc" ] && [ "$M" = "POST" ] && echo PASS || echo FAIL)"

code=$(api_code -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"重复路径","path":"/e2e-mock-tc","method":"GET"}')
tc_status TC-MOCK-003 "路径重复400" "400" "$code"

D=$(api "http://localhost:8080/api/mocks/$MID" | jq -c '{enabled, responseStatus, responseDelay}')
tc TC-MOCK-005 "默认值与显式配置保持" '{"enabled":true,"responseStatus":200,"responseDelay":50}' "$D" "$([ "$D" = '{"enabled":true,"responseStatus":200,"responseDelay":50}' ] && echo PASS || echo FAIL)"

# ---------- 数据面 RT ----------
KEY=$(issue_key mock "$MID")
rt() { curl -H "api-forge-key: $KEY" "$@"; }
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc?type=a" -H "X-Tag: t1")
tc_status TC-MOCK-020b "缺少 api-forge-key 拒绝" "401" "$code"
B=$(rt -s -X POST "http://localhost:8080/mock/e2e-mock-tc?type=a" -H "X-Tag: t1")
tc_json TC-MOCK-020 "全条件命中返回配置体" ".msg" "{{name}}" "$B"

code=$(rt -s -o /dev/null -w "%{http_code}" "http://localhost:8080/mock/e2e-mock-tc")
tc_status TC-MOCK-021 "method不匹配403" "403" "$code"
E404=$(rt -s "http://localhost:8080/mock/e2e-mock-tc")
tc_json TC-MOCK-021b "无权访问该接口" ".error" "api-forge-key 无权访问该接口" "$E404"

code=$(rt -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc?type=a" -H "X-Tag: wrong")
tc_status TC-MOCK-023a "请求头不匹配404" "404" "$code"

api -X PUT "http://localhost:8080/api/mocks/$MID" -H "$CT" -d '{"requestHeaders":[{"key":"X-Optional","value":""}]}' -o /dev/null
code=$(rt -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc?type=a")
tc_status TC-MOCK-023b "空值header条目跳过校验" "200" "$code"

# 025: 清掉 header/param 干扰，仅保留 body 匹配
api -X PUT "http://localhost:8080/api/mocks/$MID" -H "$CT" -d '{"requestParams":[],"requestHeaders":[],"requestBody":"{\"a\":1,\"b\":\"\"}"}' -o /dev/null
code=$(rt -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{"a":1,"b":"anything","c":3}')
tc_status TC-MOCK-025a "body部分匹配+空串通配" "200" "$code"
code=$(rt -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{"a":2}')
tc_status TC-MOCK-025b "标量不等不命中" "404" "$code"

# 022: 路径参数
R2=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-路径参数","path":"/e2e-user/:id","method":"GET","responseBody":"{\"got\":\"{{id}}\"}"}')
PID2=$(echo "$R2" | jq -r '.id // empty')
KEY2=$(issue_key mock "$PID2")
B=$(curl -s -H "api-forge-key: $KEY2" "http://localhost:8080/mock/e2e-user/88")
tc_json TC-MOCK-022 "路径参数提取并注入" ".got" "88" "$B"

# 027: 禁用
api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"action":"toggle","id":"'"$MID"'"}' -o /dev/null
EN=$(api "http://localhost:8080/api/mocks/$MID" | jq '.enabled')
code=$(rt -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{"a":1}')
tc TC-MOCK-027 "toggle禁用后不参与匹配" "enabled=false+HTTP404" "enabled=$EN HTTP=$code" "$([ "$EN" = "false" ] && [ "$code" = "404" ] && echo PASS || echo FAIL)"
api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"action":"toggle","id":"'"$MID"'"}' -o /dev/null

# 028: 变量注入（body 匹配解除）
api -X PUT "http://localhost:8080/api/groups/E2E/variables" -H "$CT" -d '[{"key":"envName","value":"生产环境"}]' -o /dev/null
api -X PUT "http://localhost:8080/api/mocks/$MID" -H "$CT" -d '{"apiGroup":"E2E","requestBody":"","requestParams":[],"requestHeaders":[],"responseBody":"{\"env\":\"#envName\",\"env2\":\"{{envName}}\"}"}' -o /dev/null
B=$(rt -s -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{}')
tc_json TC-MOCK-028a "#变量语法注入" ".env" "生产环境" "$B"
tc_json TC-MOCK-028b "{{变量}}语法注入" ".env2" "生产环境" "$B"

# 029: 延迟
api -X PUT "http://localhost:8080/api/mocks/$MID" -H "$CT" -d '{"responseDelay":300}' -o /dev/null
T0=$(python3 -c 'import time;print(int(time.time()*1000))')
rt -s -o /dev/null -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{}'
T1=$(python3 -c 'import time;print(int(time.time()*1000))')
ELAPSED=$((T1-T0))
tc TC-MOCK-029 "延迟300ms生效" ">=290ms" "${ELAPSED}ms" "$([ "$ELAPSED" -ge 290 ] && echo PASS || echo FAIL)"

# 040: SSE
api -X PUT "http://localhost:8080/api/mocks/$MID" -H "$CT" -d '{"isStream":true,"streamConfig":{"chunkDelay":30,"chunks":["你好","世界"]}}' -o /dev/null
SSE=$(rt -s -N -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{}' --max-time 5)
CT2=$(rt -s -o /dev/null -w "%{content_type}" -N -X POST "http://localhost:8080/mock/e2e-mock-tc" -H "Content-Type: application/json" -d '{}')
H1=$(echo "$SSE" | grep -c "data: 你好")
H2=$(echo "$SSE" | grep -c "\[DONE\]")
tc TC-MOCK-040 "SSE分块+DONE+event-stream" "chunk+DONE+event-stream" "你好=$H1 DONE=$H2 ct=$CT2" "$([ "$H1" -ge 1 ] && [ "$H2" -ge 1 ] && echo "$CT2" | grep -q "event-stream" && echo PASS || echo FAIL)"

# ---------- 分组变量 ----------
V=$(api "http://localhost:8080/api/groups/E2E/variables")
tc_json TC-MOCK-050a "分组变量读回" ".[0].value" "生产环境" "$V"
code=$(api_code -X PUT "http://localhost:8080/api/groups/E2E/variables" -H "$CT" -d '{"not":"array"}')
tc_status TC-MOCK-051 "PUT非数组400" "400" "$code"
V2=$(api "http://localhost:8080/api/groups/%E4%B8%8D%E5%AD%98%E5%9C%A8%E7%BB%84/variables")
tc_json TC-MOCK-052 "不存在分组返回空数组" "length" "0" "$V2"

# ---------- 清理 ----------
api -X DELETE "http://localhost:8080/api/mocks/$MID" > /dev/null
api -X DELETE "http://localhost:8080/api/mocks/$PID2" > /dev/null
api -X PUT "http://localhost:8080/api/groups/E2E/variables" -H "$CT" -d '[]' > /dev/null
echo "--- mock done ---"
