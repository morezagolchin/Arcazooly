# arcazooly

Small browser games in plain HTML, CSS and JavaScript: one folder per game, no frameworks, no
libraries, no build step. The site is served from morezagolchin.github.io, so pages link the
shared theme as `/theme.css`, `/ui-tabs.js` and `/site-footer.js`. Locally these come from the
sibling checkout `../morezagolchin.github.io`.

```
index.html              home page: one card per game
snake/index.html        Snake (Canvas 2D), the reference page skeleton
glider/index.html       Glider (low-poly 3D in plain WebGL)
.claude/agents/         the subagents below
.claude/scripts/        check.py (static checks), shot.py (headless screenshots + scripted runs)
.claude/plans/          plan files written by planner/architect (not committed)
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
```

Headless Firefox doesn't paint WebGL canvases into screenshots. `shot.py` gets around this by
swapping each canvas for an image of its pixels, so always use it rather than calling Firefox
yourself.

## Workflow: always work through the subagents

The main session **orchestrates**. It doesn't write game code itself. Every code change goes
through the subagents in `.claude/agents/`:

| Agent | Model / effort | Job |
|---|---|---|
| `planner` | Opus, high | **What** to build: player experience, rules, controls, scope, "done when" checks. Writes `.claude/plans/<slug>.md`. |
| `architect` | Opus, high | **How** to build it: loop, state, data, formulas, rendering, function list, test hooks. Appends "Implementation design" to the plan. |
| `coder` | Sonnet, medium | **Writes the code** from the plan, runs `check.py` and a smoke screenshot. |
| `tester` | Sonnet, medium (Haiku for small changes) | **Verifies**: checks, screenshots (light, dark, phone), scripted runs per "done when", code review. Read-only. Returns PASS/FAIL. |

Pick the route by the size of the request:

1. **New game, new feature, or anything touching several parts:**
   `planner` → `architect` → `coder` → `tester`.
   - After the planner, show the user the summary in a few lines. If it lists open questions
     the user really has to decide, ask them (AskUserQuestion) before continuing. Otherwise
     carry on.
   - If the tester returns FAIL, send its findings to `coder`, then run `tester` again. After
     two failed rounds, stop and tell the user what's still failing.
2. **Small, clear change** (bug fix, tuning a constant, copy text, a style tweak):
   `coder` → `tester`. Give the coder the exact change. Run the tester with `model: "haiku"`
   (an override on the Agent call) and have it check just that change: `check.py`, a
   screenshot, and the diff. If a small change fails twice, switch to the full route.
3. **Questions and explanations** (no code changes): answer directly, without agents.

How to hand work over:
- Pass **file paths**, not pasted content: the plan path, the files to touch, and the
  screenshot paths. Every agent starts without your context, so write each prompt as a
  self-contained brief: the goal, the plan path, the constraints, and what to report.
- Run agents in sequence when one needs another's output. Two independent tasks (e.g. two
  different games) may run in parallel, each with its own plan file.
- Relay results to the user briefly: what was built or changed, the tester's result, anything
  not verified, and the screenshot paths. The agents' reports aren't shown to the user, so
  pass on what matters.
