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
    const osc = ctx.createOscillator();
    osc.type = type;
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
//   music                { barSeconds, bars, schedule(kit, bar, t, to) }, a tune that loops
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

// ── Recipes ──

// An effect as plain data, so the Sound Lab can design it and a game can hold it in its `sounds`
// table: { gain, layers: [layer, …] } (gain scales every peak, default 1). Times are in seconds, peaks are loudness (0 to 1.5), frequencies Hz.
//   tone layer   { kind: 'tone', wave: 'sine'|'square'|'sawtooth'|'triangle', freq, slideTo,
//                  at, length, peak, attack, notes: [freq, …], step, lastLength,
//                  shape: 'decay'|'hold', release, tremolo: { rate, depth }, byStrength }
//   noise layer  { kind: 'noise', filter: 'lowpass'|'highpass'|'bandpass', freq, sweepTo,
//                  sweepTime, q, at, length, peak, attack, shape, release, tremolo, byStrength }
// notes plays each frequency in turn, `step` apart. 'decay' fades out over the whole length;
// 'hold' stays level and fades in the last `release`. tremolo flutters the volume (depth 0 to 1).
// byStrength scales the peak by the strength play() was given (a far-off footstep).
const RECIPE_WAVES = ['sine', 'square', 'sawtooth', 'triangle'];
const RECIPE_FILTERS = ['lowpass', 'highpass', 'bandpass'];

// A number from a recipe, kept in range; anything else becomes the fallback.
function recipeNumber(value, fallback, low, high) {
  const n = typeof value === 'number' && isFinite(value) ? value : fallback;
  return Math.max(low, Math.min(high, n));
}

// A recipe's layers with every field filled in and in range: what playRecipe and the Lab both read.
function cleanRecipe(recipe) {
  const layers = Array.isArray(recipe && recipe.layers) ? recipe.layers.slice(0, 16) : [];
  return layers.map((raw) => {
    const layer = raw || {};
    const noise = layer.kind === 'noise';
    const length = recipeNumber(layer.length, 0.2, 0.01, 4);
    const out = {
      kind: noise ? 'noise' : 'tone',
      at: recipeNumber(layer.at, 0, 0, 4),
      length,
      peak: recipeNumber(layer.peak, 0.3, 0, 1.5),
      attack: recipeNumber(layer.attack, 0.005, 0.001, length),
      shape: layer.shape === 'hold' ? 'hold' : 'decay',
      release: recipeNumber(layer.release, 0.1, 0.01, length),
      byStrength: !!layer.byStrength,
    };
    const t = layer.tremolo;
    if (t && typeof t === 'object' && recipeNumber(t.depth, 0, 0, 1) > 0) {
      out.tremolo = { rate: recipeNumber(t.rate, 30, 0.5, 200), depth: recipeNumber(t.depth, 0.5, 0, 1) };
    }
    if (noise) {
      out.filter = RECIPE_FILTERS.includes(layer.filter) ? layer.filter : 'bandpass';
      out.freq = recipeNumber(layer.freq, 1000, 20, 18000);
      out.q = recipeNumber(layer.q, 1, 0.1, 30);
      if (layer.sweepTo) {
        out.sweepTo = recipeNumber(layer.sweepTo, out.freq, 20, 18000);
        out.sweepTime = recipeNumber(layer.sweepTime, length, 0.01, 4);
      }
    } else {
      out.wave = RECIPE_WAVES.includes(layer.wave) ? layer.wave : 'sine';
      out.freq = recipeNumber(layer.freq, 440, 20, 18000);
      if (layer.slideTo) out.slideTo = recipeNumber(layer.slideTo, out.freq, 20, 18000);
      if (Array.isArray(layer.notes) && layer.notes.length) {
        out.notes = layer.notes.slice(0, 16).map((f) => recipeNumber(f, 440, 20, 18000));
        out.step = recipeNumber(layer.step, 0.1, 0.01, 1);
        if (layer.lastLength) out.lastLength = recipeNumber(layer.lastLength, length, 0.01, 4);
      }
    }
    return out;
  });
}

