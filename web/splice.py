"""Rebuild identity-swap.html's app code only: web/*.js (the APP list in build.py) put back into the
committed page, with nothing else touched. The result is what build.py gives when only these
sources changed, so it needs no node_modules and no models. Run `python web/splice.py --check`
to see that the unchanged sources give the committed page byte for byte.

    python web/splice.py [--check] [--out FILE]
"""
import argparse, importlib.util, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("build", os.path.join(HERE, "build.py"))
build = importlib.util.module_from_spec(spec); spec.loader.exec_module(build)

# [old text in the built page, new text in template.html]: what a template change looks like to splice
TEMPLATE_EDITS = [
    ('''      <button id="pick" type="button">Choose folder</button>
      <input id="pickInput" type="file" webkitdirectory multiple hidden>
      <p>or drag the folder here</p>''', None),
    ("<h2>Choose the client folder</h2>", "<h2>Choose the client folder or files</h2>"),
]

_t = open(os.path.join(HERE, "template.html"), encoding="utf-8").read()
_a = _t.index('      <button id="pick"'); _b = _t.index("</p>", _a) + 4
TEMPLATE_EDITS[0] = (TEMPLATE_EDITS[0][0], _t[_a:_b])

def app_block():
    parts = []
    for name in build.APP:
        with open(os.path.join(HERE, name), encoding="utf-8") as fh:
            parts.append("/* ---- %s ---- */\n%s" % (name, fh.read()))
    return build.inline("\n".join(parts))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--check", action="store_true"); ap.add_argument("--out")
    a = ap.parse_args()
    page_path = os.path.join(os.path.dirname(HERE), "identity-swap.html")
    page = open(page_path, encoding="utf-8", newline="").read()
    start_mark = "/* ---- %s ---- */\n" % build.APP[0]
    s = page.index(start_mark)
    last = "/* ---- %s ---- */\n" % build.APP[-1]
    e = page.index("</script>", page.index(last, s))
    new = page[:s] + app_block() + "\n" + page[e:]
    # what a build puts in besides the app: the handwriting face (after the models) and its licence (last)
    # template.html's own changes since the page was last built, put in the same way (each only once)
    tpl = open(os.path.join(HERE, "template.html"), encoding="utf-8").read()
    for old, nw in TEMPLATE_EDITS:
        if nw in tpl and old in new and nw not in new:
            new = new.replace(old, nw, 1)
    if 'id="hand-font"' not in new:
        k = new.index('<script type="text/plain" id="dl-keys">'); k = new.index("</script>\n", k) + len("</script>\n")
        new = new[:k] + '<script type="text/plain" id="hand-font">' + build.hand_font() + "</script>\n" + new[k:]
    if "==== Kalam Regular" not in new:
        k = new.rindex("\n-->\n</body>")
        new = new[:k] + "\n\n" + build.hand_notice() + new[k:]
    if a.check:
        print("identical" if new == page else "DIFFERENT (%d bytes)" % abs(len(new) - len(page))); return 0 if new == page else 1
    open(a.out or page_path, "w", encoding="utf-8", newline="").write(new)
    print("wrote", a.out or page_path, len(new)); return 0
sys.exit(main())
