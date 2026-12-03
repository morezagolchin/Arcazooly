// Sound Lab: design an effect from layers, hear it, then copy it into a game. It plays through the
// same engine/core/sound.js the games use, so what it plays is what a game plays. Recipes are
// described in engine/core/sound.js; this page only edits them.

(() => {
  const STORAGE_KEY = 'arcazooly:sound-lab:draft';
  const GAMES = ['snake', 'glider', 'backroad', 'holdout'];

  // ── Layers as the editor holds them ──
  // Every field is always there (an optional one is 0 when off); a recipe only keeps what is used.

  const WAVES = SOUND_WAVES;
  const isWave = (l) => WAVES.includes(l.sound);
  const lengthOf = (id) => SOUND_LIST.find((s) => s.id === id).length;

  const newLayer = (sound = 'square') => ({
    sound, pitch: 440, slide: 0, tune: 0, notes: '', step: 0.1, at: 0, length: lengthOf(sound), volume: 0.3,
    attack: 0.005, sustain: false, byStrength: false, lowpass: 0, highpass: 0, reverb: 0, delay: 0,
  });

  // A slider per number. log: spread by ratio; off: its lowest position means "not used" (0).
  const FIELDS = [
    { key: 'pitch', label: 'Pitch (Hz)', min: 20, max: 12000, log: true, when: (l) => isWave(l) && !l.notes.trim() },
    { key: 'slide', label: 'Glide to (Hz)', min: 20, max: 12000, log: true, off: true, when: (l) => isWave(l) && !l.notes.trim() },
    { key: 'tune', label: 'Tune (semitones)', min: -24, max: 24, step: 1, when: (l) => !isWave(l) },
    { key: 'step', label: 'Note gap (s)', min: 0.01, max: 0.5, when: (l) => isWave(l) && l.notes.trim() },
    { key: 'at', label: 'Starts at (s)', min: 0, max: 2 },
    { key: 'length', label: 'Length (s)', min: 0.01, max: 2 },
    { key: 'volume', label: 'Volume', min: 0, max: 1.5 },
    { key: 'lowpass', label: 'Low-pass (Hz)', min: 40, max: 18000, log: true, off: true, effect: true },
    { key: 'highpass', label: 'High-pass (Hz)', min: 20, max: 12000, log: true, off: true, effect: true },
    { key: 'reverb', label: 'Reverb', min: 0, max: 1, off: true, effect: true },
    { key: 'delay', label: 'Delay', min: 0, max: 1, off: true, effect: true },
  ];

  // The editor's layer from a recipe's (cleaned) layer.
  function fromLayer(raw) {
    const l = newLayer(raw.sound);
    for (const key of ['pitch', 'slide', 'tune', 'step', 'at', 'length', 'volume', 'attack', 'sustain', 'byStrength', 'lowpass', 'highpass', 'reverb', 'delay']) {
      if (raw[key] !== undefined) l[key] = raw[key];
    }
    if (raw.notes) l.notes = raw.notes.join(', ');
    return l;
  }

  const round = (n) => +Number(n).toPrecision(4);
  const parseNotes = (text) => text.split(/[\s,;]+/).map(Number).filter((n) => n > 0);

  // The recipe's layer from the editor's: only the fields that matter.
  function toLayer(l) {
    const r = { sound: l.sound };
    if (isWave(l)) {
      const notes = parseNotes(l.notes);
      if (notes.length) {
        r.notes = notes.slice(0, 16).map(round); // The module plays at most 16.
        r.step = round(l.step);
      } else {
        r.pitch = round(l.pitch);
        if (l.slide) r.slide = round(l.slide);
      }
    } else if (l.tune) {
      r.tune = round(l.tune);
    }
    if (l.at) r.at = round(l.at);
    r.length = round(l.length);
    r.volume = round(l.volume);
    if (l.attack !== 0.005) r.attack = round(l.attack);
    if (l.sustain) r.sustain = true;
    for (const key of ['lowpass', 'highpass', 'reverb', 'delay']) if (l[key]) r[key] = round(l[key]);
    if (l.byStrength) r.byStrength = true;
    return r;
  }

  // ── State ──

  const state = { name: 'my-sound', gain: 1, layers: [], strength: 1 };

  const recipe = () => {
    const r = {};
    if (state.gain !== 1) r.gain = round(state.gain);
    r.layers = state.layers.map(toLayer);
    return r;
  };

  function load(name, source) {
    state.name = name;
    state.gain = recipeNumber(source.gain, 1, 0, 3);
    state.layers = cleanRecipe(source).map(fromLayer);
  }

  // ── Presets, randomising ──

  const PRESETS = {
    'Laser': { layers: [{ sound: 'sawtooth', pitch: 1800, slide: 200, length: 0.22, volume: 0.25, delay: 0.25 }] },
    'Coin': { layers: [{ sound: 'square', notes: [988, 1319], step: 0.07, length: 0.14, volume: 0.18 }] },
    'Jump': { layers: [{ sound: 'pulse', pitch: 250, slide: 700, length: 0.18, volume: 0.22 }] },
    'Hit': { layers: [
      { sound: 'square', pitch: 220, slide: 60, length: 0.1, volume: 0.3 },
      { sound: 'white', length: 0.1, volume: 0.4, lowpass: 1500 },
    ] },
    'Explosion': { layers: [
      { sound: 'white', length: 0.7, volume: 0.9, lowpass: 900, reverb: 0.3 },
      { sound: 'triangle', pitch: 90, slide: 28, length: 0.6, volume: 0.8 },
    ] },
    'Power-up': { layers: [{ sound: 'triangle', notes: [523, 659, 784, 1047], step: 0.08, length: 0.16, volume: 0.3, reverb: 0.25 }] },
    'Electric motor': { gain: 0.1, layers: [
      { sound: 'thin', pitch: 80, slide: 86, length: 0.7, volume: 0.35, attack: 0.1, sustain: true },
      { sound: 'organ', pitch: 240, slide: 256, length: 0.7, volume: 0.22, attack: 0.1, sustain: true },
      { sound: 'sine', pitch: 2400, slide: 2480, length: 0.7, volume: 0.04, attack: 0.1, sustain: true },
      { sound: 'steam', length: 0.7, volume: 0.2, attack: 0.1, sustain: true },
    ] },
    'Whoosh': { layers: [{ sound: 'wind', length: 0.45, volume: 1, attack: 0.15 }] },
    'Game over': { layers: [{ sound: 'triangle', notes: [392, 311, 233], step: 0.22, length: 0.35, volume: 0.35, reverb: 0.3 }] },
    'Drip in a cave': { layers: [{ sound: 'sine', pitch: 1500, slide: 800, length: 0.08, volume: 0.35, delay: 0.5, reverb: 0.5 }] },
    'Radio static': { layers: [{ sound: 'static', length: 0.6, volume: 0.35, lowpass: 6000 }] },
    'Kick': { layers: [{ sound: 'kick', length: 0.2, volume: 0.85 }] },
    'Snare': { layers: [{ sound: 'snare', length: 0.15, volume: 0.6, reverb: 0.15 }] },
    'Cowbell': { layers: [{ sound: 'cowbell', length: 0.25, volume: 0.5 }] },
    'Crash': { layers: [{ sound: 'crash', length: 0.9, volume: 0.6 }] },
  };

  const rand = (a, b) => a + Math.random() * (b - a);
  const logRand = (a, b) => a * (b / a) ** Math.random();
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const PERCUSSION = SOUND_LIST.filter((s) => s.group === 'Percussion');
  const NOISES = SOUND_LIST.filter((s) => s.group === 'Noise');

  // A fresh sound from one of a few shapes of sound, with random numbers and sometimes an effect.
  function randomRecipe() {
    const kind = pick(['blip', 'laser', 'boom', 'chime', 'whirr', 'zap', 'hit']);
    const wave = () => pick(WAVES);
    let layers;
    if (kind === 'blip') {
      const f = logRand(300, 1400);
      layers = [{ sound: wave(), pitch: f, slide: f * rand(0.6, 1.8), length: rand(0.06, 0.2), volume: 0.25 }];
    } else if (kind === 'laser') {
      layers = [{ sound: wave(), pitch: logRand(900, 2800), slide: logRand(80, 400), length: rand(0.1, 0.35), volume: 0.25 }];
    } else if (kind === 'boom') {
      layers = [
        { sound: pick(['white', 'brown', 'pink']), length: rand(0.3, 0.9), volume: 0.8, lowpass: logRand(400, 1600) },
        { sound: pick(['sine', 'triangle', 'kick']), pitch: rand(60, 140), slide: rand(24, 40), tune: rand(-8, 0), length: rand(0.3, 0.7), volume: 0.7 },
      ];
    } else if (kind === 'chime') {
      const base = rand(60, 76);
      const notes = Array.from({ length: Math.floor(rand(2, 5)) }, () => 440 * 2 ** ((base + pick([0, 2, 4, 7, 9, 12, 14, 16]) - 69) / 12));
      layers = [{ sound: pick(['triangle', 'sine', 'organ', 'pulse']), notes, step: rand(0.06, 0.14), length: 0.2, volume: 0.25 }];
    } else if (kind === 'whirr') {
      const f = logRand(60, 240);
      layers = [
        { sound: pick(['thin', 'sawtooth', 'reed']), pitch: f, slide: f * rand(0.9, 1.4), length: 0.7, volume: 0.3, attack: 0.1, sustain: true },
        { sound: pick(['steam', 'wind', 'static']), length: 0.7, volume: 0.15, attack: 0.1, sustain: true },
      ];
    } else if (kind === 'zap') {
      layers = [{ sound: pick(NOISES).id, tune: Math.round(rand(-6, 12)), length: rand(0.15, 0.5), volume: 0.5, highpass: logRand(300, 3000) }];
    } else {
      layers = [{ sound: pick(PERCUSSION).id, tune: Math.round(rand(-6, 6)), length: 0.2, volume: 0.6 }];
    }
    const last = layers[layers.length - 1];
    if (Math.random() < 0.35) last.reverb = rand(0.15, 0.6);
    if (Math.random() < 0.25) last.delay = rand(0.2, 0.5);
    if (Math.random() < 0.2) last.lowpass = logRand(800, 5000);
    return { layers };
  }

  // Nudges every number a little, to explore around a sound that is nearly right.
  function mutate() {
    for (const l of state.layers) {
      for (const key of ['pitch', 'slide', 'length', 'volume', 'lowpass', 'highpass', 'reverb', 'delay']) {
        if (l[key]) l[key] *= rand(0.85, 1.15);
      }
      if (!isWave(l) && l.tune) l.tune = Math.round(l.tune + rand(-1.5, 1.5));
      l.notes = parseNotes(l.notes).map((f) => round(f * rand(0.97, 1.03))).join(', ');
      clampLayer(l);
    }
  }

  // Keeps an edited layer inside what the module accepts.
  function clampLayer(l) {
    for (const f of FIELDS) {
      if (f.off && !l[f.key]) continue;
      l[f.key] = Math.max(f.min, Math.min(f.max, l[f.key]));
    }
  }

  // ── Showing the recipe as code, and reading it back ──

  const keyText = (name) => (/^[A-Za-z_$][\w$]*$/.test(name) ? name : `'${name}'`);
  function valueText(v) {
    if (typeof v === 'string') return `'${v}'`;
    if (Array.isArray(v)) return `[${v.join(', ')}]`;
    if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${valueText(x)}`).join(', ')} }`;
    return String(v);
  }
  const layerText = (r) => `{ ${Object.entries(r).map(([k, v]) => `${k}: ${valueText(v)}`).join(', ')} }`;

  // The recipe as a JavaScript object, in the style of the games' sound files.
  function recipeText(r, indent = '') {
    const head = r.gain ? `gain: ${r.gain}, ` : '';
    if (r.layers.length === 1) return `{ ${head}layers: [${layerText(r.layers[0])}] }`;
    return `{ ${head}layers: [\n${r.layers.map((l) => `${indent}  ${layerText(l)},\n`).join('')}${indent}] }`;
  }

  const soundName = () => state.name.trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'sound';
  const tableEntry = () => `${keyText(soundName())}: ${recipeText(recipe(), '    ')},`;
  const playCall = (game) => `${game}Audio.play('${soundName()}');`;

  // Reads pasted code: a bare object, a `name: {…},` line, or `const x = {…};`. Gives the object and its name.
  function readObject(text, fallbackName) {
    const a = text.indexOf('{');
    const b = text.lastIndexOf('}');
    if (a < 0 || b < a) throw new Error('No { … } found.');
    const name = /^\s*(?:(?:const|let|var)\s+)?['"]?([\w-]+)['"]?\s*[:=]\s*$/.exec(text.slice(0, a));
    const json = text.slice(a, b + 1)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/([^\w.])\.(\d)/g, '$10.$2')
      .replace(/'/g, '"')
      .replace(/([{,[]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":')
      .replace(/,(\s*[}\]])/g, '$1');
    try {
      return { name: name ? name[1] : fallbackName, value: JSON.parse(json) };
    } catch (e) {
      if (/\}\s*,\s*['"]?[\w-]+['"]?\s*:\s*\{/.test(json)) throw new Error('That looks like several things: paste one at a time.');
      throw new Error(`Could not read it: ${e.message}`);
    }
  }

  function parseText(text) {
    const { name, value } = readObject(text, state.name);
    if (!value || !Array.isArray(value.layers)) throw new Error('A recipe has a layers list: { layers: [ … ] }.');
    return { name, recipe: value };
  }

  // ── Page ──

  const $ = (id) => document.getElementById(id);
  const nameInput = $('name');
  const presetSelect = $('presets');
  const strengthInput = $('strength');
  const volumeInput = $('volume');
  const autoplay = $('autoplay');
  const layersBox = $('layers');
  const codeBox = $('code');
  const gameSelect = $('game');
  const status = $('status');
  const canvas = $('wave');

  function say(text, bad = false) {
    status.textContent = text;
    status.toggleAttribute('data-bad', bad);
  }

  // The sounds go through the games' own module: one effect, named 'preview'.
  const sounds = {};
  const audio = createAudio({ sfxGain: 0.8, sounds });
  audio.listen();
  // Silent while the tab is hidden.
  document.addEventListener('visibilitychange', () => audio.setAway(document.hidden));

  function play() {
    sounds.preview = recipe();
    audio.unlock();
    audio.play('preview', state.strength);
  }

  let timer = 0;
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: state.name, recipe: recipe() }));
    } catch {}
  }

  // Redraws what depends on the recipe (a moment after the last change).
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      drawWave();
      if (document.activeElement !== codeBox) codeBox.value = tableEntry();
      save();
    }, 80);
  }

  // ── Waveform: the recipe rendered offline, drawn as its loudness over time ──

  const MIXER = 0.8 * 0.85; // The lab's effects volume times the mixer's headroom.
  let waveToken = 0;
  async function drawWave() {
    const token = ++waveToken;
    const r = recipe();
    const seconds = recipeSeconds(r);
    const rate = 22050;
    let samples = null;
    try {
      const offline = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
      const out = offline.createGain();
      out.gain.value = MIXER;
      out.connect(offline.destination);
      playRecipe(makeKit(offline, out, makeNoise(offline)), r, 0, state.strength, out);
      samples = (await offline.startRendering()).getChannelData(0);
    } catch {}
    if (token !== waveToken) return;
    paintWave(samples, seconds);
  }

  function paintWave(samples, seconds) {
    const dpr = devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    const style = getComputedStyle(document.body);
    const ink = style.getPropertyValue('--text').trim() || '#333';
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 0.25;
    g.fillStyle = ink;
    g.fillRect(0, Math.floor(h / 2), w, 1);
    g.globalAlpha = 1;
    $('wave-end').textContent = `${seconds.toFixed(2)} s`;
    if (!samples) {
      g.fillStyle = ink;
      g.font = `${12 * dpr}px sans-serif`;
      g.fillText('This browser cannot draw the sound.', 10 * dpr, 20 * dpr);
      return;
    }
    // The picture is stretched to fill its box; the number says how loud the sound really is
    // (1 is as loud as the mixer allows before it distorts).
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    $('wave-peak').textContent = `Peak level ${(peak / MIXER).toFixed(2)}`;
    const scale = Math.max(peak, 0.01);
    g.fillStyle = ink;
    const per = samples.length / w;
    for (let x = 0; x < w; x++) {
      let lo = 0;
      let hi = 0;
      for (let i = Math.floor(x * per), end = Math.min(samples.length, Math.floor((x + 1) * per) + 1); i < end; i++) {
        if (samples[i] < lo) lo = samples[i];
        if (samples[i] > hi) hi = samples[i];
      }
      const top = h / 2 - (hi / scale) * (h / 2 - 2);
      const bottom = h / 2 - (lo / scale) * (h / 2 - 2);
      g.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
  }

  // ── Layer controls ──

  function toPosition(f, value) {
    if (!value && f.off) return 0;
    const t = f.log ? Math.log(value / f.min) / Math.log(f.max / f.min) : (value - f.min) / (f.max - f.min);
    return Math.round(Math.max(0, Math.min(1, t)) * 1000);
  }

  function fromPosition(f, pos) {
    if (!pos && f.off) return 0;
    const t = pos / 1000;
    return f.log ? f.min * (f.max / f.min) ** t : f.min + t * (f.max - f.min);
  }

  const show = (n) => (n >= 100 ? String(Math.round(n)) : String(round(n)));

  // What decides which fields a layer shows. A change that leaves it the same needs no redraw,
  // which would throw away the control being used (and the keyboard focus on it).
  const shownFor = new WeakMap();
  const shape = (l) => [isWave(l) ? 1 : 0, l.notes.trim() ? 1 : 0].join();
  const redrawIfNeeded = (layer) => {
    if (shownFor.get(layer) !== shape(layer)) renderLayers();
  };

  function sliderRow(layer, f) {
    const row = document.createElement('label');
    row.className = 'field';
    const name = document.createElement('span');
    name.textContent = f.label;
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '1000';
    range.value = String(toPosition(f, layer[f.key]));
    const number = document.createElement('input');
    number.type = 'number';
    number.step = f.step || 'any';
    number.min = String(f.off ? 0 : f.min);
    const sync = () => {
      number.value = layer[f.key] ? show(layer[f.key]) : f.off ? 0 : show(layer[f.key]);
      row.classList.toggle('off', f.off && !layer[f.key]);
    };
    sync();
    range.addEventListener('input', () => {
      layer[f.key] = fromPosition(f, +range.value);
      if (f.step) layer[f.key] = Math.round(layer[f.key] / f.step) * f.step;
      sync();
      changed();
    });
    number.addEventListener('input', () => {
      const v = parseFloat(number.value);
      if (!isFinite(v)) return;
      layer[f.key] = f.off && v <= 0 ? 0 : Math.max(f.min, Math.min(f.max, v));
      range.value = String(toPosition(f, layer[f.key]));
      row.classList.toggle('off', f.off && !layer[f.key]);
      changed();
    });
    const commit = () => {
      redrawIfNeeded(layer); // Some fields show only for some settings.
      if (autoplay.checked) play();
    };
    range.addEventListener('change', commit);
    number.addEventListener('change', commit);
    row.append(name, range, number);
    return row;
  }

  // The sound menu: 8 waves, then noises and percussion.
  function soundRow(layer) {
    const row = document.createElement('label');
    row.className = 'field wide';
    const name = document.createElement('span');
    name.textContent = 'Sound';
    const select = document.createElement('select');
    for (const group of ['Waves', 'Noise', 'Percussion']) {
      const g = document.createElement('optgroup');
      g.label = group;
      for (const s of SOUND_LIST.filter((x) => x.group === group)) g.append(new Option(s.name, s.id, false, s.id === layer.sound));
      select.append(g);
    }
    select.addEventListener('change', () => {
      // A new sound keeps a length the player chose, but a stock length follows the sound.
      if (layer.length === lengthOf(layer.sound)) layer.length = lengthOf(select.value);
      layer.sound = select.value;
      renderLayers();
      changed();
      if (autoplay.checked) play();
    });
    row.append(name, select);
    return row;
  }

  function selectRow(layer, key, label, options) {
    const row = document.createElement('label');
    row.className = 'field wide';
    const name = document.createElement('span');
    name.textContent = label;
    const select = document.createElement('select');
    for (const [value, text] of options) {
      const o = new Option(text, value, false, layer[key] === value);
      select.append(o);
    }
    select.addEventListener('change', () => {
      layer[key] = select.value;
      redrawIfNeeded(layer);
      changed();
      if (autoplay.checked) play();
    });
    row.append(name, select);
    return row;
  }

  function textRow(layer, key, label, placeholder) {
    const row = document.createElement('label');
    row.className = 'field wide';
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = layer[key];
    input.placeholder = placeholder;
    input.addEventListener('input', () => {
      layer[key] = input.value;
      changed();
    });
    input.addEventListener('change', () => {
      redrawIfNeeded(layer);
      if (autoplay.checked) play();
    });
    row.append(name, input);
    return row;
  }

  function checkRow(layer, key, label) {
    const row = document.createElement('label');
    row.className = 'field wide';
    const name = document.createElement('span');
    name.textContent = label;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = layer[key];
    box.style.justifySelf = 'start';
    box.addEventListener('change', () => {
      layer[key] = box.checked;
      changed();
    });
    row.append(name, box);
    return row;
  }

  function button(text, onClick, extra = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ui-button ${extra}`.trim();
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderLayers() {
    layersBox.textContent = '';
    state.layers.forEach((layer, index) => {
      const card = document.createElement('div');
      card.className = 'layer';
      shownFor.set(layer, shape(layer));
      const head = document.createElement('div');
      head.className = 'layer-head';
      const title = document.createElement('strong');
      title.textContent = `Layer ${index + 1}`;
      head.append(
        title,
        button('Play alone', () => {
          sounds.preview = { gain: state.gain, layers: [toLayer(layer)] };
          audio.unlock();
          audio.play('preview', state.strength);
        }),
        button('Copy', () => {
          if (state.layers.length < MAX_LAYERS) state.layers.splice(index + 1, 0, { ...layer });
          renderLayers();
          changed();
        }),
        button('Remove', () => {
          state.layers.splice(index, 1);
          renderLayers();
          changed();
        }),
      );
      card.append(head);
      card.append(soundRow(layer));
      if (isWave(layer)) card.append(textRow(layer, 'notes', 'Notes (Hz)', 'blank for one pitch, or e.g. 523, 659, 784'));
      let effects = false;
      for (const f of FIELDS) {
        if (f.when && !f.when(layer)) continue;
        if (f.effect && !effects) {
          effects = true;
          const heading = document.createElement('strong');
          heading.className = 'effects-title';
          heading.textContent = 'Effects (slide left for off)';
          card.append(heading);
        }
        card.append(sliderRow(layer, f));
      }
      card.append(checkRow(layer, 'byStrength', 'Quieter when far'));
      layersBox.append(card);
    });
    $('add-layer').disabled = state.layers.length >= MAX_LAYERS;
  }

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

  function refresh() {
    nameInput.value = state.name;
    volumeInput.value = String(state.gain);
    $('volume-out').value = state.gain.toFixed(2);
    renderLayers();
    codeBox.value = tableEntry();
    drawWave();
    save();
  }

  function setRecipe(name, source) {
    load(name, source);
    refresh();
  }

  nameInput.addEventListener('input', () => {
    state.name = nameInput.value;
    changed();
  });
  volumeInput.addEventListener('input', () => {
    state.gain = +volumeInput.value;
    $('volume-out').value = state.gain.toFixed(2);
    changed();
  });
  volumeInput.addEventListener('change', () => autoplay.checked && play());
  strengthInput.addEventListener('input', () => {
    state.strength = +strengthInput.value;
    $('strength-out').value = state.strength.toFixed(2);
    changed();
  });
  strengthInput.addEventListener('change', () => autoplay.checked && play());

  for (const name of Object.keys(PRESETS)) presetSelect.append(new Option(name, name));
  presetSelect.addEventListener('change', () => {
    if (!presetSelect.value) return;
    setRecipe(presetSelect.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'), PRESETS[presetSelect.value]);
    presetSelect.value = '';
    say('Preset loaded.');
    play();
  });

  for (const g of GAMES) gameSelect.append(new Option(g[0].toUpperCase() + g.slice(1), g));

  $('play').addEventListener('click', play);
  $('random').addEventListener('click', () => {
    setRecipe(state.name, randomRecipe());
    say('A random sound.');
    play();
  });
  $('mutate').addEventListener('click', () => {
    mutate();
    refresh();
    say('Nudged every number a little.');
    play();
  });
  $('clear').addEventListener('click', () => {
    setRecipe('my-sound', { layers: [{ sound: 'square', pitch: 440, length: 0.2, volume: 0.3 }] });
    say('Started over.');
  });
  $('add-layer').addEventListener('click', () => {
    if (state.layers.length >= MAX_LAYERS) return;
    state.layers.push(newLayer());
    renderLayers();
    changed();
  });
  $('copy-recipe').addEventListener('click', () => copy(recipeText(recipe()), 'the recipe'));
  $('copy-entry').addEventListener('click', () => copy(tableEntry(), `the table entry for "${soundName()}"`));
  $('copy-call').addEventListener('click', () => copy(playCall(gameSelect.value), 'the play call'));
  $('load-text').addEventListener('click', () => {
    try {
      const { name, recipe: pasted } = parseText(codeBox.value);
      setRecipe(name, pasted);
      say('Loaded from the text.');
    } catch (e) {
      say(e.message, true);
    }
  });

  // Back to what was here last time, or a first sound to start from.
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {}
  if (saved && saved.recipe && Array.isArray(saved.recipe.layers) && saved.recipe.layers.length) load(String(saved.name || 'my-sound'), saved.recipe);
  else load('my-sound', PRESETS.Coin);
  state.name = state.name.slice(0, 40);
  refresh();
  addEventListener('resize', changed);

  // For the Music view (music.js) and the check script.
  window.labAudio = audio;
  window.labRead = readObject;
  window.__lab = { state, recipe, recipeText, parseText, tableEntry, setRecipe, PRESETS, randomRecipe, mutate };
})();
