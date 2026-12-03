// arcazooly engine, audio: synthesized sound with Web Audio (no files, so pages also work opened
// from disk). Classic script: everything here is a global. Nothing is created until unlock() is
// called from a player's key press, tap or click. Without Web Audio it stays silent and never
// throws. It only listens to the game and never changes it.

// ── The kit ──

// gainNode and filterNode for a context: a node wired to `to` with its settings.
function nodeHelpers(ctx) {
  function gainNode(value, to) {
    const node = ctx.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  }

  function filterNode(type, freq, q, to) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = freq;
    node.Q.value = q;
    node.connect(to);
    return node;
  }

  return { gainNode, filterNode };
}

// Sound's own random numbers. It never touches Math.random, so playing a sound can't change what a
// game with a seeded or replayed Math.random does next.
let soundSeed = 0x2545f491;
function soundRandom() {
  soundSeed = (soundSeed + 0x6d2b79f5) | 0;
  let t = Math.imul(soundSeed ^ (soundSeed >>> 15), 1 | soundSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// One second of white noise, for rumbles, squeals and bumps.
function makeNoise(ctx) {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = soundRandom() * 2 - 1;
  return noise;
}

// The tools an effect is made with, on any context (a real one, or an OfflineAudioContext for
// drawing a sound). Everything lands in `sfx` unless a call says `to`.
function makeKit(ctx, sfx, noise) {
  const { gainNode, filterNode } = nodeHelpers(ctx);

  // A quick attack, then a fade to nothing by the end.
  function envelope(t, duration, peak, attack, to) {
    const g = gainNode(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    return g;
  }

  function tone(type, freq, t, duration, peak, { attack = 0.005, to = sfx, slideTo = 0 } = {}) {
    const osc = makeOsc(ctx, type);
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    osc.connect(envelope(t, duration, peak, attack, to));
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  // A burst of filtered noise; returns the filter so its frequency can be swept.
  function hiss(type, freq, t, duration, peak, { attack = 0.005, to = sfx, q = 1 } = {}) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = filterNode(type, freq, q, envelope(t, duration, peak, attack, to));
    source.connect(filter);
    source.start(t, soundRandom() * 0.5);
    source.stop(t + duration + 0.02);
    return filter;
  }

  // Moves a parameter smoothly towards a value.
  function glide(param, value, tau = 0.05) {
    param.setTargetAtTime(value, ctx.currentTime, tau);
  }

  const kit = { ctx, noise, sfx, gainNode, filterNode, tone, hiss, glide };
  kit.recipe = (recipe, t, strength = 1, to = sfx) => playRecipe(kit, recipe, t, strength, to);
  return kit;
}

// createAudio(options) returns one game's sound. All options are optional:
//   sfxGain, musicGain   how loud effects and music are (0 to 1)
//   sounds               { name: (kit, t, strength) => … }, the effects play(name) knows
//   music                { barSeconds, bars, schedule(kit, bar, t, to) }, a tune that loops, or a tune
//                        written in the Sound Lab (see "Tunes" below)
//   build(kit)           makes the game's continuous voices once the context exists
// It returns:
//   listen()                 unlock on the player's first gesture (call once)
//   setGameState(state)      silent while 'paused'
//   setAway(bool)            silent while the tab is hidden or unfocused
//   setPrefs({ music, sounds })
//   play(name, strength), startMusic()
//   live()                   the kit while changes can be heard, else null; silence(gainNodes)
//   unlock(), info(), clearLog()
// A kit is what those functions get: { ctx, noise, sfx, gainNode, filterNode, tone, hiss, glide }.
function createAudio({ sfxGain = 0.7, musicGain = 0.32, sounds = {}, music = null, build = () => {} } = {}) {
  if (music && music.tracks) music = tuneMusic(music);
  const LOG_SIZE = 300;
  const LATE_MS = 250; // An effect that couldn't start within this long is dropped.

  let ctx = null;
  let kit = null;
  let sfx = null;
  let musicOut = null;
  let noise = null;
  let unlocked = false;
  let failed = false;
  let resuming = null; // The latest ctx.resume(), settled once the browser lets sound through.
  let gameState = 'ready';
  let away = false;
  const prefs = { music: true, sounds: true };
  const log = [];
  let musicStarted = false;
  let musicTimer = 0;
  let nextBar = 0;
  let barNo = 0;

  // What the audio should be doing: silent until a gesture, and while paused or looked away from.
  const wanted = () => (!unlocked ? 'locked' : !away && gameState !== 'paused' ? 'running' : 'suspended');
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  function buildGraph() {
    const { gainNode } = nodeHelpers(ctx);
    const master = gainNode(0.85, ctx.destination); // Headroom for everything sounding at once.
    sfx = gainNode(prefs.sounds ? sfxGain : 0, master);
    musicOut = gainNode(0, master);
    noise = makeNoise(ctx);
    const made = makeKit(ctx, sfx, noise);
    build(made);
    kit = made;
  }

  // ── Effects ──

  // Plays a named effect (strength 0 to 1) and notes it in the log.
  function play(name, strength = 1) {
    const heard = !!kit && wanted() === 'running' && prefs.sounds;
    log.push({ name, heard });
    if (log.length > LOG_SIZE) log.shift();
    if (!heard) return;
    const start = () => {
      try {
        const sound = sounds[name];
        const at = ctx.currentTime + 0.01;
        if (typeof sound === 'function') sound(kit, at, clamp01(strength));
        else playRecipe(kit, sound, at, clamp01(strength));
      } catch {}
    };
    if (ctx.state === 'running') {
      start();
      return;
    }
    // Anything scheduled now would wait at the frozen clock and sound all at once later (a held
    // finger doesn't count as a gesture until it lifts). Play it only if the context wakes promptly.
    const asked = Date.now();
    if (resuming) {
      resuming.then(() => {
        if (Date.now() - asked < LATE_MS && ctx.state === 'running' && wanted() === 'running') start();
      }).catch(() => {});
    }
  }

  // ── Continuous voices ──

  // The kit while the game's voices can be heard changing, otherwise null.
  function live() {
    return kit && wanted() === 'running' && ctx.state === 'running' ? kit : null;
  }

  // Fades out the gain nodes of continuous voices.
  function silence(gainNodes) {
    if (!kit) return;
    for (const { gain } of gainNodes) {
      gain.cancelScheduledValues(ctx.currentTime);
      // While suspended there is nothing to fade, and no tail should be left for later.
      if (wanted() === 'running') gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      else gain.setValueAtTime(0, ctx.currentTime);
    }
  }

  // ── Music ──

  // Queues bars a little ahead of the clock.
  function tick() {
    if (!kit || ctx.state !== 'running') return;
    if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.05; // Don't catch up on missed bars.
    try {
      while (nextBar < ctx.currentTime + 0.6) {
        music.schedule(kit, barNo++ % music.bars, nextBar, musicOut);
        nextBar += music.barSeconds;
      }
    } catch {}
  }

  function updateTimer() {
    const on = !!kit && musicStarted && prefs.music && wanted() === 'running';
    if (on && !musicTimer) musicTimer = setInterval(tick, 250);
    else if (!on && musicTimer) {
      clearInterval(musicTimer);
      musicTimer = 0;
    }
  }

  function fadeMusic(seconds) {
    if (!kit) return;
    const { gain } = musicOut;
    const now = ctx.currentTime;
    gain.cancelScheduledValues(now);
    if (!prefs.music || !musicStarted) {
      gain.setValueAtTime(0, now);
      return;
    }
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(musicGain, now + seconds);
  }

  // Fades the tune in the first time; later calls do nothing. Notes are only queued by tick(),
  // which waits for the context to be running.
  function startMusic() {
    if (!music || musicStarted || !unlocked) return;
    musicStarted = true;
    fadeMusic(2);
    updateTimer();
  }

  // ── State ──

  // Suspends or resumes the whole context, so everything falls silent at once.
  function apply() {
    if (ctx) {
      try {
        const run = wanted() === 'running';
        const done = run ? ctx.resume() : ctx.suspend();
        resuming = run && done ? done : null;
        if (done) done.catch(() => {});
      } catch {}
    }
    updateTimer();
  }

  // Called from the player's own key presses, taps and clicks: browsers only allow sound then.
  function unlock() {
    unlocked = true;
    if (!ctx && !failed) {
      try {
        const Context = window.AudioContext || window.webkitAudioContext;
        ctx = new Context();
        buildGraph();
      } catch {
        failed = true;
        ctx = null;
        kit = null;
      }
    }
    apply();
  }

  // Unlocks on the player's first gesture. Captured, so it runs before the game's own handlers
  // (pointerup too: on touch screens that's what counts).
  function listen() {
    for (const type of ['keydown', 'pointerdown', 'pointerup', 'click']) {
      addEventListener(type, () => unlock(), true);
    }
  }

  function setGameState(state) {
    gameState = state;
    apply();
  }

  function setAway(isAway) {
    away = isAway;
    apply();
  }

  function setPrefs({ music: wantMusic, sounds: wantSounds }) {
    const musicChanged = prefs.music !== !!wantMusic;
    prefs.music = !!wantMusic;
    prefs.sounds = !!wantSounds;
    if (kit) {
      sfx.gain.setValueAtTime(prefs.sounds ? sfxGain : 0, ctx.currentTime);
      if (musicChanged) fadeMusic(0.3);
    }
    updateTimer();
  }

  function info() {
    return { wanted: wanted(), ctxState: ctx ? ctx.state : 'none', music: prefs.music, sounds: prefs.sounds, log: log.slice() };
  }

  function clearLog() {
    log.length = 0;
  }

  return { unlock, listen, setGameState, setAway, setPrefs, play, live, silence, startMusic, info, clearLog };
}

// The frequency of a MIDI note number, for tunes.
const noteHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// The Music and Sounds switches, saved under `key`: a setting, not a score. Both start on.
function loadSoundSettings(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved) return { music: saved.music !== false, sounds: saved.sounds !== false };
  } catch {}
  return { music: true, sounds: true };
}

function saveSoundSettings(key, settings) {
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {}
}

// ── Sounds and recipes ──

// What a layer can play: 8 waves for notes, then noises and percussion. `length` is the usual
// length in seconds that the Lab starts a new layer with.
const SOUND_LIST = [
  { id: 'sine', name: 'Sine', group: 'Waves', length: 0.2 },
  { id: 'triangle', name: 'Triangle', group: 'Waves', length: 0.2 },
  { id: 'square', name: 'Square', group: 'Waves', length: 0.2 },
  { id: 'sawtooth', name: 'Saw', group: 'Waves', length: 0.2 },
  { id: 'pulse', name: 'Pulse', group: 'Waves', length: 0.2 },
  { id: 'thin', name: 'Thin pulse', group: 'Waves', length: 0.2 },
  { id: 'organ', name: 'Organ', group: 'Waves', length: 0.2 },
  { id: 'reed', name: 'Reed', group: 'Waves', length: 0.2 },
  { id: 'white', name: 'White noise', group: 'Noise', length: 0.3 },
  { id: 'pink', name: 'Pink noise', group: 'Noise', length: 0.3 },
  { id: 'brown', name: 'Brown noise', group: 'Noise', length: 0.3 },
  { id: 'static', name: 'Static', group: 'Noise', length: 0.3 },
  { id: 'wind', name: 'Wind', group: 'Noise', length: 0.5 },
  { id: 'steam', name: 'Steam', group: 'Noise', length: 0.3 },
  { id: 'kick', name: 'Kick', group: 'Percussion', length: 0.2 },
  { id: 'snare', name: 'Snare', group: 'Percussion', length: 0.15 },
  { id: 'hat', name: 'Hi-hat', group: 'Percussion', length: 0.05 },
  { id: 'openhat', name: 'Open hat', group: 'Percussion', length: 0.18 },
  { id: 'clap', name: 'Clap', group: 'Percussion', length: 0.12 },
  { id: 'tom', name: 'Tom', group: 'Percussion', length: 0.22 },
  { id: 'rim', name: 'Rim shot', group: 'Percussion', length: 0.04 },
  { id: 'cowbell', name: 'Cowbell', group: 'Percussion', length: 0.25 },
  { id: 'shaker', name: 'Shaker', group: 'Percussion', length: 0.12 },
  { id: 'crash', name: 'Crash', group: 'Percussion', length: 0.9 },
];
const SOUND_WAVES = SOUND_LIST.filter((s) => s.group === 'Waves').map((s) => s.id);
const NATIVE_WAVES = ['sine', 'triangle', 'square', 'sawtooth'];

// An oscillator of any of the 8 waves. The four extra ones are drawn from harmonics.
const periodicWaves = new WeakMap();
function makeOsc(ctx, type) {
  const osc = ctx.createOscillator();
  if (NATIVE_WAVES.includes(type)) {
    osc.type = type;
    return osc;
  }
  let cache = periodicWaves.get(ctx);
  if (!cache) periodicWaves.set(ctx, (cache = {}));
  if (!cache[type]) {
    const N = 48;
    const real = new Float32Array(N + 1);
    const imag = new Float32Array(N + 1);
    if (type === 'pulse' || type === 'thin') {
      const duty = type === 'pulse' ? 0.25 : 0.125;
      for (let n = 1; n <= N; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    } else if (type === 'organ') {
      [1, 0.6, 0.4, 0.25, 0.15, 0.1].forEach((a, i) => { imag[i + 1] = a; });
    } else {
      for (let n = 1; n <= N; n += 2) imag[n] = 1 / n ** 1.2; // Reed: odd harmonics, like a clarinet.
    }
    cache[type] = ctx.createPeriodicWave(real, imag);
  }
  osc.setPeriodicWave(cache[type]);
  return osc;
}

// A recipe is plain data, so the Sound Lab can design it and a game can hold it in its `sounds`
// table: { gain, layers: [layer, …] } with up to 4 layers played together (gain scales them all).
//   layer  { sound, pitch, slide, notes, step, tune, at, length, volume, attack, sustain, byStrength,
//            lowpass, highpass, reverb, delay }
//   sound       one of SOUND_LIST: a wave, a noise or a percussion sound
//   pitch       Hz of a wave; slide: the Hz it glides to; notes: a list of Hz played in turn, `step` s apart
//   tune        semitones up or down for a noise or percussion sound
//   at, length  when it starts and how long it lasts (seconds); volume 0 to 1.5
//   attack      fade-in seconds; sustain: stay level, fading out in the last 0.15 s (else it dies away)
//   byStrength  quieter when play() is given a low strength (a far-off footstep)
//   effects     lowpass / highpass: the cutoff in Hz; reverb / delay: how much (0 to 1). Off when missing.
// Recipes of the earlier kind ({ kind: 'tone' | 'noise', … }) are still read and turned into these.
const MAX_LAYERS = 4;
const REVERB_SECONDS = 1.4;
const DELAY_SECONDS = 0.14;

// A number from a recipe, kept in range; anything else becomes the fallback.
function recipeNumber(value, fallback, low, high) {
  const n = typeof value === 'number' && isFinite(value) ? value : fallback;
  return Math.max(low, Math.min(high, n));
}

// A layer of the earlier kind as one of these.
function upgradeLayer(old) {
  const out = { at: old.at, length: old.length, volume: old.peak, attack: old.attack, byStrength: old.byStrength };
  if (old.shape === 'hold') out.sustain = true;
  if (old.kind === 'noise') {
    out.sound = old.sweepTo ? 'wind' : 'white';
    const f = old.freq || 1000;
    if (old.filter === 'lowpass') out.lowpass = f;
    else if (old.filter === 'highpass') out.highpass = f;
    else if (!old.sweepTo) {
      out.highpass = f / 1.3;
      out.lowpass = f * 1.3;
    }
    return out;
  }
  out.sound = old.wave;
  out.pitch = old.freq;
  out.slide = old.slideTo;
  out.notes = old.notes;
  out.step = old.step;
  return out;
}

// A recipe's layers with every field filled in and in range: what playRecipe and the Lab both read.
function cleanRecipe(recipe) {
  const layers = Array.isArray(recipe && recipe.layers) ? recipe.layers.slice(0, MAX_LAYERS) : [];
  return layers.map((raw) => {
    const layer = raw && raw.kind ? upgradeLayer(raw) : raw || {};
    const sound = SOUND_LIST.some((s) => s.id === layer.sound) ? layer.sound : 'sine';
    const length = recipeNumber(layer.length, 0.2, 0.01, 4);
    const out = {
      sound,
      at: recipeNumber(layer.at, 0, 0, 4),
      length,
      volume: recipeNumber(layer.volume, 0.3, 0, 1.5),
      attack: recipeNumber(layer.attack, 0.005, 0.001, length),
      sustain: !!layer.sustain,
      byStrength: !!layer.byStrength,
    };
    if (SOUND_WAVES.includes(sound)) {
      out.pitch = recipeNumber(layer.pitch, 440, 20, 18000);
      if (layer.slide) out.slide = recipeNumber(layer.slide, out.pitch, 20, 18000);
      if (Array.isArray(layer.notes) && layer.notes.length) {
        out.notes = layer.notes.slice(0, 16).map((f) => recipeNumber(f, 440, 20, 18000));
        out.step = recipeNumber(layer.step, 0.1, 0.01, 1);
      }
    } else {
      out.tune = recipeNumber(layer.tune, 0, -24, 24);
    }
    if (layer.lowpass) out.lowpass = recipeNumber(layer.lowpass, 4000, 40, 18000);
    if (layer.highpass) out.highpass = recipeNumber(layer.highpass, 400, 20, 12000);
    if (layer.reverb) out.reverb = recipeNumber(layer.reverb, 0.3, 0.01, 1);
    if (layer.delay) out.delay = recipeNumber(layer.delay, 0.3, 0.01, 1);
    return out;
  });
}

// How long a recipe sounds in all (echoes and reverb included), for a Lab that draws it.
function recipeSeconds(recipe) {
  let end = 0.05;
  for (const l of cleanRecipe(recipe)) {
    const tail = Math.max(l.reverb ? REVERB_SECONDS : 0, l.delay ? DELAY_SECONDS * 6 : 0);
    end = Math.max(end, l.at + (l.notes ? (l.notes.length - 1) * l.step : 0) + l.length + tail);
  }
  return end + 0.05;
}

// The sound of a room, made once per context: noise that fades away.
const reverbBuffers = new WeakMap();
function reverbBuffer(ctx) {
  let buffer = reverbBuffers.get(ctx);
  if (!buffer) {
    const length = Math.floor(ctx.sampleRate * REVERB_SECONDS);
    buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (soundRandom() * 2 - 1) * (1 - i / length) ** 2.5;
    }
    reverbBuffers.set(ctx, buffer);
  }
  return buffer;
}

// Where a layer's sound goes in: low-pass, then high-pass, then delay, then reverb, then out.
function layerInput(kit, l, to) {
  const { ctx, gainNode, filterNode } = kit;
  let next = to;
  if (l.reverb) {
    const conv = ctx.createConvolver();
    conv.buffer = reverbBuffer(ctx);
    conv.connect(gainNode(l.reverb * 1.2, next));
    const split = gainNode(1, gainNode(1, next));
    split.connect(conv);
    next = split;
  }
  if (l.delay) {
    const delay = ctx.createDelay(1);
    delay.delayTime.value = DELAY_SECONDS;
    delay.connect(gainNode(0.4, delay)); // The echo feeds itself, a little quieter each time.
    delay.connect(gainNode(l.delay, next));
    const split = gainNode(1, gainNode(1, next));
    split.connect(delay);
    next = split;
  }
  if (l.highpass) next = filterNode('highpass', l.highpass, 0.7, next);
  if (l.lowpass) next = filterNode('lowpass', l.lowpass, 0.7, next);
  return next;
}

// A level that rises over `attack` and then dies away (or holds, then fades in the last 0.15 s).
function levelNode(kit, out, t, length, peak, attack, sustain) {
  const g = kit.gainNode(0, out);
  const rise = Math.min(attack, length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + rise);
  if (sustain) {
    g.gain.setValueAtTime(peak, t + Math.max(rise, length - 0.15));
    g.gain.linearRampToValueAtTime(0, t + length);
  } else {
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
  }
  return g;
}

// The noise and percussion sounds. Each gets: the kit, where it goes, start time, length, loudness
// and a pitch ratio (from tune). Built from short pieces: a burst of filtered noise, a falling tone.
const SOUND_PARTS = (() => {
  // Noise through a filter, optionally sweeping to another frequency.
  const burst = (kit, out, t, length, peak, type, freq, { q = 0.7, attack = 0.003, sweepTo = 0 } = {}) => {
    const { ctx } = kit;
    const src = ctx.createBufferSource();
    src.buffer = kit.noise;
    src.loop = true;
    const filter = kit.filterNode(type, freq, q, levelNode(kit, out, t, length, peak, attack, false));
    if (sweepTo) {
      filter.frequency.setValueAtTime(freq, t);
      filter.frequency.exponentialRampToValueAtTime(sweepTo, t + length);
    }
    src.connect(filter);
    src.start(t, soundRandom() * 0.5);
    src.stop(t + length + 0.02);
    return filter;
  };
  // A tone gliding from f0 to f1.
  const voice = (kit, out, t, length, peak, wave, f0, f1 = f0, attack = 0.003) => {
    const osc = makeOsc(kit.ctx, wave);
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + length);
    osc.connect(levelNode(kit, out, t, length, peak, attack, false));
    osc.start(t);
    osc.stop(t + length + 0.02);
  };
  return {
    white: (k, o, t, L, p) => burst(k, o, t, L, p, 'lowpass', 18000, { attack: 0.005 }),
    pink: (k, o, t, L, p) => {
      burst(k, o, t, L, p * 1.1, 'lowpass', 2200, { q: 0.5, attack: 0.005 });
      burst(k, o, t, L, p * 0.25, 'lowpass', 9000, { q: 0.5, attack: 0.005 });
    },
    brown: (k, o, t, L, p, r) => burst(k, o, t, L, p * 2.5, 'lowpass', 220 * r, { q: 0.6, attack: 0.005 }),
    static: (k, o, t, L, p, r) => {
      // Noise chopped by a fast, uneven flutter: the crackle of a bad radio.
      const chop = k.gainNode(0.5, levelNode(k, o, t, L, p, 0.005, false));
      const lfo = k.ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.setValueAtTime(37 * r, t);
      lfo.connect(k.gainNode(0.5, chop.gain));
      lfo.start(t);
      lfo.stop(t + L + 0.02);
      const src = k.ctx.createBufferSource();
      src.buffer = k.noise;
      src.loop = true;
      src.connect(k.filterNode('highpass', 1800 * r, 0.7, chop));
      src.start(t, soundRandom() * 0.5);
      src.stop(t + L + 0.02);
    },
    wind: (k, o, t, L, p, r) => burst(k, o, t, L, p * 1.4, 'bandpass', 300 * r, { q: 1.2, attack: L * 0.4, sweepTo: 1400 * r }),
    steam: (k, o, t, L, p, r) => burst(k, o, t, L, p, 'highpass', 5000 * r, { attack: 0.02 }),
    kick: (k, o, t, L, p, r) => {
      voice(k, o, t, L, p, 'sine', 150 * r, 45 * r);
      burst(k, o, t, 0.02, p * 0.4, 'lowpass', 1800, { attack: 0.001 });
    },
    snare: (k, o, t, L, p, r) => {
      burst(k, o, t, L, p * 0.8, 'bandpass', 1800 * r, { q: 0.8, attack: 0.002 });
      voice(k, o, t, L * 0.55, p * 0.6, 'triangle', 200 * r, 120 * r);
    },
    hat: (k, o, t, L, p, r) => burst(k, o, t, L, p * 0.8, 'highpass', 7000 * r, { attack: 0.001 }),
    openhat: (k, o, t, L, p, r) => burst(k, o, t, L, p * 0.7, 'highpass', 6500 * r, { attack: 0.001 }),
    clap: (k, o, t, L, p, r) => {
      for (let i = 0; i < 3; i++) burst(k, o, t + i * 0.012, 0.03, p * 0.7, 'bandpass', 1500 * r, { q: 1.2, attack: 0.001 });
      burst(k, o, t + 0.036, L, p * 0.9, 'bandpass', 1500 * r, { q: 1.2, attack: 0.003 });
    },
    tom: (k, o, t, L, p, r) => voice(k, o, t, L, p, 'sine', 220 * r, 90 * r),
    rim: (k, o, t, L, p, r) => {
      voice(k, o, t, Math.min(L, 0.04), p * 0.5, 'square', 1700 * r, 1500 * r, 0.001);
      burst(k, o, t, Math.min(L, 0.03), p * 0.6, 'bandpass', 3200 * r, { attack: 0.001 });
    },
    cowbell: (k, o, t, L, p, r) => {
      const ring = k.filterNode('bandpass', 900 * r, 1.5, levelNode(k, o, t, L, p * 0.7, 0.002, false));
      for (const f of [560, 845]) {
        const osc = k.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f * r, t);
        osc.connect(ring);
        osc.start(t);
        osc.stop(t + L + 0.02);
      }
    },
    shaker: (k, o, t, L, p, r) => burst(k, o, t, L, p * 0.7, 'highpass', 6000 * r, { attack: L * 0.35 }),
    crash: (k, o, t, L, p, r) => {
      burst(k, o, t, L, p * 0.6, 'highpass', 4000 * r, { attack: 0.003 });
      burst(k, o, t, L * 0.6, p * 0.3, 'bandpass', 7000 * r, { attack: 0.003 });
    },
  };
})();

