#!/usr/bin/env bash
# =============================================================================
# verify-token-mirror.sh
# -----------------------------------------------------------------------------
# 校验 before-after.html 里内联的「令牌镜像」是否与 tokens.css 漂移（明色 + 暗色）。
#
# 背景：before-after.html 需在同一页面并排展示新旧两套视觉，无法直接 <link>
# tokens.css（会污染左栏），因此把右栏用到的 Semantic 令牌值「内联镜像」到
# .new-side（明色）与 .dark-scope（暗色）作用域。这带来静默失准的风险 ——
# 本脚本即为该镜像的守门人。
#
# 做法：
#   1. 解析 tokens.css 的 Primitive 层（--forge-*: oklch(...); /* #HEX */）
#   2. 解析 Semantic 明色层（[data-theme='light']）与暗色层（[data-theme='dark']）
#   3. 读取 before-after.html 两个镜像块中「以 /* 来源表达式 */ 标注」的每个值
#   4. var(--x) 逐层展开、oklch(...) 现场转 sRGB，逐个比对
#   5. 任一漂移 / 无法解析 → 非 0 退出
#
# 用法：./verify-token-mirror.sh
# =============================================================================
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
TOKENS="$DIR/tokens.css"
HTML="$DIR/before-after.html"

[ -f "$TOKENS" ] || { echo "找不到 tokens.css: $TOKENS" >&2; exit 2; }
[ -f "$HTML" ]   || { echo "找不到 before-after.html: $HTML" >&2; exit 2; }

python3 - "$TOKENS" "$HTML" <<'PY'
import re, sys, math

tok = open(sys.argv[1], encoding='utf-8').read()
html = open(sys.argv[2], encoding='utf-8').read()

# ---------- oklch(...) → #RRGGBB ----------
def oklch_to_hex(expr):
    m = re.match(r'oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)', expr)
    if not m:
        return None
    L = float(m.group(1)) / 100.0; C = float(m.group(2)); H = float(m.group(3))
    h = math.radians(H)
    a = C*math.cos(h); b = C*math.sin(h)
    l_ = L + 0.3963377774*a + 0.2158037573*b
    m_ = L - 0.1055613458*a - 0.0638541728*b
    s_ = L - 0.0894841775*a - 1.2914855480*b
    l, m, s = l_**3, m_**3, s_**3
    r  =  4.0767416621*l - 3.3077115913*m + 0.2309699292*s
    g  = -1.2684380046*l + 2.6097574011*m - 0.3413193965*s
    bl = -0.0041960863*l - 0.7034186147*m + 1.7076147010*s
    def g2(c):
        c = max(0.0, min(1.0, c))
        return 12.92*c if c <= 0.0031308 else 1.055*(c**(1/2.4)) - 0.055
    return "#%02X%02X%02X" % (round(g2(r)*255), round(g2(g)*255), round(g2(bl)*255))

# ---------- Primitive 层（主题无关） ----------
prim = {}
for m in re.finditer(
        r'(--forge-[a-z0-9-]+)\s*:\s*([^;{}]+);\s*(?:/\*\s*(#[0-9A-Fa-f]{3,6})\s*\*/)?', tok):
    name, expr, hexc = m.group(1), m.group(2).strip(), m.group(3)
    if expr.startswith('oklch'):
        prim[name] = {'expr': expr, 'hex': hexc}

# ---------- Semantic 层：明色 / 暗色 ----------
def parse_sem_block(selector):
    i = tok.find(selector)
    if i < 0:
        return None
    j = tok.find('{', i)
    k = tok.find('\n}', j)
    out = {}
    for line in tok[j+1:k].splitlines():
        mm = re.match(
            r'\s*(--[a-z0-9-]+)\s*:\s*([^;]+);\s*(?:/\*\s*(#[0-9A-Fa-f]{3,6})\s*\*/)?', line)
        if mm:
            out[mm.group(1)] = {'expr': mm.group(2).strip(), 'hex': mm.group(3)}
    return out

