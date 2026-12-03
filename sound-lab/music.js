// Sound Lab, Music view: a step sequencer for short looping tunes. The tune format and the player
// are in engine/core/sound.js (cleanTune, playTune); this page only edits tunes and plays them
// through the same code the games use. Needs lab.js first (it shares its audio and text reader).

(() => {
  const audio = window.labAudio;
  const readObject = window.labRead;
  const STORAGE_KEY = 'arcazooly:sound-lab:tune';
  const TAB_KEY = 'arcazooly:sound-lab:tab';
  const MAX_TRACKS = 8;
  const LABEL = 46; // Width of the note names beside a grid.
  const CELL = 18; // Width of a step.
  const NOTE_ROW = 14;
  const DRUM_ROW = 28;

  const KEYS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const SCALES = {
    'Minor pentatonic': [0, 3, 5, 7, 10],
    'Major pentatonic': [0, 2, 4, 7, 9],
    'Minor': [0, 2, 3, 5, 7, 8, 10],
    'Major': [0, 2, 4, 5, 7, 9, 11],
    'Blues': [0, 3, 5, 6, 7, 10],
  };

  // Note-track voices: the wave, loudness, fade-in and where its rows start (an octave number).
  const VOICES = {
    Lead: { wave: 'square', peak: 0.18, attack: 0.01, oct: 4 },
    Bass: { wave: 'triangle', peak: 0.35, attack: 0.01, oct: 2 },
    Pluck: { wave: 'triangle', peak: 0.25, attack: 0.003, oct: 4 },
    Pad: { wave: 'sine', peak: 0.2, attack: 0.08, oct: 3 },
  };

  // Drum-track sounds: the percussion sounds, as ordinary effect recipes.
  const DRUM_LEVEL = { kick: 0.85, snare: 0.55, hat: 0.35, openhat: 0.35, clap: 0.5, tom: 0.55, rim: 0.5, cowbell: 0.45, shaker: 0.4, crash: 0.45 };
  const DRUMS = {};
  for (const sound of SOUND_LIST.filter((x) => x.group === 'Percussion')) {
    DRUMS[sound.name] = { layers: [{ sound: sound.id, length: sound.length, volume: DRUM_LEVEL[sound.id] }] };
  }

  const state = { noteLen: 1, name: 'my-loop', bpm: 110, bars: 2, steps: 16, root: 0, scale: 'Minor pentatonic', gain: 1, tracks: [] };

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round = (n) => +Number(n).toPrecision(4);
  const total = () => state.bars * state.steps;
  const noteName = (m) => `${['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][m % 12]}${Math.floor(m / 12) - 1}`;

  // ── Tracks and rows ──

  let ids = 0;
  const noteTrack = (voice, notes = []) => ({ id: ++ids, type: 'note', name: voice, muted: false, ...VOICES[voice], notes });
  const drumTrack = (drum, hits = []) => ({ id: ++ids, type: 'drum', name: drum, muted: false, drum, recipe: structuredClone(DRUMS[drum]), hits });

  // The pitches a note track's rows stand for, high to low: the scale over two octaves and the
  // key note on top.
  function rowsOf(track) {
    const base = 12 * (track.oct + 1) + state.root;
    const rows = [];
    for (let o = 0; o < 2; o++) for (const d of SCALES[state.scale]) rows.push(base + 12 * o + d);
    rows.push(base + 24);
    return rows.reverse();
  }

  // The highest octave a track's rows can start in, so its top note is still a MIDI note the player allows.
  const topOct = () => Math.floor((84 - state.root) / 12) - 1;
  const rowOf = (rows, pitch) => rows.reduce((best, p, i) => (Math.abs(p - pitch) < Math.abs(rows[best] - pitch) ? i : best), 0);

  // Moves every note to the nearest pitch of the scale (after the scale changes).
  function snapNotes() {
    const degrees = SCALES[state.scale];
    for (const t of state.tracks) {
      if (t.type !== 'note') continue;
      for (const n of t.notes) {
        let best = n[1];
        let gap = Infinity;
        for (let p = n[1] - 6; p <= n[1] + 6; p++) {
          const d = (((p - state.root) % 12) + 12) % 12;
          if (degrees.includes(d) && Math.abs(p - n[1]) < gap) {
            best = p;
            gap = Math.abs(p - n[1]);
          }
        }
        n[1] = best;
      }
    }
  }

  // ── The tune as data ──

  const trackOut = (t) => {
    if (t.type === 'drum') {
      const r = { name: t.name, recipe: { ...(t.recipe.gain && t.recipe.gain !== 1 ? { gain: round(t.recipe.gain) } : {}), layers: t.recipe.layers }, hits: [...new Set(t.hits)].sort((a, b) => a - b) };
      return r;
    }
    const out = { name: t.name, wave: t.wave, peak: round(t.peak) };
    if (t.attack !== 0.01) out.attack = round(t.attack);
    out.notes = t.notes.map((n) => [n[0], n[1], round(n[2])]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out;
  };

  function tuneOf(forPlay = false) {
    const tune = { bpm: state.bpm, bars: state.bars };
    if (state.steps !== 16) tune.steps = state.steps;
    if (state.gain !== 1) tune.gain = round(state.gain);
    if (!forPlay) {
      tune.key = KEYS[state.root];
      tune.scale = state.scale;
    }
    tune.tracks = state.tracks.filter((t) => !(forPlay && t.muted)).map(trackOut);
    return tune;
  }

  function load(name, source) {
    const clean = cleanTune(source);
    const raw = source || {};
    state.name = name;
    state.bpm = Math.round(clean.bpm);
    state.bars = clean.bars;
    state.steps = clean.steps;
    state.gain = clean.gain;
    const key = KEYS.indexOf(raw.key);
    state.root = key >= 0 ? key : 0;
    state.scale = SCALES[raw.scale] ? raw.scale : 'Minor pentatonic';
    state.tracks = clean.tracks.map((t, i) => {
      const meta = (Array.isArray(raw.tracks) && raw.tracks[i]) || {};
      const nameOf = typeof meta.name === 'string' ? cleanName(meta.name) : '';
      if (t.hits) {
        const drum = Object.keys(DRUMS).find((d) => d === nameOf) || '';
        return { id: ++ids, type: 'drum', name: nameOf || 'Drum', muted: false, drum, recipe: structuredClone(t.recipe), hits: t.hits };
      }
      const low = t.notes.length ? Math.min(...t.notes.map((n) => n[1])) : 60;
      return { id: ++ids, type: 'note', name: nameOf || 'Track', muted: false, wave: t.wave, peak: t.peak, attack: t.attack, oct: clamp(Math.floor((low - state.root) / 12) - 1, 0, topOct()), notes: t.notes };
    });
  }

  // ── Presets and randomising ──

  const PRESETS = {
    'Night drive': {
      bpm: 100, bars: 2, key: 'C', scale: 'Minor pentatonic',
      tracks: [
        { name: 'Bass', wave: 'triangle', peak: 0.35, notes: [[0, 36, 2], [4, 36, 1], [6, 39, 1], [8, 36, 2], [12, 43, 1], [14, 41, 1], [16, 41, 2], [20, 41, 1], [22, 43, 1], [24, 39, 2], [28, 36, 2]] },
        { name: 'Lead', wave: 'square', peak: 0.16, notes: [[0, 67, 2], [3, 70, 1], [4, 67, 1], [6, 65, 2], [8, 63, 2], [12, 67, 1], [14, 65, 1], [16, 70, 2], [19, 67, 1], [20, 65, 2], [24, 63, 1], [26, 60, 2], [30, 63, 1]] },
        { name: 'Kick', recipe: DRUMS.Kick, hits: [0, 6, 8, 16, 22, 24] },
        { name: 'Snare', recipe: DRUMS.Snare, hits: [4, 12, 20, 28] },
        { name: 'Hi-hat', recipe: DRUMS['Hi-hat'], hits: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30] },
      ],
    },
    'Quick march': {
      bpm: 128, bars: 1, key: 'G', scale: 'Major pentatonic',
      tracks: [
        { name: 'Bass', wave: 'triangle', peak: 0.35, notes: [[0, 43, 2], [4, 50, 2], [8, 43, 2], [12, 50, 2]] },
        { name: 'Pluck', wave: 'triangle', peak: 0.25, notes: [[0, 67, 1], [2, 71, 1], [4, 74, 2], [8, 71, 1], [10, 69, 1], [12, 67, 2]] },
        { name: 'Kick', recipe: DRUMS.Kick, hits: [0, 4, 8, 12] },
        { name: 'Snare', recipe: DRUMS.Snare, hits: [2, 6, 10, 14] },
      ],
    },
    'Alarm': {
      bpm: 140, bars: 2, key: 'A', scale: 'Minor',
      tracks: [
        { name: 'Bass', wave: 'sawtooth', peak: 0.22, notes: [[0, 33, 1], [2, 33, 1], [4, 33, 1], [6, 36, 1], [8, 33, 1], [10, 33, 1], [12, 31, 1], [14, 31, 1], [16, 33, 1], [18, 33, 1], [20, 33, 1], [22, 36, 1], [24, 38, 1], [26, 36, 1], [28, 33, 2]] },
        { name: 'Lead', wave: 'square', peak: 0.14, notes: [[0, 69, 3], [4, 72, 3], [8, 76, 2], [12, 72, 2], [16, 69, 3], [20, 72, 3], [24, 76, 4]] },
        { name: 'Kick', recipe: DRUMS.Kick, hits: [0, 4, 8, 12, 16, 20, 24, 28] },
        { name: 'Clap', recipe: DRUMS.Clap, hits: [4, 12, 20, 28] },
      ],
    },
  };

  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const rand = (a, b) => a + Math.random() * (b - a);

  // A loop in a random key: bass on the beat, a wandering lead, a simple drum pattern.
  function randomTune() {
    const root = Math.floor(rand(0, 12));
    const scale = pick(Object.keys(SCALES));
    const degrees = SCALES[scale];
    const bars = pick([1, 2, 2, 4]);
    const n = bars * 16;
    const pitch = (oct, index) => 12 * (oct + 1) + root + 12 * Math.floor(index / degrees.length) + degrees[((index % degrees.length) + degrees.length) % degrees.length];
    const bass = [];
    for (let s = 0; s < n; s += pick([2, 4, 4, 6])) bass.push([s, pitch(2, pick([0, 0, 2, 3, 4])), pick([1, 2, 2])]);
    const lead = [];
    let at = Math.floor(rand(2, 5));
    for (let s = 0; s < n; s += pick([1, 2, 2, 3, 4])) {
      if (Math.random() < 0.25) continue;
      at = clamp(at + pick([-2, -1, -1, 0, 1, 1, 2]), 0, degrees.length * 2);
      lead.push([s, pitch(4, at), pick([1, 1, 2, 3])]);
    }
    const kick = [];
    const snare = [];
    const hat = [];
    for (let b = 0; b < bars; b++) {
      kick.push(b * 16, b * 16 + 8);
      if (Math.random() < 0.6) kick.push(b * 16 + pick([6, 10, 14]));
      snare.push(b * 16 + 4, b * 16 + 12);
    }
    for (let s = 0; s < n; s += pick([2, 2, 1])) hat.push(s);
    return {
      bpm: Math.round(rand(85, 150)), bars, key: KEYS[root], scale,
      tracks: [
        { name: 'Bass', wave: 'triangle', peak: 0.35, notes: bass },
        { name: 'Lead', wave: pick(['square', 'triangle', 'sawtooth']), peak: 0.15, notes: lead },
        { name: 'Kick', recipe: DRUMS.Kick, hits: kick },
        { name: 'Snare', recipe: DRUMS.Snare, hits: snare },
        { name: 'Hi-hat', recipe: DRUMS['Hi-hat'], hits: hat },
      ],
    };
  }

  // ── Showing the tune as code, and reading it back ──

  const cleanName = (v) => String(v).replace(/['"\\]/g, '').slice(0, 24);
  const valueText = (v) => (typeof v === 'string' ? `'${v}'` : Array.isArray(v) ? `[${v.map(valueText).join(', ')}]` : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${k}: ${valueText(x)}`).join(', ')} }` : String(v));
  const fields = (o) => Object.entries(o).map(([k, v]) => `${k}: ${valueText(v)}`).join(', ');

  function chunks(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  // The tune as a JavaScript object in the style of the games' files.
  function tuneText(indent = '') {
    const tune = tuneOf();
    const { tracks, ...head } = tune;
    const inner = `${indent}    `;
    const lines = tracks.map((t) => {
      if (t.hits) return `${inner}{ name: '${t.name}', recipe: ${valueText(t.recipe)}, hits: [${t.hits.join(', ')}] },`;
      const { notes, ...rest } = t;
      const rows = chunks(notes.map(valueText), 6).map((c) => `${inner}  ${c.join(', ')},`).join('\n');
      return `${inner}{ ${fields(rest)}, notes: [\n${rows}\n${inner}] },`;
    });
    return `{ ${fields(head)}, tracks: [\n${lines.join('\n')}\n${indent}  ] }`;
  }

  const tuneName = () => state.name.trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'loop';
  const musicLine = () => `music: ${tuneText('  ')},`;

  function parseTune(text) {
    const { name, value } = readObject(text, state.name);
    if (!value || !Array.isArray(value.tracks)) throw new Error('A tune has a tracks list: { bpm: 110, tracks: [ … ] }.');
    return { name: name === 'music' ? state.name : name, tune: value };
  }

  // ── Page ──

  const tracksBox = $('tracks');
  const code = $('m-code');
  const status = $('m-status');
  const grids = new Map(); // track id → { canvas, wrap, head, playhead }

  function say(text, bad = false) {
    status.textContent = text;
    status.toggleAttribute('data-bad', bad);
  }

  let timer = 0;
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (document.activeElement !== code) code.value = musicLine();
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: state.name, tune: tuneOf() }));
      } catch {}
    }, 120);
  }

  // ── Grids ──

  function colors() {
    const style = getComputedStyle(document.body);
    const get = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
    return { ink: get('--text', '#333'), note: get('--steel', '#6499b9'), mark: get('--accent', '#f9d939') };
  }

  function drawGrid(track) {
    const g = grids.get(track.id);
    if (!g) return;
    const { canvas } = g;
    const note = track.type === 'note';
    const rows = note ? rowsOf(track) : [0];
    const rowH = note ? NOTE_ROW : DRUM_ROW;
    const cols = total();
    const w = LABEL + cols * CELL;
    const h = rows.length * rowH;
    const dpr = devicePixelRatio || 1;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d');
    c.scale(dpr, dpr);
    const { ink, note: noteColor, mark } = colors();
    c.clearRect(0, 0, w, h);

    // Rows: the key note's rows a little darker, and their names at the left.
    c.font = '10px system-ui, sans-serif';
    c.textBaseline = 'middle';
    rows.forEach((pitch, r) => {
      if (note && (pitch - state.root) % 12 === 0) {
        c.globalAlpha = 0.1;
        c.fillStyle = ink;
        c.fillRect(LABEL, r * rowH, cols * CELL, rowH);
      }
      c.globalAlpha = 0.65;
      c.fillStyle = ink;
      c.fillText(note ? noteName(pitch) : track.name, 6, r * rowH + rowH / 2);
    });
    // Columns: a line every step, stronger every beat and bar.
    const perBeat = state.steps / 4;
    for (let i = 0; i <= cols; i++) {
      c.globalAlpha = i % state.steps === 0 ? 0.6 : i % perBeat === 0 ? 0.3 : 0.1;
      c.fillStyle = ink;
      c.fillRect(LABEL + i * CELL - (i === cols ? 1 : 0), 0, 1, h);
    }
    c.globalAlpha = 0.1;
    for (let r = 1; r < rows.length; r++) c.fillRect(LABEL, r * rowH, cols * CELL, 1);

    c.globalAlpha = track.muted ? 0.35 : 1;
    c.fillStyle = noteColor;
    if (note) {
      for (const n of track.notes) {
        const r = rowOf(rows, n[1]);
        roundRect(c, LABEL + n[0] * CELL + 1, r * rowH + 1, Math.max(CELL - 2, n[2] * CELL - 2), rowH - 2, 3);
      }
    } else {
      c.fillStyle = mark;
      for (const hit of track.hits) roundRect(c, LABEL + hit * CELL + 2, 3, CELL - 4, rowH - 6, 3);
    }
    c.globalAlpha = 1;
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h);
    c.fill();
  }

  const drawAll = () => state.tracks.forEach(drawGrid);

  // What a click on a grid points at: a step and a row.
  function cellAt(track, canvas, e) {
    const box = canvas.getBoundingClientRect();
    const rowH = track.type === 'note' ? NOTE_ROW : DRUM_ROW;
    const col = Math.floor((e.clientX - box.left - LABEL) / CELL);
    const row = Math.floor((e.clientY - box.top) / rowH);
    return { col, row };
  }

  // A short sample of what a tap added, if the sound is already running.
  function preview(track, pitch) {
    const kit = audio.live();
    if (!kit) return;
    const at = kit.ctx.currentTime + 0.01;
    if (track.type === 'drum') kit.recipe({ ...track.recipe, gain: (track.recipe.gain || 1) * state.gain }, at);
    else kit.tone(track.wave, noteHz(pitch), at, 0.25, track.peak * state.gain, { attack: Math.min(track.attack, 0.25) });
  }

  function bindGrid(track, canvas) {
    let drag = null;
    let touch = null; // A finger down: the tap counts only if it ends where it started (else it was a scroll).

    // What a press on a cell does: toggles a drum hit or a note.
    function press(e) {
      audio.unlock();
      const { col, row } = cellAt(track, canvas, e);
      if (col < 0 || col >= total() || row < 0) return;
      if (track.type === 'drum') {
        const at = track.hits.indexOf(col);
        if (at >= 0) track.hits.splice(at, 1);
        else {
          track.hits.push(col);
          preview(track);
        }
      } else {
        const rows = rowsOf(track);
        if (row >= rows.length) return;
        const hit = track.notes.findIndex((n) => col >= n[0] && col < n[0] + n[2] && rowOf(rows, n[1]) === row);
        if (hit >= 0) track.notes.splice(hit, 1);
        else {
          const added = [col, rows[row], Math.min(state.noteLen, total() - col)];
          track.notes.push(added);
          if (e.pointerType !== 'touch') {
            drag = { note: added, col };
            canvas.setPointerCapture(e.pointerId);
          }
          preview(track, rows[row]);
        }
      }
      drawGrid(track);
      changed();
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (e.pointerType === 'touch') touch = { x: e.clientX, y: e.clientY };
      else press(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const { col } = cellAt(track, canvas, e);
      if (col === drag.col && drag.note[2] === Math.min(state.noteLen, total() - drag.note[0])) return;
      const length = clamp(col - drag.note[0] + 1, 1, total() - drag.note[0]);
      if (length !== drag.note[2]) {
        drag.note[2] = length;
        drawGrid(track);
        changed();
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (touch && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < 8) press(e);
      touch = null;
      drag = null;
    });
    canvas.addEventListener('pointercancel', () => {
      touch = null;
      drag = null;
    });
  }

  // ── Track cards ──

  function button(text, onClick, extra = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ui-button ${extra}`.trim();
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function select(options, value, onChange, label) {
    const el = document.createElement('select');
    el.setAttribute('aria-label', label);
    for (const [v, text] of options) el.append(new Option(text, v, false, v === value));
    el.addEventListener('change', () => onChange(el.value));
    return el;
  }

  function slider(label, min, max, step, value, onInput, format = (v) => v.toFixed(2)) {
    const wrap = document.createElement('label');
    wrap.className = 'inline';
    wrap.append(`${label} `);
    const range = document.createElement('input');
    range.type = 'range';
    range.min = min;
    range.max = max;
    range.step = step;
    range.value = value;
    const out = document.createElement('output');
    out.value = format(+value);
    range.addEventListener('input', () => {
      out.value = format(+range.value);
      onInput(+range.value);
    });
    wrap.append(range, out);
    return wrap;
  }

  function renderTracks() {
    tracksBox.textContent = '';
    grids.clear();
    state.tracks.forEach((track, index) => {
      const card = document.createElement('div');
      card.className = 'track';
      const head = document.createElement('div');
      head.className = 'track-head';
      const title = document.createElement('strong');
      title.textContent = track.name;
      head.append(title);
      if (track.type === 'note') {
        head.append(
          select(SOUND_LIST.filter((x) => x.group === 'Waves').map((x) => [x.id, x.name]), track.wave, (v) => { track.wave = v; changed(); }, `${track.name} wave`),
          slider('Loudness', 0, 0.6, 0.01, track.peak, (v) => { track.peak = v; changed(); }),
          button('Octave −', () => shift(track, -1)),
          button('Octave +', () => shift(track, 1)),
        );
      } else {
        head.append(
          select([...(track.drum ? [] : [['', 'Custom']]), ...Object.keys(DRUMS).map((d) => [d, d])], track.drum, (v) => {
            if (!v) return;
            track.drum = v;
            track.recipe = structuredClone(DRUMS[v]);
            track.name = v;
            title.textContent = v;
            drawGrid(track);
            changed();
            preview(track);
          }, 'Drum sound'),
          slider('Loudness', 0.1, 2, 0.01, track.recipe.gain || 1, (v) => { track.recipe.gain = v; changed(); }),
        );
      }
      const mute = button('Mute', () => {
        track.muted = !track.muted;
        mute.setAttribute('aria-pressed', String(track.muted));
        drawGrid(track);
        changed();
      });
      mute.setAttribute('aria-pressed', String(track.muted));
      head.append(mute, button('Remove', () => {
        state.tracks.splice(index, 1);
        renderTracks();
        changed();
      }));
      const scroll = document.createElement('div');
      scroll.className = 'grid-scroll';
      const wrap = document.createElement('div');
      wrap.className = 'grid-wrap';
      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${track.name} notes`);
      const playhead = document.createElement('div');
      playhead.className = 'playhead';
      wrap.append(canvas, playhead);
      scroll.append(wrap);
      card.append(head, scroll);
      tracksBox.append(card);
      grids.set(track.id, { canvas, wrap, playhead });
      bindGrid(track, canvas);
      drawGrid(track);
    });
    $('m-add-voice').disabled = $('m-add-drum').disabled = state.tracks.length >= MAX_TRACKS;
  }

  // Moves a note track's rows (and its notes) an octave up or down.
  function shift(track, by) {
    const oct = clamp(track.oct + by, 0, topOct());
    const moved = (oct - track.oct) * 12;
    if (!moved) return;
    track.oct = oct;
    for (const n of track.notes) n[1] = clamp(n[1] + moved, 24, 108);
    drawGrid(track);
    changed();
  }

  function refresh() {
    $('m-name').value = state.name;
    $('m-bpm').value = String(state.bpm);
    $('m-bpm-out').value = `${state.bpm} bpm`;
    $('m-volume').value = String(state.gain);
    $('m-volume-out').value = state.gain.toFixed(2);
    $('m-bars').value = String(state.bars);
    $('m-notelen').value = String(state.noteLen);
    $('m-key').value = String(state.root);
    $('m-scale').value = state.scale;
    renderTracks();
    code.value = musicLine();
    changed();
  }

  function setTune(name, source) {
    load(name, source);
    refresh();
  }

  // ── Playing ──
  // Steps are scheduled one at a time, a little ahead of the clock, into a lane that can be cut off.

  let playing = false;
  let ticker = 0;
  let lane = null;
  let nextTime = 0;
  let nextStep = 0;
  let queue = []; // The steps scheduled so far: { step, time }, for the playhead.
  let frame = 0;
  const playButton = $('m-play');

  function tick() {
    const kit = audio.live();
    if (!kit) {
      nextTime = 0; // Not running yet (or paused): start again from the top when it is.
      return;
    }
    if (!lane || lane.context !== kit.ctx) lane = kit.gainNode(1, kit.sfx);
    const now = kit.ctx.currentTime;
    if (!nextTime || nextTime < now - 0.2) {
      nextTime = now + 0.06;
      nextStep = 0;
      queue = [];
    }
    const tune = tuneOf(true);
    const clean = cleanTune(tune);
    const sec = 240 / clean.bpm / clean.steps;
    const loop = clean.total;
    if (nextStep >= loop) nextStep = 0; // The loop got shorter while playing.
    while (nextTime < now + 0.15) {
      const bar = Math.floor(nextStep / clean.steps);
      const local = nextStep % clean.steps;
      playTune(kit, clean, bar, nextTime - local * sec, lane, local, local + 1);
      queue.push({ step: nextStep, time: nextTime });
      nextTime += sec;
      nextStep = (nextStep + 1) % loop;
    }
  }

  function movePlayhead() {
    frame = requestAnimationFrame(movePlayhead);
    const kit = audio.live();
    if (!kit || !queue.length) return;
    const now = kit.ctx.currentTime;
    while (queue.length > 1 && queue[1].time <= now) queue.shift();
    const head = queue[0];
    const sec = 240 / state.bpm / state.steps;
    const pos = head.time <= now ? (head.step + (now - head.time) / sec) % total() : head.step;
    for (const { playhead } of grids.values()) {
      playhead.style.display = 'block';
      playhead.style.transform = `translateX(${LABEL + pos * CELL}px)`;
    }
  }

  function start() {
    audio.unlock();
    playing = true;
    nextTime = 0;
    playButton.textContent = '■ Stop';
    ticker = setInterval(tick, 25);
    tick();
    frame = requestAnimationFrame(movePlayhead);
  }

  function stop() {
    playing = false;
    playButton.textContent = '▶ Play';
    clearInterval(ticker);
    cancelAnimationFrame(frame);
    if (lane) {
      lane.gain.cancelScheduledValues(0);
      lane.gain.setTargetAtTime(0, lane.context.currentTime, 0.02); // Cuts off what is already scheduled.
      const old = lane;
      setTimeout(() => old.disconnect && old.disconnect(), 300);
      lane = null;
    }
    nextTime = 0;
    queue = [];
    for (const { playhead } of grids.values()) playhead.style.display = 'none';
  }

  playButton.addEventListener('click', () => (playing ? stop() : start()));

  // ── Wiring ──

  function copy(text, what) {
    const done = () => say(`Copied ${what}.`);
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.append(area);
      area.select();
      try {
        document.execCommand('copy') ? done() : say('Select the text below and copy it yourself.', true);
      } catch {
        say('Select the text below and copy it yourself.', true);
      }
      area.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  $('m-name').addEventListener('input', () => { state.name = $('m-name').value; changed(); });
  $('m-bpm').addEventListener('input', () => {
    state.bpm = +$('m-bpm').value;
    $('m-bpm-out').value = `${state.bpm} bpm`;
    changed();
  });
  $('m-volume').addEventListener('input', () => {
    state.gain = +$('m-volume').value;
    $('m-volume-out').value = state.gain.toFixed(2);
    changed();
  });
  $('m-bars').addEventListener('change', () => {
    state.bars = +$('m-bars').value;
    const end = total();
    for (const t of state.tracks) {
      if (t.type === 'note') t.notes = t.notes.filter((n) => n[0] < end).map((n) => [n[0], n[1], Math.min(n[2], end - n[0])]);
      else t.hits = t.hits.filter((h) => h < end);
    }
    renderTracks();
    changed();
  });
  $('m-notelen').addEventListener('change', () => { state.noteLen = +$('m-notelen').value; });
  for (const [i, name] of KEYS.entries()) $('m-key').append(new Option(name, i));
  for (const name of Object.keys(SCALES)) $('m-scale').append(new Option(name, name));
  $('m-key').addEventListener('change', () => {
    const by = +$('m-key').value - state.root;
    state.root = +$('m-key').value;
    for (const t of state.tracks) if (t.type === 'note') for (const n of t.notes) n[1] = clamp(n[1] + by, 24, 108);
    renderTracks();
    changed();
  });
  $('m-scale').addEventListener('change', () => {
    state.scale = $('m-scale').value;
    snapNotes();
    renderTracks();
    changed();
  });
  for (const v of Object.keys(VOICES)) $('m-add-voice').append(new Option(v, v));
  for (const d of Object.keys(DRUMS)) $('m-add-drum').append(new Option(d, d));
  $('m-add-voice').addEventListener('change', () => {
    if ($('m-add-voice').value) state.tracks.push(noteTrack($('m-add-voice').value));
    $('m-add-voice').value = '';
    renderTracks();
    changed();
  });
  $('m-add-drum').addEventListener('change', () => {
    if ($('m-add-drum').value) state.tracks.push(drumTrack($('m-add-drum').value));
    $('m-add-drum').value = '';
    renderTracks();
    changed();
  });
  for (const name of Object.keys(PRESETS)) $('m-presets').append(new Option(name, name));
  $('m-presets').addEventListener('change', () => {
    const v = $('m-presets').value;
    if (!v) return;
    setTune(v.toLowerCase().replace(/[^a-z0-9]+/g, '-'), PRESETS[v]);
    $('m-presets').value = '';
    say('Preset loaded.');
  });
  $('m-random').addEventListener('click', () => {
    setTune(state.name, randomTune());
    say('A random loop.');
  });
  $('m-clear').addEventListener('click', () => {
    setTune('my-loop', { bpm: 110, bars: 2, key: 'C', scale: 'Minor pentatonic', tracks: [{ name: 'Lead', wave: 'square', peak: 0.18, notes: [] }, { name: 'Kick', recipe: DRUMS.Kick, hits: [] }] });
    say('Started over.');
  });
  $('m-copy-line').addEventListener('click', () => copy(musicLine(), 'the music line'));
  $('m-copy-tune').addEventListener('click', () => copy(tuneText(), 'the tune'));
  $('m-load').addEventListener('click', () => {
    try {
      const { name, tune } = parseTune(code.value);
      setTune(name, tune);
      say('Loaded from the text.');
    } catch (e) {
      say(e.message, true);
    }
  });

  // ── Tabs ──

  const views = { fx: $('fx-view'), music: $('music-view') };
  function showView(name) {
    for (const [key, el] of Object.entries(views)) {
      el.hidden = key !== name;
      $(`tab-${key}`).setAttribute('aria-pressed', String(key === name));
    }
    if (name !== 'music' && playing) stop();
    if (name === 'music') drawAll(); // The grids are measured while visible.
    try {
      localStorage.setItem(TAB_KEY, name);
    } catch {}
  }
  $('tab-fx').addEventListener('click', () => showView('fx'));
  $('tab-music').addEventListener('click', () => showView('music'));
  document.addEventListener('visibilitychange', () => document.hidden && playing && stop());

  // Back to what was here last time, or a first loop to start from.
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {}
  if (saved && saved.tune && Array.isArray(saved.tune.tracks)) load(String(saved.name || 'my-loop').slice(0, 40), saved.tune);
  else load('night-drive', PRESETS['Night drive']);
  refresh();
  let tab = 'fx';
  try {
    tab = localStorage.getItem(TAB_KEY) === 'music' ? 'music' : 'fx';
  } catch {}
  showView(tab);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawAll);

  // For the check script.
  window.__music = { state, tuneOf, tuneText, musicLine, parseTune, setTune, randomTune, PRESETS, start, stop };
})();
