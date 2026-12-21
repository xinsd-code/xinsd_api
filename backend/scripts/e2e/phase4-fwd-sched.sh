#!/bin/bash
# 阶段四：API 编排 + 定时任务
source "$(dirname "$0")/e2e-lib.sh"
OUT="/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e/results-fwd-sched.txt"
: > "$OUT"
CT='Content-Type: application/json'
REDIS_ID=$(api http://localhost:8080/api/database-instances | jq -r '.[] | select(.type=="redis") | .id' | head -1)

# ---------- 准备目标 mock ----------
api http://localhost:8080/api/mocks | jq -r '.[] | select(.path=="/e2e-fwd-target" or .path=="/e2e-sched-target") | .id' | while read id; do api -X DELETE "http://localhost:8080/api/mocks/$id" > /dev/null; done
TR=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-编排目标","path":"/e2e-fwd-target","method":"POST","responseBody":"{\"origin\":\"mock\",\"n\":\"{{n}}\"}","requestParams":[{"key":"n","value":"1"}]}')
TID=$(echo "$TR" | jq -r '.id // empty')

# ---------- 编排 ----------
code=$(api_code -X POST http://localhost:8080/api/forwards -H "$CT" -d '{"name":"E2E缺target"}')
tc_status TC-FWD-002a "forward必填缺失400" "400" "$code"
OLD=$(api http://localhost:8080/api/forwards | jq -r '.[] | select(.path=="/e2e-fwd-tc") | .id')
echo "$OLD" | while read id; do [ -n "$id" ] && api -X DELETE "http://localhost:8080/api/forwards/$id" > /dev/null; done
R=$(api -X POST http://localhost:8080/api/forwards -H "$CT" -d '{"name":"E2E-编排基础","path":"/e2e-fwd-tc","method":"POST","targetType":"mock","targetId":"'"$TID"'","customParams":[{"key":"n","type":"string","defaultValue":"1"}]}')
FID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-FWD-001a "编排创建成功" ".id != null" "true" "$R"
code=$(api_code -X POST http://localhost:8080/api/forwards -H "$CT" -d '{"name":"E2E-重复","path":"/e2e-fwd-tc","method":"POST","targetType":"mock","targetId":"'"$TID"'"}')
tc_status TC-FWD-003 "path重复400" "400" "$code"
# fetch 上限（3 fetch 保存 → 400）
code=$(api_code -X POST http://localhost:8080/api/forwards -H "$CT" -d '{"name":"E2E-三fetch","path":"/e2e-fwd-3fetch","method":"POST","targetType":"mock","targetId":"'"$TID"'","orchestration":{"nodes":[{"id":"f1","type":"fetch","config":{"targetType":"mock","targetId":"'"$TID"'"}},{"id":"f2","type":"fetch","config":{"targetType":"mock","targetId":"'"$TID"'"}},{"id":"f3","type":"fetch","config":{"targetType":"mock","targetId":"'"$TID"'"}},{"id":"out","type":"output","config":{}}],"edges":[]}}')
tc_status TC-FWD-021 "fetch节点超过2个400" "400" "$code"
# RT 转发
FKEY=$(issue_key forward "$FID")
B=$(curl -s -X POST "http://localhost:8080/api-forward/e2e-fwd-tc" -H "$CT" -H "api-forge-key: $FKEY" -d '{}')
tc_json TC-FWD-040a "RT转发mock目标" ".origin" "mock" "$B"

# 编排引擎（orchestrate 顶层契约）：map 节点
ORCH=$(api -X POST http://localhost:8080/api/forwards/orchestrate -H "$CT" -d '{"orchestration":{"nodes":[{"id":"__input__","type":"input","config":{}},{"id":"m1","type":"map","config":{"mappings":[{"from":"origin","to":"src"}]}},{"id":"__output__","type":"output","config":{}}],"edges":[{"source":"__input__","target":"m1"},{"source":"m1","target":"__output__"}]},"sampleData":{"origin":"mock","x":1},"runParams":{},"mode":"full"}')
tc_json TC-FWD-023a "编排map节点生效" ".result.src" "mock" "$ORCH"
# filter 节点
FILT=$(api -X POST http://localhost:8080/api/forwards/orchestrate -H "$CT" -d '{"orchestration":{"nodes":[{"id":"__input__","type":"input","config":{}},{"id":"f1","type":"filter","config":{"fields":["keep"],"mode":"include"}},{"id":"__output__","type":"output","config":{}}],"edges":[{"source":"__input__","target":"f1"},{"source":"f1","target":"__output__"}]},"sampleData":{"keep":1,"drop":2},"mode":"full"}')
tc TC-FWD-022a "filter include 字段筛选" '{"keep":1}' "$(echo "$FILT" | jq -c '.result')" "$([ "$(echo "$FILT" | jq -c '.result')" = '{"keep":1}' ] && echo PASS || echo FAIL)"
# 单节点调试
SINGLE=$(api -X POST http://localhost:8080/api/forwards/orchestrate -H "$CT" -d '{"orchestration":{"nodes":[{"id":"__input__","type":"input","config":{}},{"id":"m1","type":"map","config":{"mappings":[{"from":"origin","to":"src"}]}},{"id":"__output__","type":"output","config":{}}],"edges":[]},"sampleData":{"origin":"mock"},"mode":"single","nodeId":"m1"}')
tc_json TC-FWD-028b "单节点调试执行" ".result.src" "mock" "$SINGLE"

# SSRF：fetch http 内网（orchestration 内 fetch url）
SSRF=$(api -X POST http://localhost:8080/api/forwards/orchestrate -H "$CT" -d '{"orchestration":{"nodes":[{"id":"__input__","type":"input","config":{}},{"id":"h1","type":"fetch","config":{"sourceType":"http","url":"http://127.0.0.1:9200/"}},{"id":"__output__","type":"output","config":{}}],"edges":[{"source":"__input__","target":"h1"},{"source":"h1","target":"__output__"}]},"sampleData":{},"mode":"full"}')
tc TC-FWD-046a "SSRF内网拦截" "含拒绝文案" "$(echo "$SSRF" | head -c 120)" "$(echo "$SSRF" | grep -qiE "内网|私网|拒绝|不允许|拦截" && echo PASS || echo FAIL)"

# 版本
code=$(api_code -X POST "http://localhost:8080/api/forwards/$FID/versions" -H "$CT" -d '{"comment":"v1"}')
tc_status TC-FWD-044a "编排发布v1" "200" "$code"
VL=$(api "http://localhost:8080/api/forwards/$FID/versions")
VID=$(echo "$VL" | jq -r '.[0].id // .[0].versionId')
code=$(api_code -X DELETE "http://localhost:8080/api/forwards/$FID/versions/$VID")
tc_status TC-FWD-045 "生效版本删除400" "400" "$code"
code=$(api_code -X POST "http://localhost:8080/api/forwards/$FID/versions/$VID/restore")
tc_status TC-FWD-044b "restore写回编辑区" "200" "$code"
api -X DELETE "http://localhost:8080/api/forwards/$FID" > /dev/null

# ---------- 定时任务 ----------
code=$(api_code -X POST http://localhost:8080/api/scheduled-tasks -H "$CT" -d '{"name":"E2E-cron错","cron":"0 0 5 * *","apiType":"mock","apiId":"x"}')
tc_status TC-SCHED-002a "5段Cron被拒" "400" "$code"
code=$(api_code -X POST http://localhost:8080/api/scheduled-tasks -H "$CT" -d '{"name":"E2E-cron错2","cron":"0 0 5 * * *","apiType":"mock","apiId":"x"}')
tc_status TC-SCHED-002b "日周均无?被拒" "400" "$code"
# 无 sink → 400（产品预期：必须启用入库或缓存）
TRP=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-无sink探针","path":"/e2e-nosink","method":"GET","responseBody":"{}"}')
TIDP=$(echo "$TRP" | jq -r '.id // empty')
code=$(api_code -X POST http://localhost:8080/api/scheduled-tasks -H "$CT" -d '{"name":"E2E-无sink","cron":"0 0 5 * * ?","apiType":"mock","apiId":"'"$TIDP"'"}')
tc_status TC-SCHED-001pre "无sink创建被拒(产品规则)" "400" "$code"
api -X DELETE "http://localhost:8080/api/mocks/$TIDP" > /dev/null

TR2=$(api -X POST http://localhost:8080/api/mocks -H "$CT" -d '{"name":"E2E-调度目标","path":"/e2e-sched-target","method":"GET","responseBody":"{\"ok\":7}"}')
TID2=$(echo "$TR2" | jq -r '.id // empty')
R=$(api -X POST http://localhost:8080/api/scheduled-tasks -H "$CT" -d '{"name":"E2E-调度任务","cron":"0 0 5 * * ?","apiType":"mock","apiId":"'"$TID2"'","enabled":true,"description":"e2e","jobHandler":"scheduledApiTask","redisSink":{"enabled":true,"instanceId":"'"$REDIS_ID"'","key":"e2e-sched-{{response.ok}}","expireSeconds":60,"mappings":[{"column":"v","source":"response.ok"}]}}')
SID=$(echo "$R" | jq -r '.id // .task.id // empty')
tc_json TC-SCHED-001a "任务创建成功(带redisSink)" ".id != null" "true" "$R"

UPD=$(api -X PUT "http://localhost:8080/api/scheduled-tasks/$SID" -H "$CT" -d '{"name":"E2E-调度任务","cron":"0 0 5 * * ?","apiType":"mock","apiId":"'"$TID2"'","enabled":true,"description":"e2e-v1","jobHandler":"scheduledApiTask","redisSink":{"enabled":true,"instanceId":"'"$REDIS_ID"'","key":"e2e-sched-{{response.ok}}","expireSeconds":60,"mappings":[{"column":"v","source":"response.ok"}]},"versionComment":"v1"}')
tc_json TC-SCHED-006a "更新任务保存版本v1" ".versionSaved" "true" "$UPD"
UPD2=$(api -X PUT "http://localhost:8080/api/scheduled-tasks/$SID" -H "$CT" -d '{"name":"E2E-调度任务","cron":"0 0 5 * * ?","apiType":"mock","apiId":"'"$TID2"'","enabled":true,"description":"e2e-v1","jobHandler":"scheduledApiTask","redisSink":{"enabled":true,"instanceId":"'"$REDIS_ID"'","key":"e2e-sched-{{response.ok}}","expireSeconds":60,"mappings":[{"column":"v","source":"response.ok"}]},"versionComment":"dup"}')
tc_json TC-SCHED-006b "相同内容不重复发布" ".versionSaved" "false" "$UPD2"

DBG=$(api -X POST http://localhost:8080/api/scheduled-tasks/debug -H "$CT" -d '{"apiType":"mock","apiId":"'"$TID2"'","runParams":{}}')
tc_json TC-SCHED-020a "调试返回响应" ".response != null" "true" "$DBG"

code=$(api_code -X POST "http://localhost:8080/api/scheduled-tasks/$SID/run")
tc_status TC-SCHED-024a "手动执行" "200" "$code"
LAST=$(api "http://localhost:8080/api/scheduled-tasks/$SID" | jq -r '.lastRunStatus // empty')
tc TC-SCHED-024b "执行状态回写" "success" "$LAST" "$([ "$LAST" = "success" ] && echo PASS || echo FAIL)"
KV=$(redis-cli -p 6379 GET "e2e-sched-7" 2>/dev/null)
tc TC-SCHED-024c "sink写入Redis" "含7" "$KV" "$(echo "$KV" | grep -q "7" && echo PASS || echo FAIL)"
redis-cli -p 6379 DEL "e2e-sched-7" > /dev/null 2>&1

code=$(api_code -X DELETE "http://localhost:8080/api/scheduled-tasks/$SID")
tc_status TC-SCHED-008a "删除任务" "200" "$code"
api -X DELETE "http://localhost:8080/api/mocks/$TID2" > /dev/null

# 原生任务列表（结构验证）
NATIVE=$(api "http://localhost:8080/api/scheduled-tasks/xxl-jobs" | head -c 60)
tc TC-SCHED-042a "原生任务列表可查" "HTTP200含JSON" "$NATIVE" "$(echo "$NATIVE" | grep -q '{' && echo PASS || echo FAIL)"

api -X DELETE "http://localhost:8080/api/mocks/$TID" > /dev/null
echo "--- fwd+sched done ---"