// Plays a recipe on a kit, starting at time t. `to` is where it lands (the effects mixer by default).
function playRecipe(kit, recipe, t, strength = 1, to = kit.sfx) {
  const gain = recipeNumber(recipe && recipe.gain, 1, 0, 3);
  for (const l of cleanRecipe(recipe)) {
    const peak = l.volume * gain * (l.byStrength ? strength : 1);
    if (peak <= 0) continue;
    const input = layerInput(kit, l, to);
    const start = t + l.at;
    if (SOUND_PARTS[l.sound]) {
      SOUND_PARTS[l.sound](kit, input, start, l.length, peak, 2 ** (l.tune / 12));
      continue;
    }
    // A wave: one note, or a run of them.
    (l.notes || [l.pitch]).forEach((f, n) => {
      const at = start + (l.notes ? n * l.step : 0);
      const osc = makeOsc(kit.ctx, l.sound);
      osc.frequency.setValueAtTime(f, at);
      if (l.slide) osc.frequency.exponentialRampToValueAtTime(l.slide, at + l.length);
      osc.connect(levelNode(kit, input, at, l.length, peak, l.attack, l.sustain));
      osc.start(at);
      osc.stop(at + l.length + 0.02);
    });
  }
}

// ── Tunes ──

// A short loop as plain data, written in the Sound Lab's Music view:
//   { bpm, bars, steps, gain, tracks: [track, …] }   (key, scale and name are only for the Lab)
//   pitched track  { wave (one of the 8 waves), peak, attack, notes: [[step, midi, lengthInSteps], …] }
//   drum track     { recipe, hits: [step, …] }       any effect recipe, played on each hit
// A bar is four beats long and has `steps` steps (16 by default: sixteenth notes). Step numbers
// count from the start of the loop, so a two-bar loop has steps 0 to 31.
function cleanTune(tune) {
  const t = tune || {};
  const steps = [8, 16, 32].includes(t.steps) ? t.steps : 16;
  const bars = Math.round(recipeNumber(t.bars, 1, 1, 8));
  const total = steps * bars;
  const tracks = (Array.isArray(t.tracks) ? t.tracks.slice(0, 8) : []).map((raw) => {
    const track = raw || {};
    const out = { peak: recipeNumber(track.peak, 0.25, 0, 1.5) };
    if (track.recipe || Array.isArray(track.hits)) {
      out.recipe = track.recipe || { layers: [] };
      out.hits = (Array.isArray(track.hits) ? track.hits.slice(0, 512) : []).map((h) => Math.floor(recipeNumber(h, 0, 0, total - 1)));
    } else {
      out.wave = SOUND_WAVES.includes(track.wave) ? track.wave : 'square';
      out.attack = recipeNumber(track.attack, 0.01, 0.001, 0.5);
      out.notes = (Array.isArray(track.notes) ? track.notes.slice(0, 512) : []).map((n) => {
        const note = Array.isArray(n) ? n : [];
        return [Math.floor(recipeNumber(note[0], 0, 0, total - 1)), Math.round(recipeNumber(note[1], 60, 24, 108)), recipeNumber(note[2], 1, 0.25, total)];
      });
    }
    return out;
  });
  return { clean: true, bpm: recipeNumber(t.bpm, 110, 40, 240), steps, bars, total, gain: recipeNumber(t.gain, 1, 0, 3), tracks };
}

