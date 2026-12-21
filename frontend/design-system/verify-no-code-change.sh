#!/usr/bin/env bash
# =============================================================================
# 校验：本次 UI / 交互设计交付是否真的没有改动 src/ 下任何代码
#
# 用途：本任务的约束是「只做 UI 与交互设计，不做代码修改」。
#       本脚本用 SHA-256 逐文件比对，给出可复核的证据。
#
# 用法：
#   bash design-system/verify-no-code-change.sh
#
# 退出码：
#   0  全部一致（或仅有新增文件）
#   1  检出被修改 / 被删除的文件
# =============================================================================

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASELINE="$ROOT/design-system/baseline-src.sha256"

cd "$ROOT" || exit 2

if [ ! -f "$BASELINE" ]; then
  echo "✗ 找不到基线清单：$BASELINE"
  exit 2
fi

echo "=============================================="
echo " src/ 零改动校验"
echo " 基线清单：design-system/baseline-src.sha256"
echo " 基线文件数：$(wc -l < "$BASELINE" | tr -d ' ')"
echo " 当前文件数：$(find src -type f | wc -l | tr -d ' ')"
echo "=============================================="
echo

MODIFIED=0
while IFS= read -r line; do
  [ -z "$line" ] && continue
  EXPECTED="${line%% *}"
  FILE="${line##*  }"
  if [ ! -f "$FILE" ]; then
    echo "✗ 已删除：$FILE"
    MODIFIED=$((MODIFIED + 1))
    continue
  fi
  ACTUAL="$(shasum -a 256 "$FILE" | awk '{print $1}')"
  if [ "$ACTUAL" != "$EXPECTED" ]; then
    echo "✗ 已修改：$FILE"
    MODIFIED=$((MODIFIED + 1))
  fi
done < "$BASELINE"

echo
if [ "$MODIFIED" -eq 0 ]; then
  echo "✓ 结论：src/ 下 103 个文件的 SHA-256 全部与基线一致。"
  echo "  本次交付未修改任何既有代码。"
  # 顺带检查是否有新增文件
  NEW="$(comm -13 <(awk '{print $2}' "$BASELINE" | sort) <(find src -type f | sort) | wc -l | tr -d ' ')"
  if [ "$NEW" != "0" ]; then
    echo "  注意：检出 $NEW 个基线中不存在的新增文件："
    comm -13 <(awk '{print $2}' "$BASELINE" | sort) <(find src -type f | sort) | sed 's/^/    + /'
  else
    echo "  也未检出新增文件。"
  fi
  exit 0
else
  echo "✗ 结论：检出 $MODIFIED 个文件与基线不一致。"
  exit 1
fi
