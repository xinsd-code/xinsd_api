#!/bin/bash
# E2E 结果记录库：tc <ID> <名称> <预期> <实际> <是否通过>
RESULTS_DIR="${RESULTS_DIR:-/Users/xinsd/Documents/ths_workspace/xinsd-api/backend/scripts/e2e}"
OUT="${OUT:-$RESULTS_DIR/results.txt}"
COOKIE="/tmp/apiforge-e2e.txt"
BASE="http://localhost:8080"

tc() {
  local id="$1" name="$2" expect="$3" actual="$4" pass="$5"
  echo -e "${id}\t${name}\t${expect}\t${actual}\t${pass}" >> "$OUT"
  if [ "$pass" = "PASS" ]; then echo "PASS $id $name"; else echo "FAIL $id $name | expect=$expect | actual=$actual"; fi
}

# HTTP 请求 + 断言状态码
tc_status() {
  local id="$1" name="$2" expect_status="$3" actual_status="$4"
  if [ "$expect_status" = "$actual_status" ]; then
    tc "$id" "$name" "HTTP $expect_status" "HTTP $actual_status" PASS
  else
    tc "$id" "$name" "HTTP $expect_status" "HTTP $actual_status" FAIL
  fi
}

api() { curl -s -b "$COOKIE" -c "$COOKIE" "$@"; }
api_code() { curl -s -b "$COOKIE" -c "$COOKIE" -o /dev/null -w "%{http_code}" "$@"; }

# 为指定接口签发 12 小时 api-forge-key。用法: issue_key mock|db-api|forward <apiId>
issue_key() {
  api -X POST "$BASE/api/runtime-keys" -H "Content-Type: application/json" -d "{\"kind\":\"$1\",\"apiId\":\"$2\"}" | jq -r '.key // empty'
}

# JSON 断言：tc_json <ID> <名称> <预期描述> <jq表达式> <期望值> <json文档>
tc_json() {
  local id="$1" name="$2" expr="$3" expected="$4" json="$5"
  local actual
  actual=$(echo "$json" | jq -r "$expr" 2>/dev/null)
  if [ "$actual" = "$expected" ]; then
    tc "$id" "$name" "$expr=$expected" "$expr=$actual" PASS
  else
    tc "$id" "$name" "$expr=$expected" "$expr=$actual" FAIL
  fi
}