const tuneStepSeconds = (clean) => 240 / clean.bpm / clean.steps;

// Plays one bar of a tune: t is the time the bar starts. from and upto pick a range of steps in
// the bar (the Lab plays one step at a time, so edits are heard quickly).
function playTune(kit, tune, bar, t, to = kit.sfx, from = 0, upto = Infinity) {
  const clean = tune.clean === true ? tune : cleanTune(tune);
  const sec = tuneStepSeconds(clean);
  const first = bar * clean.steps + from;
  const last = Math.min(bar * clean.steps + upto, (bar + 1) * clean.steps);
  const at = (step) => t + (step - bar * clean.steps) * sec;
  for (const track of clean.tracks) {
    const peak = track.peak * clean.gain;
    if (track.hits) {
      const recipe = clean.gain === 1 ? track.recipe : { ...track.recipe, gain: recipeNumber(track.recipe.gain, 1, 0, 3) * clean.gain };
      for (const h of track.hits) if (h >= first && h < last) playRecipe(kit, recipe, at(h), 1, to);
    } else {
      for (const [step, midi, length] of track.notes) {
        if (step < first || step >= last) continue;
        const long = Math.max(0.04, length * sec);
        kit.tone(track.wave, noteHz(midi), at(step), long, peak, { attack: Math.min(track.attack, long), to });
      }
    }
  }
}

// A tune as createAudio's `music` option.
function tuneMusic(tune) {
  const clean = cleanTune(tune);
  return { barSeconds: clean.steps * tuneStepSeconds(clean), bars: clean.bars, schedule: (kit, bar, t, to) => playTune(kit, clean, bar, t, to) };
}

// ── The sound button ──

// Wires the page's mute button (a .sound-toggle) and the M key to a game's audio, remembering the
// choice under `storageKey`. Music stays off unless the game has some. Returns { toggle, isOn }.
function bindSound(audio, { storageKey, button = null, music = false } = {}) {
  let on = loadSoundSettings(storageKey).sounds;
  const apply = () => {
    audio.setPrefs({ music: music && on, sounds: on });
    if (button) {
      button.toggleAttribute('data-muted', !on);
      button.setAttribute('aria-label', on ? 'Mute' : 'Unmute');
    }
  };
  const toggle = () => {
    on = !on;
    saveSoundSettings(storageKey, { music: music && on, sounds: on });
    apply();
  };
  if (button) button.addEventListener('click', toggle);
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) toggle();
  });
  audio.listen();
  apply();
  return { toggle, isOn: () => on };
}