// How long a recipe sounds in all, for a Lab that draws it.
function recipeSeconds(recipe) {
  let end = 0.05;
  for (const l of cleanRecipe(recipe)) {
    const last = l.notes ? l.at + (l.notes.length - 1) * l.step + (l.lastLength || l.length) : l.at + l.length;
    end = Math.max(end, last);
  }
  return end + 0.05;
}

// Plays a recipe on a kit, starting at time t. `to` is where it lands (the effects mixer by default).
function playRecipe(kit, recipe, t, strength = 1, to = kit.sfx) {
  const gain = recipeNumber(recipe && recipe.gain, 1, 0, 3);
  for (const l of cleanRecipe(recipe)) {
    const peak = l.peak * gain * (l.byStrength ? strength : 1);
    const start = t + l.at;
    const plain = l.shape === 'decay' && !l.tremolo;

    if (l.kind === 'tone' && plain) {
      // Played one after another, or once.
      const freqs = l.notes || [l.freq];
      freqs.forEach((f, n) => {
        const length = l.notes && n === freqs.length - 1 && l.lastLength ? l.lastLength : l.length;
        kit.tone(l.wave, f, start + (l.notes ? n * l.step : 0), length, peak, { attack: l.attack, to, slideTo: l.slideTo || 0 });
      });
    } else if (l.kind === 'noise' && plain) {
      const filter = kit.hiss(l.filter, l.freq, start, l.length, peak, { attack: l.attack, to, q: l.q });
      if (l.sweepTo) {
        filter.frequency.setValueAtTime(l.freq, start);
        filter.frequency.exponentialRampToValueAtTime(l.sweepTo, start + l.sweepTime);
      }
    } else {
      // A held or fluttering voice, built by hand.
      const { ctx, gainNode, filterNode } = kit;
      const freqs = l.kind === 'tone' && l.notes ? l.notes : [l.freq];
      freqs.forEach((f, n) => {
        const at = start + (l.notes ? n * l.step : 0);
        const length = l.notes && n === freqs.length - 1 && l.lastLength ? l.lastLength : l.length;
        const out = gainNode(0, to);
        out.gain.setValueAtTime(0, at);
        out.gain.linearRampToValueAtTime(peak, at + Math.min(l.attack, length));
        if (l.shape === 'hold') {
          out.gain.setValueAtTime(peak, at + Math.max(l.attack, length - l.release));
          out.gain.linearRampToValueAtTime(0, at + length);
        } else {
          out.gain.exponentialRampToValueAtTime(0.001, at + length);
        }
        let into = out;
        let lfo = null;
        if (l.tremolo) {
          // The voice's own volume sits at 1 and dips by `depth` as the flutter swings.
          const flutter = gainNode(1 - l.tremolo.depth / 2, out);
          into = flutter;
          lfo = ctx.createOscillator();
          lfo.frequency.setValueAtTime(l.tremolo.rate, at);
          lfo.connect(gainNode(l.tremolo.depth / 2, flutter.gain));
          lfo.start(at);
          lfo.stop(at + length + 0.02);
        }
        let source;
        if (l.kind === 'tone') {
          source = ctx.createOscillator();
          source.type = l.wave;
          source.frequency.setValueAtTime(f, at);
          if (l.slideTo) source.frequency.exponentialRampToValueAtTime(l.slideTo, at + length);
          source.connect(into);
          source.start(at);
        } else {
          source = ctx.createBufferSource();
          source.buffer = kit.noise;
          source.loop = true;
          const filter = filterNode(l.filter, l.freq, l.q, into);
          if (l.sweepTo) {
            filter.frequency.setValueAtTime(l.freq, at);
            filter.frequency.exponentialRampToValueAtTime(l.sweepTo, at + l.sweepTime);
          }
          source.connect(filter);
          source.start(at, soundRandom() * 0.5);
        }
        source.stop(at + length + 0.02);
      });
    }
  }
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
