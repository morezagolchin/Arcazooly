# Arcazooly

Small browser games. Plain HTML, CSS and JavaScript: one folder per game, no frameworks, no build step.
The look follows chessooly: same palette, boxes and patterned background, in light and dark mode.

```
index.html          home page: the list of games
snake/index.html    Snake
glider/index.html   Glider: a low-poly 3D flier, drawn with plain WebGL
backroad/           Backroad: a low-poly 3D time trial, split into several scripts
  index.html        the page, its rules and controls
  track.js          builds the road, scenery and ground from a track file
  car.js            the cars, their physics and collisions
  render.js         the WebGL drawing
  audio.js          synthesized sound effects and music (Web Audio, no files)
  tracks/           one data file per track (pine-hollow.js, kestrel-pass.js)
```

Open `index.html` in a browser, or serve the folder with any static server (for example `python3 -m http.server`).

## Adding a game

1. Copy `snake/index.html` to `<game>/index.html`.
2. Keep the two blocks marked **arcazooly shared style** and **arcazooly shared script** exactly as they are.
   They hold the palette, top bar, boxes, buttons, background pattern and the `bestScore` helper.
3. Replace everything after the `── Snake ──` markers (in the `<style>` and the `<script>`) and the page's `<main>` with the new game.
   Keep the top bar with the `← All games` link.
4. Set `const GAME = '<game>'` and save high scores with `bestScore.get(GAME)` / `bestScore.set(GAME, score)`.
   They're stored in localStorage as `arcazooly:<game>:best`.
5. A bigger game may split into several classic `<script src>` files inside its folder (scripts, level or track data).
   No ES modules and no `fetch`, so the page still opens straight from disk. The one inline script keeps the shared block and `const GAME`.
6. Add a card for it to the list in `index.html`, with `data-best="<game>"` so its best score shows there.

Useful pieces already in the shared style: `.box` (a bordered panel), `.panel` (padding), `.label` (small uppercase heading),
`.hint` (muted text), `button` / `button.primary`, `kbd`, and `.touch-only` / `.key-only` to show things only on touch screens
or only with a mouse and keyboard.

A card whose best score is a time in milliseconds (lower is better) also gets `data-best-format="time"`, so the home page shows it as `1:42.37`.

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
