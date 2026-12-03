#!/usr/bin/env python3
"""Screenshot an arcazooly page in headless Firefox and report its JavaScript errors.

    .claude/scripts/shot.py <page> <out.png> [--dark] [--touch] [--size 1100x700] [--query 't=5'] [--eval test.js]

<page> is relative to the repo root, e.g. index.html or glider/index.html.

What it does, so the result can be trusted:
- Builds a throwaway site root: the repo, plus theme.css, ui-tabs.js and site-footer.js from
  the sibling morezagolchin.github.io checkout (the pages link them as /theme.css etc.).
  Set ARCAZOOLY_SITE to use another checkout.
- Injects a tiny harness into a copy of the page (the repo is never touched):
  * an error catcher at the top of <head>;
  * your --eval file, run after the page's own scripts. It can read and call the page's
    top-level functions and variables (newGame, update, state, …) because pages use plain
    scripts. Set window.__report = '…' to print values back;
  * a capture step that swaps each <canvas> for an <img> of its pixels. Headless Firefox
    does not paint WebGL canvases into screenshots, so without this 3D games look blank.
- Prints every "[shot] …" line the page dumped: errors, your report, and canvas sizes.

Only what happens synchronously during page load is captured. To test gameplay, drive the
game from --eval: e.g. setState('running'); for (...) update(1 / 120); render();
Exit code is 1 if the page threw an error, else 0.
"""

import argparse
import http.server
import os
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = Path(os.environ.get("ARCAZOOLY_SITE", ROOT.parent / "morezagolchin.github.io"))

HEAD_HARNESS = """<script>
  window.__errors = [];
  addEventListener('error', (e) => window.__errors.push(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => window.__errors.push(`unhandled rejection: ${e.reason}`));
</script>"""

TAIL_HARNESS = """<script>
  (async () => {
    // A test that needs time (offline audio rendering) sets window.__wait to a promise.
    if (window.__wait) {
      try {
        await window.__wait;
      } catch (e) {
        window.__errors.push(`__wait rejected: ${e}`);
      }
    }
    const out = (line) => dump(`[shot] ${line}\\n`);
    for (const canvas of document.querySelectorAll('canvas')) {
      try {
        const box = canvas.getBoundingClientRect();
        const img = new Image();
        img.src = canvas.toDataURL();
        img.style.cssText = `display:block;width:${box.width}px;height:${box.height}px;border-radius:${getComputedStyle(canvas).borderRadius}`;
        out(`canvas #${canvas.id || '?'} ${canvas.width}x${canvas.height} captured`);
        canvas.replaceWith(img);
      } catch (e) {
        out(`canvas #${canvas.id || '?'} not captured: ${e}`);
      }
    }
    if (window.__report !== undefined) out(`report: ${window.__report}`);
    for (const e of window.__errors) out(`ERROR: ${e}`);
    out(window.__errors.length ? `${window.__errors.length} error(s)` : 'no errors');
  })();
</script>"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("page")
    ap.add_argument("out")
    ap.add_argument("--dark", action="store_true", help="prefers-color-scheme: dark")
    ap.add_argument("--touch", action="store_true", help="pointer: coarse, as on a phone")
    ap.add_argument("--size", default="1100x700", help="window size, WxH")
    ap.add_argument("--query", default="", help="query string without '?'")
    ap.add_argument("--eval", help="JavaScript file run after the page's scripts")
    args = ap.parse_args()

    if not (ROOT / args.page).is_file():
        sys.exit(f"no such page: {args.page}")
    for name in ("theme.css", "ui-tabs.js", "site-footer.js"):
        if not (SITE / name).is_file():
            sys.exit(f"missing {SITE / name} (set ARCAZOOLY_SITE to the morezagolchin.github.io checkout)")

    with tempfile.TemporaryDirectory(prefix="arcazooly-shot-") as tmp:
        tmp = Path(tmp)
        site = tmp / "site"
        shutil.copytree(ROOT, site, ignore=shutil.ignore_patterns(".git", ".claude"))
        for name in ("theme.css", "ui-tabs.js", "site-footer.js"):
            shutil.copy(SITE / name, site / name)

        page = site / args.page
        html = page.read_text()
        test_js = f"<script>\n{Path(args.eval).read_text()}\n</script>\n" if args.eval else ""
        html = html.replace("<head>", "<head>\n" + HEAD_HARNESS, 1)
        tail = test_js + TAIL_HARNESS + "\n</body>"
        if "</body>" not in html:
            sys.exit("page has no </body>")
        html = html[::-1].replace("</body>"[::-1], tail[::-1], 1)[::-1]
        page.write_text(html)

        class Handler(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                # /__hold?ms=800 answers an empty script after that long, so a test can keep the page
                # from finishing loading (the screenshot waits for it): document.write('<script src="/__hold?ms=800"></script>').
                if self.path.startswith("/__hold"):
                    ms = int(self.path.partition("ms=")[2] or 0)
                    time.sleep(min(ms, 5000) / 1000)
                    self.send_response(200)
                    self.send_header("Content-Type", "text/javascript")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                super().do_GET()

        handler = lambda *a, **k: Handler(*a, directory=str(site), **k)
        with socketserver.TCPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_address[1]}/{args.page}"
            if args.query:
                url += "?" + args.query

            profile = tmp / "profile"
            profile.mkdir()
            prefs = ['user_pref("browser.dom.window.dump.enabled", true);']
            if args.dark:
                prefs += ['user_pref("ui.systemUsesDarkTheme", 1);', 'user_pref("layout.css.prefers-color-scheme.content-override", 0);']
            if args.touch:
                prefs += ['user_pref("ui.primaryPointerCapabilities", 1);', 'user_pref("ui.allPointerCapabilities", 1);']
            (profile / "user.js").write_text("\n".join(prefs) + "\n")

            out = Path(args.out).resolve()
            out.unlink(missing_ok=True)
            w, h = args.size.lower().split("x")
            result = subprocess.run(
                ["firefox", "--headless", "--no-remote", "--profile", str(profile),
                 f"--window-size={w},{h}", "--screenshot", str(out), url],
                capture_output=True, text=True, timeout=90,
            )
            server.shutdown()

    lines = [l for l in (result.stdout + result.stderr).splitlines() if l.startswith("[shot]")]
    for l in lines:
        print(l)
    if not out.exists():
        print(f"[shot] FAILED: no screenshot written (firefox exit {result.returncode})")
        sys.exit(2)
    print(f"[shot] saved {out}")
    sys.exit(1 if any("ERROR:" in l for l in lines) else 0)


if __name__ == "__main__":
    main()
