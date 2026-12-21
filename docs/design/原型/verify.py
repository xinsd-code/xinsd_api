#!/usr/bin/env python3
"""Verify prototype v2 deliverables.

1) JS syntax of every source part (node --check)
2) Outputs are exactly what build.py produces from src/ (no drift)
3) Both HTML outputs embed the same AF interface source (single source of truth)
"""
import pathlib, re, subprocess, sys, importlib.util

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"

def norm(s):
    return re.sub(r"\s+", "", s)

def js_blocks(html):
    out = []
    for m in re.finditer(r'<script([^>]*)>(.*?)</script>', html, re.S):
        attrs = m.group(1)
        if "data-af-core" in attrs or 'id="af-v2"' in attrs:
            out.append(m.group(2))
    return out

def main():
    ok = True
    # 1) syntax
    js_files = sorted((SRC / "shared").glob("*.js")) + sorted((SRC / "canvas").glob("*.js"))
    for p in js_files:
        r = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
        if r.returncode != 0:
            ok = False
            print("✗ syntax", p.name, r.stderr.strip().splitlines()[:2])
    print("1) node --check:", "OK" if ok else "FAIL", f"({len(js_files)} files)")

    # 2) no drift vs build output
    spec = importlib.util.spec_from_file_location("build", ROOT / "build.py")
    build = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    exp_i = build.build_interactive()
    exp_c = build.build_canvas()
    cur_i = (ROOT / "APIForge-可交互原型.html").read_text(encoding="utf-8")
    cur_c = (ROOT / "APIForge-无限画布.html").read_text(encoding="utf-8")
    same = (norm(exp_i) == norm(cur_i)) and (norm(exp_c) == norm(cur_c))
    if not same:
        ok = False
    print("2) outputs up-to-date with src/:", "OK" if same else "FAIL")

    # 3) shared source equality
    a = norm("".join(js_blocks(cur_i)))
    b = norm("".join(js_blocks(cur_c)))
    # canvas core is one script; interactive has separate scripts; plus canvas doesn't include boot.js
    boot = norm((SRC / "shared" / "boot.js").read_text(encoding="utf-8"))
    # canvas contains identical core+screens+v2; interactive adds boot and extra script tag break is stripped by norm
    contains = a.replace(boot, "") == b
    if not contains:
        ok = False
    print("3) shared AF source identical in both outputs:", "OK" if contains else "FAIL", f"({len(a)} vs {len(b)} chars)")

    print("RESULT:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
