#!/usr/bin/env python3
"""Static checks for every arcazooly page. Run from anywhere: .claude/scripts/check.py

1. The "arcazooly shared style" and "arcazooly shared script" blocks are identical in
   index.html and every <game>/index.html (snake/index.html is the reference).
2. Every inline <script> parses (node --check), and so does every .js file inside a game folder.
3. Every local <script src="..."> in a game page points at a file that exists.
4. Every game folder has a card in index.html with a matching data-best="<game>", and its
   page uses const GAME = '<game>'.

Prints one line per problem and exits 1 if there are any, else prints "check: ok".
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REFERENCE = ROOT / "snake" / "index.html"

# A shared block runs from its marker line to the next section marker of the same kind.
STYLE_BLOCK = re.compile(r"/\* ── arcazooly shared style.*?(?=\n\s*/\* ── )", re.S)
SCRIPT_BLOCK = re.compile(r"// ── arcazooly shared script.*?(?=\n\s*// ── )", re.S)
INLINE_SCRIPT = re.compile(r"<script>(.*?)</script>", re.S)
SCRIPT_SRC = re.compile(r"<script[^>]*\bsrc=\"([^\"]+)\"")

problems = []


def block(pattern, text):
    m = pattern.search(text)
    return m.group(0) if m else None


pages = [ROOT / "index.html"] + sorted(p for p in ROOT.glob("*/index.html") if not p.parent.name.startswith("."))
# Pages that are tools, not games: they share the style and script blocks but have no best score or home card.
TOOLS = {"sound-lab"}
games = [p.parent.name for p in pages if p.parent != ROOT]
reference = REFERENCE.read_text()
ref_style, ref_script = block(STYLE_BLOCK, reference), block(SCRIPT_BLOCK, reference)

home = (ROOT / "index.html").read_text()

for page in pages:
    rel = page.relative_to(ROOT)
    text = page.read_text()

    for name, pattern, ref in (("style", STYLE_BLOCK, ref_style), ("script", SCRIPT_BLOCK, ref_script)):
        mine = block(pattern, text)
        if mine is None:
            problems.append(f"{rel}: no 'arcazooly shared {name}' block")
        elif mine != ref:
            problems.append(f"{rel}: 'arcazooly shared {name}' block differs from snake/index.html")

    for i, m in enumerate(INLINE_SCRIPT.finditer(text)):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as f:
            f.write(m.group(1))
        result = subprocess.run(["node", "--check", f.name], capture_output=True, text=True)
        Path(f.name).unlink()
        if result.returncode:
            line = text[: m.start(1)].count("\n")
            err = result.stderr.strip().replace(f.name, f"{rel} (script {i + 1}, add {line} to line numbers)")
            problems.append(f"{rel}: inline script {i + 1} does not parse:\n{err}")

    for src in SCRIPT_SRC.findall(text):
        if not src.startswith(("/", "http")) and not (page.parent / src.split("?")[0]).is_file():
            problems.append(f"{rel}: script {src} not found")

    if page.parent != ROOT and page.parent.name not in TOOLS:
        game = page.parent.name
        if f"const GAME = '{game}'" not in text:
            problems.append(f"{rel}: missing const GAME = '{game}'")
        if f'data-best="{game}"' not in home:
            problems.append(f"index.html: no card with data-best=\"{game}\"")
        if f'href="{game}/index.html"' not in home:
            problems.append(f"index.html: no link to {game}/index.html")

for js in sorted(ROOT.glob("*/**/*.js")):
    rel = js.relative_to(ROOT)
    if any(part.startswith(".") for part in rel.parts):
        continue
    result = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
    if result.returncode:
        problems.append(f"{rel}: does not parse:\n{result.stderr.strip()}")

for p in problems:
    print(p)
print("check: ok" if not problems else f"check: {len(problems)} problem(s)")
sys.exit(1 if problems else 0)
