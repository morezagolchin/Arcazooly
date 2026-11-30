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
  car.js            car physics and collisions
  render.js         the WebGL drawing
  tracks/           one data file per track (pine-hollow.js)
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

A track is one data file in `backroad/tracks/`, like `pine-hollow.js`: it pushes an object onto `BACKROAD_TRACKS` with a name, a seed,
the road (a list of `straight` and `turn` pieces), checkpoint distances, placed scenery and scatter rules.
Copy `pine-hollow.js`, change the data, and load it with one more `<script src="tracks/<name>.js">` line in `backroad/index.html`
(the game drives `BACKROAD_TRACKS[0]`, the first one loaded). When the page loads, the console lists any road crossings, scenery too close
to the road, or bad values.
