# Arcazooly

Small browser games. Plain HTML, CSS and JavaScript: one folder per game, no frameworks, no build step.
The look follows chessooly: same palette, boxes and patterned background, in light and dark mode.

```
index.html          home page: the list of games
engine/             the mini engine the games share (see below)
snake/index.html    Snake
  audio.js          its sound effects, on engine/core/sound.js
glider/index.html   Glider: a low-poly 3D flier, drawn with plain WebGL
  audio.js          its sound effects, on engine/core/sound.js
sound-lab/          Sound Lab: a tool, not a game. Design sound effects and write music loops, hear them, copy them into a game's audio.js
  lab.js            the Effects view (layers, waveform, presets)
  music.js          the Music view (step sequencer)
backroad/           Backroad: a low-poly 3D time trial, split into several scripts
  index.html        the page, its rules and controls
  track.js          builds the road, scenery and ground from a track file
  car.js            the cars, their physics and collisions
  render.js         the WebGL drawing
  effects.js        skid marks, dust and tyre smoke
  audio.js          its sound effects, engine note and music, on engine/core/sound.js (no files)
  tracks/           one data file per track (pine-hollow.js, kestrel-pass.js)
holdout/            Holdout: a first person shooter: two maps, cash, a gun shop on the wall, upgrades, grenades, a knife
  index.html        the page, its rules, controls and drawing
  world.js          the maps (Yard, Depot) and their openings, collisions, floors and ceilings, ray hits and the robots' way round blocks
  audio.js          its sound effects, on engine/core/sound.js (no files)
  guns.js           the guns' numbers and models
```

## The engine

What games share lives in `engine/`, as classic scripts that define globals. The 2D helpers are only used by Snake so
far, and some box shapes only by Backroad: they're there for the next game. Rules, physics, tracks,
cameras and models stay in the game's own folder.

| Folder | Loaded by | What it has |
|---|---|---|
| `engine/core/loop.js` | every game | `createLoop(tick, maxDt)`, `fixedSteps` |
| `engine/core/page.js` | every game | the page's common elements, `showState`, `showMenu`, `showMessage`, `showScore` |
| `engine/core/input.js` | every game | `bindKeys`, `bindButtons`, `bindPad`, `createHeld`, `watchAway` |
| `engine/core/sound.js` | every game | `createAudio` (unlock, mixer, effects, looping music, mute, pause), recipes (`playRecipe`, `cleanRecipe`, `recipeSeconds`), tunes (`cleanTune`, `playTune`, `tuneMusic`), `makeKit`, `bindSound`, `noteHz`, `loadSoundSettings`, `saveSoundSettings` |
| `engine/core/game.css` | every game | the full-screen frame, messages, score chips, corner buttons and pause menu |
| `engine/2d/canvas.js` | 2D games | `themeColors`, `fitGridCanvas`, `circle`, `roundRect` |
| `engine/3d/math.js` | 3D games | vectors, matrices, `viewFov`, `tallness`, `place`, `hash` |
| `engine/3d/shapes.js` | 3D games | `hex`, triangles, quads, boxes, cones, pines, rocks |
| `engine/3d/gl.js` | 3D games | `initGL`, `upload`, `createStream`, `writeStream`, `drawMesh`, `drawSeeThrough`, `beginFrame`, `fitCanvas` |

Load them with `<script src="../engine/…">` before the game's scripts: `core` first (with `sound.js` after `input.js`), then `2d` or `3d` in the order above. Don't reuse an engine function's name in a game: scripts share one global scope. A change to the engine
can affect every game, so run all the checks after one.

Open `index.html` in a browser, or serve the folder with any static server (for example `python3 -m http.server`).

## Adding a game

1. Copy `snake/index.html` (2D) or `glider/index.html` (3D) to `<game>/index.html`. Keep its `engine/` script tags;
   from the Snake page, a 3D game swaps `engine/2d/canvas.js` for the three `engine/3d` files.
2. Keep the two blocks marked **arcazooly shared style** and **arcazooly shared script** exactly as they are.
   They hold the palette, background pattern and the `bestScore` helper. Keep the
   `<link rel="stylesheet" href="../engine/core/game.css">` before the page's `<style>`.
3. Replace the page's own styles (after markers such as `── Snake ──`, in the `<style>` and the `<script>`) and the game
   inside `<main class="stage">`. A game page has no top bar, side panel or footer of its own: the game fills the frame.
   - `.play` holds the view or board, the `overlay` messages and the touch buttons (`.touch-pad`).
   - The score and best chips (`.stats-hud`) and the `pause` button (the menu button) float in the frame's corners.
   - The pause menu (`#menu`) is a popup made of the site's `.ui-tabs` tracks (`← All games` and the title, Resume and
     New game), then a `.menu-body` with how to play, the keys and the footer.
     It opens whenever the game is paused; `engine/core` handles it.

   `engine/core` expects the elements with ids `overlay`, `overlay-title`, `overlay-text`, `overlay-button`, `pause`,
   `menu`, `menu-resume` and `new-game`, plus `score`, `best` and `best-stat` if you use `showScore`, so keep those.
4. Set `const GAME = '<game>'` and save high scores with `bestScore.get(GAME)` / `bestScore.set(GAME, score)`.
   They're stored in localStorage as `arcazooly:<game>:best`.
