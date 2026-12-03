# arcazooly

Small browser games in plain HTML, CSS and JavaScript: one folder per game, no frameworks, no
libraries, no build step. The site is served from morezagolchin.github.io, so pages link the
shared theme as `/theme.css`, `/ui-tabs.js` and `/site-footer.js`. Locally these come from the
sibling checkout `../morezagolchin.github.io`.

```
index.html              home page: one card per game
engine/                 shared mini engine: core/ (all games, including sound.js), 2d/, 3d/ (see README.md)
snake/index.html        Snake (Canvas 2D), the reference page skeleton
glider/index.html       Glider (low-poly 3D in plain WebGL)
holdout/                Holdout (first person shooter)
sound-lab/              Sound Lab: a tool for designing sound effects as recipes and writing music loops (not a game: no home card or best score)
.claude/agents/         the subagents below
.claude/scripts/        static checks, screenshots and regression runs (see Checks)
.claude/plans/          plan files for features (not committed)
```

`README.md` explains how to add a game. Read it before adding one.

## Rules

- **The shared blocks never change per page.** The blocks marked **arcazooly shared style**
  and **arcazooly shared script** are identical in every page. `check.py` enforces this.
- One folder per game, entered through `<game>/index.html`. A small game can be that one file;
  a bigger one may split into more files in its folder (scripts, track or level data, a
  shared engine). Everything it loads lives in the repo: no CDNs or external assets, no build
  step, and 3D is plain WebGL. Pages should still work opened straight from disk, so prefer
  classic `<script src>` files over ES modules or `fetch()`.
- Code that games share, or general 2D and 3D drawing helpers, goes in `engine/`; a game's rules,
  physics, levels, cameras and models stay in its folder. Use the engine's loop, page and input helpers instead of writing them again.
- **All sound goes through `engine/core/sound.js`.** Every game has a `<game>/audio.js` on `createAudio`, with
  one-shot effects as recipes (designed in `sound-lab/`) and a mute button (Snake and Glider use `bindSound`; Backroad and Holdout wire theirs by hand, with the same `M` key and `loadSoundSettings`/`saveSoundSettings`). No game builds its own
  `AudioContext`, and sound code never calls `Math.random` (use the module's own).
- Every game has `const GAME = '<game>'`, saves its best score only through
  `bestScore.get/set`, and has a home-page card with `data-best="<game>"`.
- Every game works with keyboard and mouse and on touch phones, in light and dark mode, and
  at phone width. It pauses when the tab is hidden or loses focus.
- **Games are original.** A game can share a genre or mechanics with others, but it is never a
  recreation of a specific existing game: not its name, characters, art, music, levels or look.
- Commit or push only when the user asks. Work on `main` and push to `main`. Create a new
  branch only when the user asks for one.

## Checks

```sh
.claude/scripts/check.py                                   # shared blocks, script syntax, home cards
.claude/scripts/shot.py glider/index.html /tmp/g.png       # screenshot; prints JS errors
.claude/scripts/shot.py glider/index.html /tmp/g.png --dark --size 390x844
.claude/scripts/shot.py glider/index.html /tmp/g.png --eval run.js   # drive the game, set window.__report
.claude/scripts/shots.sh glider/index.html /tmp/g          # light, dark, phone, phone dark
.claude/scripts/shot.py backroad/index.html /tmp/l.png --eval .claude/scripts/laps.js   # Backroad lap times
.claude/scripts/walls.js                                   # Backroad collision sweep (Kestrel Pass)
.claude/scripts/shot.py glider/index.html /tmp/f.png --eval .claude/scripts/flight.js  # Glider flights and controls
.claude/scripts/shot.py holdout/index.html /tmp/h.png --eval .claude/scripts/holdout.js # Holdout guns, robots and controls
.claude/scripts/holdout-maps.js                            # Holdout map layouts and robot routes (about 30 s)
.claude/scripts/shot.py snake/index.html /tmp/c.png --eval .claude/scripts/controls.js  # controls and loop
.claude/scripts/shot.py backroad/index.html /tmp/a.png --eval .claude/scripts/audio.js   # Backroad sound requests
.claude/scripts/shot.py snake/index.html /tmp/s.png --eval .claude/scripts/sound.js    # sound module: recipes, mute, M key (every game page and sound-lab)
.claude/scripts/shot.py sound-lab/index.html /tmp/m.png --eval .claude/scripts/lab-music.js  # Sound Lab sequencer
.claude/scripts/shot.py sound-lab/index.html /tmp/r.png --eval .claude/scripts/sounds-render.js  # renders every sound offline: not silent, effects work
.claude/scripts/refs.py save                               # reference screenshots, before a refactor
.claude/scripts/refs.py compare                            # after it: fails on any changed pixel
```

Run `laps.js` after any change under `backroad/`, and `walls.js` after a change to its
`track.js`, `car.js` or a track file. Run `flight.js` after any change to Glider, `holdout.js` after any change to Holdout (and `holdout-maps.js` after one to `world.js`), and `controls.js`
on Snake, Glider or Backroad after changing its input or loop, and `audio.js` after changing sound. Run `sound.js` on every game page and on `sound-lab/index.html` after any change to `engine/core/sound.js`, a game's `audio.js` or the Lab (`lab-music.js` too after a change to `sound-lab/music.js`, and `sounds-render.js` after a change to how sounds or effects are built). Backroad's `audio.js` records what is asked of Web Audio, so a recipe that sounds the same must leave its hash unchanged. After a change under `engine/`, run all of these on
every game. For a change that should not alter how anything looks, run `refs.py save` before it and
`refs.py compare` after. When a test script will be useful again, save it in `.claude/scripts/`
instead of leaving it in a temporary folder.

Headless Firefox doesn't paint WebGL canvases into screenshots. `shot.py` gets around this by
swapping each canvas for an image of its pixels, so always use it rather than calling Firefox
yourself.

## Workflow: do the work, then get it reviewed

The main session plans and writes the code itself. Subagents are for what is cheaper or better
done separately; each one starts cold, so don't delegate small tasks.

| Agent | Model / effort | Job | When |
|---|---|---|---|
| `reviewer` | Sonnet, medium | Independent, read-only review: diff, attempts to break it, screenshots. PASS/FAIL. | Once per feature |
| `runner` | Haiku | Runs listed check and screenshot commands, reports pass/fail. No fixing or judging. | Only for a long list of commands |
| `advisor` | Opus, high | Answers one hard technical question in a short note. No code or prototypes. | Rarely |

The built-in `Explore` agent (with `model: "haiku"`) is only for when the repo is too big to
search directly.

Pick the route by the size of the request:

1. **New game, new feature, or anything touching several parts:**
   - Write a short plan in `.claude/plans/<slug>.md`: what the player sees and does, controls,
     what is out of scope, and checkable "done when" items. Ask the user (AskUserQuestion)
     only about decisions that are really theirs.
   - Write the code, run the checks above, and look at the screenshots.
   - Run `reviewer` once. Fix what it finds, then have it check only those fixes. After two
     failed rounds, stop and tell the user what's still failing.
2. **Small, clear change** (bug fix, tuning a constant, copy text, a style tweak): make it,
   run `check.py` and a screenshot, and skip the review.
3. **Questions and explanations** (no code changes): answer directly, without agents.

Give an agent a self-contained brief: the goal, file paths (not pasted content), constraints,
and what to report. Ask only for the checks that matter. Their reports aren't shown to the
user, so pass on what matters: what changed, the result, what's not verified, and screenshot
paths.
