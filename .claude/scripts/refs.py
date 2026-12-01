#!/usr/bin/env python3
"""Reference screenshots of every game, to prove a refactor didn't change how anything looks.

    .claude/scripts/refs.py save [name…]      # before the change: write .claude/refs/
    .claude/scripts/refs.py compare [name…]   # after it: any differing pixel fails

Each scene is shot in light, dark and at phone width. Names narrow it down by prefix
(for example `compare glider backroad-menu`). Randomness is seeded and the random page
background is hidden, so an unchanged page matches exactly. The images depend on this
machine's Firefox, fonts and morezagolchin.github.io checkout, so they aren't committed: save
them again after changing any of those. A failed compare leaves <scene>.new.png and
<scene>.diff.png beside the reference. Needs Pillow.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
REFS = ROOT / ".claude" / "refs"
SHOT = ROOT / ".claude" / "scripts" / "shot.py"

SEED = """
let n = 12345;
Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647;
localStorage.clear();
document.querySelector('.pattern-bg').style.visibility = 'hidden';
"""
HIDE_OVERLAY = "document.getElementById('overlay').hidden = true; document.getElementById('menu').hidden = true;"

# Backroad: a car, then a track, then whatever the scene does.
BACKROAD = "const B = window.__backroad; localStorage.clear(); B.selectCar({car}); B.selectTrack({track});"
DRIVE = "B.start(); B.skipCountdown(); B.autopilot(true); B.step({s}); B.pause();" + HIDE_OVERLAY
GLIDER = "const G = window.__glider; G.reset();"

HOLDOUT = "const H = window.__holdout; H.spawning(false); H.reset(); H.start(); H.place(2, 14, 0.1, -0.03); H.addBot(0, 6); H.addBot(4, 3); H.step(0.6);"

SCENES = {
    "home": ("index.html", ""),
    "backroad-menu": ("backroad/index.html", BACKROAD.format(car=0, track=0)),
    "backroad-hatch": ("backroad/index.html", BACKROAD.format(car=0, track=0) + DRIVE.format(s=6)),
    "backroad-coupe": ("backroad/index.html", BACKROAD.format(car=1, track=0) + DRIVE.format(s=12)),
    "backroad-4x4": ("backroad/index.html", BACKROAD.format(car=2, track=1) + DRIVE.format(s=20)),
    "backroad-bridge": ("backroad/index.html", BACKROAD.format(car=0, track=1) + "B.start(); B.skipCountdown(); B.placeCar(2150); B.pause();" + HIDE_OVERLAY),
    "backroad-braking": ("backroad/index.html", BACKROAD.format(car=0, track=0) + "B.start(); B.skipCountdown(); B.placeCar(300, 0, 0, 90); B.setInput({brake: 1}); B.step(0.4); B.pause();" + HIDE_OVERLAY),
    "backroad-finished": ("backroad/index.html", BACKROAD.format(car=0, track=0) + "B.start(); B.autopilot(true); B.runUntil((r) => r.state === 'over'); B.step(8);"),
    "glider-ready": ("glider/index.html", GLIDER),
    "glider-flying": ("glider/index.html", GLIDER + "G.start(); G.steer(1); G.step(0.25); G.steer(0); G.step(0.6); G.pause();" + HIDE_OVERLAY),
    "glider-crashed": ("glider/index.html", GLIDER + "G.start(); G.step(12);"),
    "holdout-ready": ("holdout/index.html", ""),
    "holdout-playing": ("holdout/index.html", HOLDOUT + "H.pause();" + HIDE_OVERLAY),
    "snake-ready": ("snake/index.html", "newGame();"),
    "snake-playing": ("snake/index.html", "newGame(); run(); loop.stop(); for (let i = 0; i < 5; i++) step(); draw();" + HIDE_OVERLAY),
}
VARIANTS = {"light": [], "dark": ["--dark"], "phone": ["--size", "390x844"]}


def shoot(page, script, flags, out):
    with tempfile.NamedTemporaryFile("w", suffix=".js") as f:
        f.write(SEED + "{\n" + script + "\n}\n")
        f.flush()
        result = subprocess.run([str(SHOT), page, str(out), "--eval", f.name, *flags], capture_output=True, text=True)
    return None if result.returncode == 0 else (result.stdout + result.stderr).strip()


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("save", "compare"):
        sys.exit(__doc__)
    mode, wanted = sys.argv[1], sys.argv[2:]
    REFS.mkdir(parents=True, exist_ok=True)
    failed = total = 0
    for name, (page, script) in SCENES.items():
        if wanted and not any(name.startswith(w) for w in wanted):
            continue
        for variant, flags in VARIANTS.items():
            total += 1
            label = f"{name}-{variant}"
            ref, new, diff = (REFS / f"{label}{ext}" for ext in (".png", ".new.png", ".diff.png"))
            new.unlink(missing_ok=True)
            diff.unlink(missing_ok=True)
            problem = None
            if mode == "save":
                problem = shoot(page, script, flags, ref)
            elif not ref.is_file():
                problem = "no reference (run save first)"
            else:
                problem = shoot(page, script, flags, new)
                if not problem:
                    a, b = Image.open(ref).convert("RGB"), Image.open(new).convert("RGB")
                    if a.size != b.size:
                        problem = f"size {b.size}, reference {a.size}"
                    elif box := ImageChops.difference(a, b).getbbox():
                        ImageChops.difference(a, b).point(lambda v: 255 if v else 0).save(diff)
                        problem = f"differs inside {box}: see {diff}"
                    else:
                        new.unlink()
            failed += bool(problem)
            print(f"{'FAIL' if problem else 'ok  '} {label}" + (f": {problem}" if problem else ""))
    if not total:
        sys.exit("no scene matches")
    print(f"refs: {mode} {total - failed}/{total}" + (f", {failed} FAILED" if failed else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