sem = {
    'light': parse_sem_block("[data-theme='light']"),
    'dark':  parse_sem_block("[data-theme='dark']"),
}
for t, blk in sem.items():
    if blk is None:
        print(f"tokens.css 未找到 [data-theme='{t}'] 块", file=sys.stderr); sys.exit(2)

def resolve(name, theme, depth=0):
    """把令牌名解析成 #HEX（var 引用逐层展开，oklch 现场换算）。"""
    if depth > 8:
        return None
    if name in prim:
        return prim[name]['hex'] or oklch_to_hex(prim[name]['expr'])
    table = sem.get(theme, {})
    if name in table:
        e = table[name]['expr']
        if e.startswith('var('):
            ref = re.match(r'var\(\s*(--[a-z0-9-]+)', e)
            return resolve(ref.group(1), theme, depth+1) if ref else None
        if e.startswith('#'):
            return e
        if e.startswith('oklch'):
            return table[name]['hex'] or oklch_to_hex(e)
    return None

def norm(h):
    if not h:
        return None
    h = h.upper()
    return '#' + ''.join(c*2 for c in h[1:]) if len(h) == 4 else h

# ---------- before-after.html 镜像块 ----------
MARKERS = [('局部令牌镜像', 'light'), ('暗色令牌镜像', 'dark')]

def expected_from_source(src, theme):
    s = src.strip()
    if s.startswith('var('):
        ref = re.match(r'var\(\s*(--[a-z0-9-]+)', s)
        return (resolve(ref.group(1), theme) if ref else None), 'tokens.css ' + s
    if s.startswith('oklch'):
        return oklch_to_hex(s), 'tokens.css ' + s
    if s.startswith('#'):
        return s, s
    return None, s

W = 24
print("=" * 92)
print("verify-token-mirror · before-after.html 内联令牌镜像 vs tokens.css v2.1（明色 + 暗色）")
print("=" * 92)

total = ok = 0
drift_all, unresolved_all = [], []

for marker, theme in MARKERS:
    idx = html.find(marker)
    if idx < 0:
        print(f"未找到镜像块标记「{marker}」", file=sys.stderr); sys.exit(2)
    block = html[idx: html.find('}', idx)]
    rows = re.findall(
        r'(--[a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{3,6})\s*;\s*/\*\s*(.+?)\s*\*/', block)
    label = '明色' if theme == 'light' else '暗色'
    print(f"\n【{label}主题镜像 · {len(rows)} 项】")
    print(f"{'令牌':<{W}} {'镜像值':<9} {'期望值':<9} {'结果':<7} 来源")
    print("-" * 92)
    for name, actual, src in rows:
        total += 1
        exp, desc = expected_from_source(src, theme)
        if exp is None:
            mark, keep = "无法解析", True
            unresolved_all.append((label, name, src))
        elif norm(exp) == norm(actual):
            mark, keep = "一致", False
            ok += 1
        else:
            mark, keep = "漂移 ✗", True
            drift_all.append((label, name, norm(actual), norm(exp), src))
        print(f"{name:<{W}} {actual:<9} {str(exp):<9} {mark:<7} {desc}")

print("\n" + "=" * 92)
print(f"合计比对 {total} 项：一致 {ok} · 漂移 {len(drift_all)} · 无法解析 {len(unresolved_all)}")

if drift_all:
    print("\n漂移清单（需同步 before-after.html 或 tokens.css）：")
    for label, name, a, e, s in drift_all:
        print(f"  - [{label}] {name}: 镜像 {a} ≠ tokens.css {e}   （来源 {s}）")
if unresolved_all:
    print("\n无法解析（来源表达式在 tokens.css 中找不到对应定义）：")
    for label, name, s in unresolved_all:
        print(f"  - [{label}] {name}: {s}")

sys.exit(1 if (drift_all or unresolved_all) else 0)
PY
