#!/bin/bash
# 阶段三：API 接入 + DB API（含 Redis 缓存）
source "$(dirname "$0")/e2e-lib.sh"
OUT="/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e/results-client-dbapi.txt"
: > "$OUT"
CT='Content-Type: application/json'

# ================= API 接入 =================
# 必填校验
code=$(api_code -X POST http://localhost:8080/api/api-client -H "$CT" -d '{"name":"E2E缺URL"}')
tc_status TC-CLIENT-002 "name/url/method缺失400" "400" "$code"

# 创建（幂等清理）
OLD=$(api "http://localhost:8080/api/api-client" | jq -r '.[] | select(.name=="E2E-接入测试") | .id' | head -1)
[ -n "$OLD" ] && api -X DELETE "http://localhost:8080/api/api-client/$OLD" > /dev/null
R=$(api -X POST http://localhost:8080/api/api-client -H "$CT" -d '{"name":"E2E-接入测试","url":"http://127.0.0.1:8080/mock/api/test-get","method":"GET","apiGroup":"E2E","description":"e2e","requestHeaders":[{"key":"X-E2E","value":"1"}]}')
CID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-CLIENT-001 "创建成功含id" ".id != null" "true" "$R"

# 部分更新
api -X PUT "http://localhost:8080/api/api-client/$CID" -H "$CT" -d '{"description":"改过的描述"}' -o /dev/null
DESC=$(api "http://localhost:8080/api/api-client/$CID" | jq -r '.description')
URL=$(api "http://localhost:8080/api/api-client/$CID" | jq -r '.url')
tc TC-CLIENT-003 "部分PUT仅覆盖传入字段" "desc改URL留" "$DESC|$URL" "$([ "$DESC" = "改过的描述" ] && echo "$URL" | grep -q "mock/api/test-get" && echo PASS || echo FAIL)"

# 发布 v1 → 相同内容 400 → v2
code=$(api_code -X POST "http://localhost:8080/api/api-client/$CID/versions" -H "$CT" -d '{"comment":"v1"}')
tc_status TC-CLIENT-040a "发布v1" "200" "$code"
code=$(api_code -X POST "http://localhost:8080/api/api-client/$CID/versions" -H "$CT" -d '{"comment":"dup"}')
tc_status TC-CLIENT-041 "相同内容重复发布400" "400" "$code"
api -X PUT "http://localhost:8080/api/api-client/$CID" -H "$CT" -d '{"description":"v2改动"}' -o /dev/null
code=$(api_code -X POST "http://localhost:8080/api/api-client/$CID/versions" -H "$CT" -d '{"comment":"v2"}')
tc_status TC-CLIENT-040b "改动后发布v2" "200" "$code"
VL=$(api "http://localhost:8080/api/api-client/$CID/versions")
N=$(echo "$VL" | jq 'length')
tc TC-CLIENT-040c "版本数=2" "2" "$N" "$([ "$N" = "2" ] && echo PASS || echo FAIL)"
# 快照口径不含 sample（给 sample 后发布对比）
VID=$(echo "$VL" | jq -r '.[0].id')
VD=$(api "http://localhost:8080/api/api-client/$CID/versions/$VID")
tc_json TC-CLIENT-042a "版本快照含核心字段" ".config.name" "E2E-接入测试" "$VD"

# sample 部分置空
api -X PUT "http://localhost:8080/api/api-client/$CID" -H "$CT" -d '{"sample":{"status":200,"data":{"a":1}}}' -o /dev/null
S=$(api "http://localhost:8080/api/api-client/$CID" | jq -c '.sample')
tc TC-CLIENT-022a "sample 保存" "含a=1" "$S" "$(echo "$S" | grep -q '"a":1' && echo PASS || echo FAIL)"
api -X PUT "http://localhost:8080/api/api-client/$CID" -H "$CT" -d '{"sample":null}' -o /dev/null
S2=$(api "http://localhost:8080/api/api-client/$CID" | jq '.sample')
tc TC-CLIENT-023a "sample 置空为null" "null" "$S2" "$([ "$S2" = "null" ] && echo PASS || echo FAIL)"

# 版本 restore 不产生新版本
V2ID=$(echo "$VL" | jq -r '.[0].versionId // .[0].id')
code=$(api_code -X POST "http://localhost:8080/api/api-client/$CID/versions/$V2ID/restore")
tc_status TC-CLIENT-043a "restore成功" "200" "$code"
N2=$(api "http://localhost:8080/api/api-client/$CID/versions" | jq 'length')
tc TC-CLIENT-043b "restore后版本数不变" "2" "$N2" "$([ "$N2" = "2" ] && echo PASS || echo FAIL)"

# 删除
code=$(api_code -X DELETE "http://localhost:8080/api/api-client/$CID")
tc_status TC-CLIENT-006b "删除无引用接口成功" "200" "$code"

# ================= DB API =================
INSTANCES=$(api http://localhost:8080/api/database-instances)
MYSQL_ID=$(echo "$INSTANCES" | jq -r '.[] | select(.type=="mysql") | .id' | head -1)
REDIS_ID=$(echo "$INSTANCES" | jq -r '.[] | select(.type=="redis") | .id' | head -1)

# 方法白名单
code=$(api_code -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-PUT","path":"/e2e-db-put","method":"PUT","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT 1"}')
tc_status TC-DBAPI-002 "PUT方法400" "400" "$code"

# path 必须以 / 开头 + 缺数据源
code=$(api_code -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-路径","path":"nodash","method":"GET","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT 1"}')
tc_status TC-DBAPI-003a "path不以/开头400" "400" "$code"
code=$(api_code -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-无源","path":"/e2e-nosrc","method":"GET","sqlTemplate":"SELECT 1"}')
tc_status TC-DBAPI-003b "缺数据源400" "400" "$code"

# 幂等清理
for p in "/e2e-db-tc" "/e2e-db-cache"; do
  DID=$(api http://localhost:8080/api/db-apis | jq -r --arg p "$p" '.[] | select(.path==$p) | .id' | head -1)
  [ -n "$DID" ] && api -X DELETE "http://localhost:8080/api/db-apis/$DID" > /dev/null
done

# 创建 DB API（MySQL）
R=$(api -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-DB测试","path":"/e2e-db-tc","method":"GET","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT {{n}} AS v","customParams":[{"key":"n","type":"integer","defaultValue":"1"}]}')
DBID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-DBAPI-001 "DB API 创建成功" ".id != null" "true" "$R"
DBKEY=$(issue_key db-api "$DBID")
dbcurl() { curl -H "api-forge-key: $DBKEY" "$@"; }

# path 重复
code=$(api_code -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-重复","path":"/e2e-db-tc","method":"GET","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT 1"}')
tc_status TC-DBAPI-004 "path重复400" "400" "$code"

# RT 执行：入参 n=7
B=$(dbcurl -s "http://localhost:8080/db-api/e2e-db-tc?n=7")
tc_json TC-DBAPI-020a "RT执行入参生效" ".data[0].v" "7" "$B"
# 缺参用默认值
B=$(dbcurl -s "http://localhost:8080/db-api/e2e-db-tc")
tc_json TC-DBAPI-020b "缺参用默认值" ".data[0].v" "1" "$B"
# 类型强转
code=$(dbcurl -s -o /dev/null -w "%{http_code}" "http://localhost:8080/db-api/e2e-db-tc?n=abc")
tc_status TC-DBAPI-022 "integer参数传非数字400" "400" "$code"
# 未匹配 404 信封
E=$(dbcurl -s "http://localhost:8080/db-api/e2e-nomatch")
tc_json TC-DBAPI-020c "密钥无权访问该路径" ".error" "api-forge-key 无权访问该接口" "$E"

# Redis 缓存
R=$(api -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-DB缓存","path":"/e2e-db-cache","method":"GET","databaseInstanceId":"'"$MYSQL_ID"'","sqlTemplate":"SELECT 42 AS c","redisConfig":{"enabled":true,"instanceId":"'"$REDIS_ID"'","keyRule":"e2e-cache-{{n}}","expireSeconds":120},"customParams":[{"key":"n","type":"integer","defaultValue":"1"}]}')
CACHE_ID=$(echo "$R" | jq -r '.id // empty')
tc_json TC-DBAPI-040a "带缓存DB API创建" ".id != null" "true" "$R"
CACHEKEY=$(issue_key db-api "$CACHE_ID")
cachecurl() { curl -H "api-forge-key: $CACHEKEY" "$@"; }
H1=$(cachecurl -s -D - -o /dev/null "http://localhost:8080/db-api/e2e-db-cache?n=5" | grep -i "X-DB-API-Cache:" | tr -d '\r')
tc TC-DBAPI-040b "首次调用cache头(miss或written)" "miss|written" "$H1" "$(echo "$H1" | grep -qiE "miss|written" && echo PASS || echo FAIL)"
H2=$(cachecurl -s -D - -o /dev/null "http://localhost:8080/db-api/e2e-db-cache?n=5" | grep -i "X-DB-API-Cache:" | tr -d '\r')
tc TC-DBAPI-040c "二次调用cache hit" "hit" "$H2" "$(echo "$H2" | grep -qi "hit" && echo PASS || echo FAIL)"
H3=$(cachecurl -s -D - "http://localhost:8080/db-api/e2e-db-cache?n=5" | grep -i "X-DB-API-Cache-Key" | tr -d '\r' | sed 's/.*: //')
DECODED=$(python3 -c "import urllib.parse,sys; print(urllib.parse.unquote('$H3'))")
tc TC-DBAPI-040d "缓存key=接口ID:keyRule" "$CACHE_ID:e2e-cache-5" "$DECODED" "$([ "$DECODED" = "$CACHE_ID:e2e-cache-5" ] && echo PASS || echo FAIL)"
# 调试跳过缓存
DBG=$(api -X POST http://localhost:8080/api/db-apis/execute -H "$CT" -d '{"config":'"$(api "http://localhost:8080/api/db-apis/$CACHE_ID" | jq -c '.')"', "runParams":{"n":5}}')
SKIPPED=$(echo "$DBG" | jq -r '._meta.cache.reason // empty')
tc TC-DBAPI-041 "调试跳过缓存(reason=debug)" "debug" "$SKIPPED" "$(echo "$SKIPPED" | grep -q "debug" && echo PASS || echo FAIL)"
# 更新后缓存清理
api -X PUT "http://localhost:8080/api/db-apis/$CACHE_ID" -H "$CT" -d '{"sqlTemplate":"SELECT 43 AS c"}' -o /dev/null
H4=$(cachecurl -s -D - -o /dev/null "http://localhost:8080/db-api/e2e-db-cache?n=5" | grep -i "X-DB-API-Cache:" | tr -d '\r')
tc TC-DBAPI-042 "更新配置后缓存被清理(重新written)" "written" "$H4" "$(echo "$H4" | grep -qi "written" && echo PASS || echo FAIL)"
B=$(cachecurl -s "http://localhost:8080/db-api/e2e-db-cache?n=5")
tc_json TC-DBAPI-042b "更新后新SQL生效" ".data[0].c" "43" "$B"

# Redis 取数白名单（用平台 Redis 实例）
if [ -n "$REDIS_ID" ] && [ "$REDIS_ID" != "null" ]; then
  R=$(api -X POST http://localhost:8080/api/db-apis -H "$CT" -d '{"name":"E2E-Redis取数","path":"/e2e-db-redis","method":"GET","databaseInstanceId":"'"$REDIS_ID"'","sqlTemplate":"MGET e2e-k1"}')
  RID=$(echo "$R" | jq -r '.id // empty')
  REDISKEY=$(issue_key db-api "$RID")
  # 写入测试 key（经 proxy 或直接 redis-cli）
  redis-cli -p 6379 SET e2e-k1 hello-e2e > /dev/null 2>&1
  B=$(curl -s -H "api-forge-key: $REDISKEY" "http://localhost:8080/db-api/e2e-db-redis")
  tc TC-DBAPI-023a "Redis白名单命令执行" "含hello-e2e" "$B" "$(echo "$B" | grep -q "hello-e2e" && echo PASS || echo FAIL)"
  # 白名单外命令
  api -X PUT "http://localhost:8080/api/db-apis/$RID" -H "$CT" -d '{"sqlTemplate":"FLUSHALL"}' -o /dev/null
  code=$(curl -s -o /dev/null -w "%{http_code}" -H "api-forge-key: $REDISKEY" "http://localhost:8080/db-api/e2e-db-redis")
  tc_status TC-DBAPI-023b "白名单外命令拒绝" "400" "$code"
  api -X DELETE "http://localhost:8080/api/db-apis/$RID" > /dev/null
  redis-cli -p 6379 DEL e2e-k1 > /dev/null 2>&1
fi

# 清理
api -X DELETE "http://localhost:8080/api/db-apis/$DBID" > /dev/null
api -X DELETE "http://localhost:8080/api/db-apis/$CACHE_ID" > /dev/null
echo "--- client+dbapi done ---"
