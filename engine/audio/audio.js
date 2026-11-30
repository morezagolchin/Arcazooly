// arcazooly engine, audio: synthesized sound with Web Audio (no files, so pages also work opened
// from disk). Classic script: everything here is a global. Nothing is created until unlock() is
// called from a player's key press, tap or click. Without Web Audio it stays silent and never
// throws. It only listens to the game and never changes it.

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

  // ── Nodes ──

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
    source.start(t, Math.random() * 0.5);
    source.stop(t + duration + 0.02);
    return filter;
  }

  // Moves a parameter smoothly towards a value.
  function glide(param, value, tau = 0.05) {
    param.setTargetAtTime(value, ctx.currentTime, tau);
  }

  function buildGraph() {
    const master = gainNode(0.85, ctx.destination); // Headroom for everything sounding at once.
    sfx = gainNode(prefs.sounds ? sfxGain : 0, master);
    musicOut = gainNode(0, master);
    // One second of white noise, for rumbles, squeals and bumps.
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const made = { ctx, noise, sfx, gainNode, filterNode, tone, hiss, glide };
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
    const sound = () => {
      try {
        sounds[name](kit, ctx.currentTime + 0.01, clamp01(strength));
      } catch {}
    };
    if (ctx.state === 'running') {
      sound();
      return;
    }
    // Anything scheduled now would wait at the frozen clock and sound all at once later (a held
    // finger doesn't count as a gesture until it lifts). Play it only if the context wakes promptly.
    const asked = Date.now();
    if (resuming) {
      resuming.then(() => {
        if (Date.now() - asked < LATE_MS && ctx.state === 'running' && wanted() === 'running') sound();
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
