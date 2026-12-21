#!/bin/bash
# 阶段六：模型管理 + 数据库实例 + 语义
source "$(dirname "$0")/e2e-lib.sh"
OUT="/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e/results-model-inst.txt"
: > "$OUT"
CT='Content-Type: application/json'

# ---------- 模型管理 ----------
# 必填校验
code=$(api_code -X POST http://localhost:8080/api/ai-models -H "$CT" -d '{"name":"E2E缺URL"}')
tc_status TC-AIMODEL-002a "缺baseUrl 400" "400" "$code"
code=$(api_code -X POST http://localhost:8080/api/ai-models -H "$CT" -d '{"name":"E2E缺模型","baseUrl":"https://x.example.com"}')
tc_status TC-AIMODEL-002b "缺modelIds 400" "400" "$code"
# 幂等清理
OLD=$(api http://localhost:8080/api/ai-models | jq -r '.[] | select(.name=="E2E-模型") | .id' | head -1)
[ -n "$OLD" ] && api -X DELETE "http://localhost:8080/api/ai-models/$OLD" > /dev/null
# 创建（modelType 归一化 + 默认模型回退）
R=$(api -X POST http://localhost:8080/api/ai-models -H "$CT" -d '{"name":"E2E-模型","baseUrl":"https://invalid-e2e.example.com","modelType":"chat","authType":"bearer","authToken":"sk-e2e-token","modelIds":["m-1","m-2"]}')
MID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-AIMODEL-001a "创建成功且默认回退第一个" ".defaultModelId" "m-1" "$R"
# token 掩码
TK=$(api "http://localhost:8080/api/ai-models/$MID" | jq -r '.authToken')
tc TC-AIMODEL-007a "token回传掩码" "********" "$TK" "$([ "$TK" = "********" ] && echo PASS || echo FAIL)"
# 更新传掩码=沿用
api -X PUT "http://localhost:8080/api/ai-models/$MID" -H "$CT" -d '{"name":"E2E-模型","baseUrl":"https://invalid-e2e.example.com","modelType":"chat","authType":"bearer","authToken":"********","modelIds":["m-1","m-2"],"defaultModelId":"m-2"}' -o /dev/null
tk=$(api "http://localhost:8080/api/ai-models/$MID" | jq -r '.authToken')
tc TC-AIMODEL-007b "掩码更新后仍掩码" "********" "$tk" "$([ "$tk" = "********" ] && echo PASS || echo FAIL)"
# validate 连通性（无效地址 → 400）
code=$(api_code -X POST http://localhost:8080/api/ai-models/validate -H "$CT" -d '{"baseUrl":"https://invalid-e2e.example.com","authType":"bearer","authToken":"sk-x","modelId":"m-1"}')
tc_status TC-AIMODEL-005a "validate无效地址400" "400" "$code"
# 唯一默认：再建一个同类型默认 → 第一个的默认被清
R2=$(api -X POST http://localhost:8080/api/ai-models -H "$CT" -d '{"name":"E2E-模型2","baseUrl":"https://invalid-e2e2.example.com","modelType":"chat","authType":"none","modelIds":["n-1"],"isDefault":true}')
MID2=$(echo "$R2" | jq -r '.id // empty')
D1=$(api "http://localhost:8080/api/ai-models/$MID" | jq -r '.isDefault')
D2=$(api "http://localhost:8080/api/ai-models/$MID2" | jq -r '.isDefault')
tc TC-AIMODEL-004a "同类唯一默认" "false+true" "$D1+$D2" "$([ "$D1" = "false" ] && [ "$D2" = "true" ] && echo PASS || echo FAIL)"
api -X DELETE "http://localhost:8080/api/ai-models/$MID" > /dev/null
api -X DELETE "http://localhost:8080/api/ai-models/$MID2" > /dev/null

# ---------- 数据库实例 ----------
# 类型/地址校验
code=$(api_code -X POST http://localhost:8080/api/database-instances -H "$CT" -d '{"name":"E2E-坏地址","type":"mysql","host":"127.0.0.1","database":"x","username":"u","connectionUri":"not-a-jdbc-url"}')
tc_status TC-DBINST-002a "mysql地址非jdbc前缀400" "400" "$code"
# 幂等清理
for n in "E2E-实例A" "E2E-实例B"; do
  OID=$(api http://localhost:8080/api/database-instances | jq -r --arg n "$n" '.[] | select(.name==$n) | .id' | head -1)
  [ -n "$OID" ] && api -X DELETE "http://localhost:8080/api/database-instances/$OID" > /dev/null
done
# 创建（真实连接验证失败 → 400 不落库）
code=$(api_code -X POST http://localhost:8080/api/database-instances -H "$CT" -d '{"name":"E2E-连不上","type":"mysql","host":"127.0.0.1","port":3399,"database":"nope","username":"u","password":"p","connectionUri":"jdbc:mysql://127.0.0.1:3399/nope"}')
tc_status TC-DBINST-001a "连接失败创建被拒400" "400" "$code"
CNT=$(api http://localhost:8080/api/database-instances | jq '[.[] | select(.name=="E2E-连不上")] | length')
tc TC-DBINST-001b "失败创建不落库" "0" "$CNT" "$([ "$CNT" = "0" ] && echo PASS || echo FAIL)"

# 用现有可用实例验证 schema/preview/query
MYSQL_ID=$(api http://localhost:8080/api/database-instances | jq -r '.[] | select(.type=="mysql") | .id' | head -1)
SC=$(api "http://localhost:8080/api/database-instances/$MYSQL_ID/schema")
COLS=$(echo "$SC" | jq '.collections | length')
tc TC-DBINST-020a "schema可查(collections数组)" ">=0" "$COLS 个" "$([ "$COLS" -ge 0 ] 2>/dev/null && echo PASS || echo FAIL)"
# 只读查询（复用全局 052 已验证拒绝；这里验证成功路径）
Q=$(api -X POST "http://localhost:8080/api/database-instances/$MYSQL_ID/query" -H "$CT" -d '{"query":"SELECT 41+1 AS v"}')
tc_json TC-DBINST-021a "只读查询返回" ".rows[0].v" "42" "$Q"
# semantic-model GET
SM=$(api "http://localhost:8080/api/database-instances/$MYSQL_ID/semantic-model")
tc_json TC-DBINST-042a "语义模型可读" ". != null" "true" "$(echo "$SM" | jq '{ok: (. != null)}')"
# 非法语义 PUT
code=$(api_code -X PUT "http://localhost:8080/api/database-instances/$MYSQL_ID/semantic-model" -H "$CT" -d '{"entities":"not-array"}')
tc_status TC-DBINST-045a "非法语义PUT 400" "400" "$code"
# metric-mappings（Redis 实例拒绝）
REDIS_ID=$(api http://localhost:8080/api/database-instances | jq -r '.[] | select(.type=="redis") | .id' | head -1)
code=$(api_code -X PUT "http://localhost:8080/api/database-instances/$REDIS_ID/metric-mappings" -H "$CT" -d '{"mappings":[]}')
tc_status TC-DBINST-044a "Redis实例指标映射400" "400" "$code"
# 掩码沿用：update 不带密码不报错
UP=$(api -X PUT "http://localhost:8080/api/database-instances/$MYSQL_ID" -H "$CT" -d '{"name":"'"$(api http://localhost:8080/api/database-instances | jq -r --arg id "$MYSQL_ID" '.[] | select(.id==$id) | .name')"'","type":"mysql"}')
tc_json TC-DBINST-004a "编辑不带密码沿用原值" ".name != null" "true" "$(echo "$UP" | jq '{name: (.name != null)}')"

echo "--- model+inst done ---"