5. A bigger game may split into several classic `<script src>` files inside its folder (scripts, level or track data).
   No ES modules and no `fetch`, so the page still opens straight from disk. The inline script with the shared block also keeps `const GAME`.
6. Add a card for it to the list in `index.html`, with `data-best="<game>"` so its best score shows there.
7. Give it sound with the shared module (see below): `<game>/audio.js`, the `sound-toggle` button and `bindSound`.

Useful pieces already there: `.ui-box` (a bordered panel), `.ui-label` (small uppercase heading),
`.hint` (muted text), `.ui-button` / `.ui-button.primary`, `kbd`, and `.touch-only` / `.key-only` to show things only on touch screens
or only with a mouse and keyboard.

A card whose best score is a time in milliseconds (lower is better) also gets `data-best-format="time"`, so the home page shows it as `1:42.37`.

## Sound

Every game plays sound through `engine/core/sound.js`; nothing is recorded, it is all Web Audio synthesis, and it stays silent until
the player's first key press or tap. A game has a `<game>/audio.js` that calls `createAudio({ sounds })` and names it `<game>Audio`
(`snakeAudio`, `holdoutAudio`, …). The page calls `<game>Audio.play('name')`, `setGameState(state)` from its `setState`, `setAway(true/false)`
from `watchAway`, and `bindSound(<game>Audio, { storageKey: 'arcazooly:<game>:audio', button })` once (Backroad and Holdout have their own Music/Sounds menu switches and do this by hand), which wires the mute button
(`#sound-toggle`, a `.stage-button.sound-toggle` next to the menu button), the `M` key and the remembered choice.

Effects are **recipes**: plain data held in the `sounds` table. A recipe has up to 4 layers played together; each layer is one sound
(8 waves: sine, triangle, square, saw, pulse, thin pulse, organ, reed; 6 noises; 10 percussion sounds) with a pitch (or a tune in
semitones for noise and percussion), length, volume, and four optional effects: low-pass, high-pass, reverb and delay.
`SOUND_LIST` in `engine/core/sound.js` names them all.
Design one in **Sound Lab** (`sound-lab/index.html`, linked from the home page): build it from layers, play it, then press *Copy table entry*
and paste it into the game's `sounds` table. A sound that needs code (an engine note that follows the car, a tune) stays a function
`(kit, t, strength) => …` in the same table, or a `build` / `music` option; the kit has `tone`, `hiss`, `glide`, `recipe` and the raw Web Audio nodes.
A game can also have **music**: a short looping tune written in Sound Lab's *Music* view (a step sequencer with note tracks and drum
tracks), copied with *Copy music line* into `createAudio({ music: … })`. A tune is plain data (`bpm`, `bars`, and tracks of
`[step, midi note, length]` notes or drum `hits` with an effect recipe); `createAudio` also still takes the older
`{ barSeconds, bars, schedule }` form, which Backroad's code tune uses. Start it with `<game>Audio.startMusic()` after the first key press
(`bindSound(..., { music: true })` switches it with the sound button).
The module never calls `Math.random`, so a game's seeded random numbers are not changed by playing a sound.

## Adding a Backroad track

A track is one data file in `backroad/tracks/`, like `pine-hollow.js`: it pushes an object onto `BACKROAD_TRACKS` with an id, a name,
a short `blurb` (shown in the picker), a width, a seed, the road (a list of `straight` and `turn` pieces), checkpoint distances,
placed scenery and scatter rules. Copy `pine-hollow.js` (or `kestrel-pass.js` for a hilly one), change the data, and load it with one
more `<script src="tracks/<name>.js">` line in `backroad/index.html`.

Every loaded track appears in the picker on the start and finish screens, in load order; the page opens on the first.
Each keeps its own best time: the first one as `backroad`, every later one as `backroad-<track id>`
(saved as `arcazooly:backroad-<track id>:best`). Add a `game-best` line for it to the Backroad card in `index.html`.
Each car also keeps its own: the first car (the Hatch) uses the ids above, the others add `-<car id>`
(`backroad-sport`, `backroad-kestrel-pass-jeep`). The home card shows the Hatch's times.
Don't reorder the first track or change an id once released, or saved times are lost.

### Elevation

A track is flat unless a road piece has a `grade`. These fields are for hilly tracks:

- `grade` on a road piece: percent, positive uphill, at most 10. Grades are blended over 61 m, and the start gate is at height 0.
- `bridges: [{ at: s }]`: where the road passes over itself, `s` metres along the upper road. The two roads must cross
  at 60° or more with at least 7 m of headroom. Parapets, the wing walls at their ends, the arch and the piers are added for you.
- `walls: [{ from, to, side, offset }]`: a stone wall beside the road (`side` is `left` or `right`, `offset` metres past
  the edge, 1.5 by default).
- `drops: [[from, to], …]`: stretches where the ground beside the road falls away.

Stacked switchback legs need to be 40 m or more apart, and a downhill hairpin needs 80 m of straight before it.
When a track is first built (the first one as the page loads, the others when picked), the console lists any road crossings,
scenery too close to the road or on a wall, too-steep grades, tight bridges or bad values.
