#!/usr/bin/env python3
"""Build the two prototype HTML files from a single shared source.

source : src/shared/*  (AF app: css/core/screens/v2)  +  src/interactive/shell.html
         src/canvas/*  (board shell/engine/pages/v2)
outputs: APIForge-可交互原型.html   APIForge-无限画布.html
"""
import pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
SH = SRC / "shared"

def read(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8") if p.exists() else ""

def fill(tpl: str, mapping: dict) -> str:
    for k, v in mapping.items():
        tpl = tpl.replace("{{" + k + "}}", v)
    return tpl

def build_interactive() -> str:
    shell = read(SRC / "interactive" / "shell.html")
    v2js = "\n".join(read(p) for p in sorted(SH.glob("v2-*.js")))
    v2css = read(SH / "v2.css")
    scripts = ""
    if v2css.strip():
        scripts += '<style id="af-v2-css">\n' + v2css + '\n</style>\n'
    if v2js.strip():
        scripts += '<script id="af-v2" data-af-core>\n' + v2js + '\n</script>'
    html = fill(shell, {
        "AF-CSS": read(SH / "af.css"),
        "AF-PAGE-CSS": read(SH / "page.css"),
        "AF-CORE": read(SH / "af-core.js"),
        "AF-SCREENS-A": read(SH / "screens-a.js"),
        "AF-SCREENS-B": read(SH / "screens-b.js"),
        "AF-SCREENS-C": read(SH / "screens-c.js"),
        "AF-SCREENS-D": read(SH / "screens-d.js"),
        "AF-BOOT": read(SH / "boot.js"),
    })
    # v2 css goes in head, v2 js goes right before af-boot
    if v2css.strip():
        html = html.replace("</head>", scripts.split("<script")[0] + "</head>", 1)
        scripts = scripts[scripts.find("<script"):] if "<script" in scripts else ""
    html = html.replace("<!--AF-SCRIPTS-->", scripts, 1)
    return html

def build_canvas() -> str:
    shell = read(SRC / "canvas" / "shell.html")
    shared_core = "\n".join([
        read(SH / "af-core.js"),
        read(SH / "screens-a.js"),
        read(SH / "screens-b.js"),
        read(SH / "screens-c.js"),
        read(SH / "screens-d.js"),
    ] + [read(p) for p in sorted(SH.glob("v2-*.js"))])
    af_css = read(SH / "af.css") + "\n" + read(SH / "v2.css") + "\n" + read(SRC / "canvas" / "af-overrides.css")
    board_css = read(SRC / "canvas" / "board.css")
    v2_board_css = read(SRC / "canvas" / "board-v2.css")
    if v2_board_css.strip():
        board_css = board_css + "\n" + v2_board_css
    pages_js = read(SRC / "canvas" / "build-pages.js")
    v2_pages_js = read(SRC / "canvas" / "build-pages-v2.js")
    if v2_pages_js.strip():
        pages_js = v2_pages_js
    board_v2_js = read(SRC / "canvas" / "board-v2.js")
    extra_script = ""
    if board_v2_js.strip():
        extra_script = "<script>\n" + board_v2_js + "\n</script>\n"
    html = fill(shell, {
        "BOARD_CSS": board_css,
        "CANVAS_AF_CSS": af_css,
        "CANVAS_AF_CORE": shared_core,
        "CANVAS_ENGINE_JS": read(SRC / "canvas" / "engine.js"),
        "CANVAS_BUILD_JS": pages_js,
    })
    if extra_script:
        html = html.replace("</body>", extra_script + "</body>", 1)
    # canvas-only CSS (e.g. board v2 index/minimap) is appended to board css in board-v2.css
    return html

def main():
    a = build_interactive()
    b = build_canvas()
    (ROOT / "APIForge-可交互原型.html").write_text(a, encoding="utf-8")
    (ROOT / "APIForge-无限画布.html").write_text(b, encoding="utf-8")
    print("built interactive:", len(a), "chars; canvas:", len(b), "chars")

if __name__ == "__main__":
    main()
