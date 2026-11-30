// Backroad sound: effects, engine and music, all synthesized with Web Audio (no files, so it
// also works opened from disk). Nothing is created until unlock() is called from a player's
// key press, tap or click. Without Web Audio the module stays silent and never throws.
// It only listens to the game and never changes it.

const backroadAudio = (() => {
  const SFX_GAIN = 0.7;
  const MUSIC_GAIN = 0.32;
  const GEARS = [0, 30, 55, 85, 115, 175]; // km/h where each of the five fake gears starts.
  const LOG_SIZE = 300;
  const LATE_MS = 250; // An effect that couldn't start within this long is dropped.
  // Each car's engine: pitch scales the note, ratio sets the second oscillator against the first,
  // cutoff scales the low-pass and level the loudness.
  const VOICES = {
    hatch: { waves: ['sawtooth', 'square'], pitch: 1, ratio: 1, cutoff: 1, level: 1 },
    sport: { waves: ['sawtooth', 'sawtooth'], pitch: 1.3, ratio: 1.5, cutoff: 1.6, level: 0.95 }, // Higher and brighter.
    jeep: { waves: ['sawtooth', 'square'], pitch: 0.75, ratio: 0.5, cutoff: 0.7, level: 1.25 }, // A deep rumble.
  };

  // The tune: 8 bars of 4/4 at 96 BPM (20 s) in G major, written for this game.
  const BEAT = 0.625;
  const BASS = [43, 40, 48, 50, 43, 47, 48, 50]; // One root note (MIDI) per bar.
  const LEAD = [ // [beat, MIDI note, beats] per bar.
    [[0, 74, 1], [1, 71, 0.5], [1.5, 74, 0.5], [2, 79, 1.5], [3.5, 78, 0.5]],
    [[0, 76, 1], [1, 74, 0.5], [1.5, 71, 0.5], [2, 67, 2]],
    [[0, 76, 1], [1, 79, 0.5], [1.5, 76, 0.5], [2, 74, 1], [3, 72, 1]],
    [[0, 69, 1], [1, 71, 0.5], [1.5, 72, 0.5], [2, 74, 2]],
    [[0, 74, 1], [1, 71, 0.5], [1.5, 74, 0.5], [2, 81, 1.5], [3.5, 79, 0.5]],
    [[0, 78, 1], [1, 74, 0.5], [1.5, 71, 0.5], [2, 66, 2]],
    [[0, 67, 0.5], [0.5, 69, 0.5], [1, 71, 0.5], [1.5, 72, 0.5], [2, 76, 1], [3, 74, 1]],
    [[0, 69, 1.5], [1.5, 71, 0.5], [2, 69, 1]],
  ];

  let ctx = null;
  let nodes = null; // The mixer and the three continuous voices.
  let unlocked = false;
  let failed = false;
  let resuming = null; // The latest ctx.resume(), settled once the browser lets sound through.
  let gameState = 'ready';
  let voice = VOICES.hatch;
  let away = false;
  const prefs = { music: true, sounds: true };
  const log = [];
  let musicStarted = false;
  let musicTimer = 0;
  let nextBar = 0;
  let barNo = 0;

  // What the audio should be doing: silent until a gesture, and while paused or looked away from.
  const wanted = () => (!unlocked ? 'locked' : !away && gameState !== 'paused' ? 'running' : 'suspended');
  const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  // ── Graph ──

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

  function buildGraph() {
    const master = gainNode(0.85, ctx.destination); // Headroom for everything sounding at once.
    const sfx = gainNode(prefs.sounds ? SFX_GAIN : 0, master);
    const music = gainNode(0, master);
    // One second of white noise, for the tyres, the grass and the bumps.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    // Engine: a sawtooth and a square, softened by a low-pass.
    const engineGain = gainNode(0, sfx);
    const engineFilter = filterNode('lowpass', 900, 1, engineGain);
    const saw = ctx.createOscillator();
    saw.type = voice.waves[0];
    saw.frequency.value = 52;
    const square = ctx.createOscillator();
    square.type = voice.waves[1];
    square.frequency.value = 26;
    saw.connect(engineFilter);
    square.connect(engineFilter);
    saw.start();
    square.start();

    // Tyre squeal and grass rumble: the same looped noise through two filters. The rumble sits
    // at a few hundred Hz, where a phone speaker can still play it.
    const squealGain = gainNode(0, sfx);
    const rumbleGain = gainNode(0, sfx);
    const loop = ctx.createBufferSource();
    loop.buffer = noise;
    loop.loop = true;
    loop.connect(filterNode('bandpass', 2400, 6, squealGain));
    loop.connect(filterNode('bandpass', 320, 0.9, rumbleGain));
    loop.start();

    nodes = { sfx, music, noise, saw, square, engineFilter, engineGain, squealGain, rumbleGain };
  }

  // ── Voices ──

  // A quick attack, then a fade to nothing by the end.
  function envelope(t, duration, peak, attack, to) {
    const g = gainNode(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    return g;
  }

  function tone(type, freq, t, duration, peak, { attack = 0.005, to = nodes.sfx, slideTo = 0 } = {}) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    osc.connect(envelope(t, duration, peak, attack, to));
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  // A burst of filtered noise; returns the filter so its frequency can be swept.
  function hiss(type, freq, t, duration, peak, { attack = 0.005, to = nodes.sfx, q = 1 } = {}) {
    const source = ctx.createBufferSource();
    source.buffer = nodes.noise;
    source.loop = true;
    const filter = filterNode(type, freq, q, envelope(t, duration, peak, attack, to));
    source.connect(filter);
    source.start(t, Math.random() * 0.5);
    source.stop(t + duration + 0.02);
    return filter;
  }

  const SOUNDS = {
    beep: (t) => tone('square', 440, t, 0.12, 0.25),
    go: (t) => tone('square', 880, t, 0.35, 0.25),
    cp: (t) => [880, 880].forEach((f, n) => tone('triangle', f, t + n * 0.13, 0.12, 0.35)),
    'cp-up': (t) => [659, 880].forEach((f, n) => tone('triangle', f, t + n * 0.13, 0.12, 0.35)),
    finish: (t) => [523, 659, 784].forEach((f, n) => tone('triangle', f, t + n * 0.1, n === 2 ? 0.3 : 0.12, 0.35)),
    'finish-best': (t) => [523, 659, 784, 1047, 1319].forEach((f, n) => tone('square', f, t + n * 0.1, n === 4 ? 0.5 : 0.12, 0.18)),
    thud: (t, strength) => {
      tone('sine', 90, t, 0.18, 0.5 * strength, { slideTo: 45 });
      hiss('lowpass', 400, t, 0.14, 0.5 * strength);
    },
    rustle: (t) => hiss('highpass', 2500, t, 0.2, 0.12, { attack: 0.02 }),
    whoosh: (t) => {
      const filter = hiss('bandpass', 300, t, 0.45, 1.4, { attack: 0.15 });
      filter.frequency.setValueAtTime(300, t);
      filter.frequency.exponentialRampToValueAtTime(1500, t + 0.4);
    },
  };

  // Plays a named effect (strength 0 to 1 for the thud) and notes it in the log.
  function play(name, strength = 1) {
    const heard = !!nodes && wanted() === 'running' && prefs.sounds;
    log.push({ name, heard });
    if (log.length > LOG_SIZE) log.shift();
    if (!heard) return;
    const sound = () => {
      try {
        SOUNDS[name](ctx.currentTime + 0.01, clamp01(strength));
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

  // ── Engine ──

  function glide(param, value, tau = 0.05) {
    param.setTargetAtTime(value, ctx.currentTime, tau);
  }

  // Called every frame with what the car is doing. slip is the sideways angle in radians.
  function engine({ kmh, gas, brake, slip, grass, running, countdown }) {
    if (!nodes || wanted() !== 'running' || ctx.state !== 'running') return;
    let g = 0;
    while (g < GEARS.length - 2 && kmh >= GEARS[g + 1]) g++;
    const frac = clamp01((kmh - GEARS[g]) / (GEARS[g + 1] - GEARS[g]));
    const f = countdown ? 52 : 60 + 95 * frac + 8 * g;
    const note = (f / 2) * voice.pitch;
    glide(nodes.saw.frequency, note);
    glide(nodes.square.frequency, note * voice.ratio);
    glide(nodes.engineFilter.frequency, (600 + 6 * f) * voice.cutoff);
    glide(nodes.engineGain.gain, !running ? 0 : (gas ? 0.11 : 0.055) * voice.level);

    const speed = kmh / 3.6;
    let squeal = 0;
    if (running && grass < 0.5) {
      if (speed > 5) squeal = clamp01((Math.abs(slip) - 0.105) / 0.15) * 0.75;
      if (brake && kmh > 40) squeal = Math.max(squeal, 0.45);
    }
    glide(nodes.squealGain.gain, squeal);
    glide(nodes.rumbleGain.gain, running && grass > 0.5 ? 0.8 * Math.min(1, speed / 20) : 0);
  }

  function engineOff() {
    if (!nodes) return;
    for (const { gain } of [nodes.engineGain, nodes.squealGain, nodes.rumbleGain]) {
      gain.cancelScheduledValues(ctx.currentTime);
      // While suspended there is nothing to fade, and no tail should be left for later.
      if (wanted() === 'running') gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      else gain.setValueAtTime(0, ctx.currentTime);
    }
  }

  // ── Music ──

  function scheduleBar(bar, t) {
    const to = nodes.music;
    const root = BASS[bar];
    for (const [beat, midi] of [[0, root], [1, root], [2, root + 7], [3, root]]) {
      tone('triangle', frequency(midi), t + beat * BEAT, 0.9 * BEAT, 0.35, { attack: 0.01, to });
    }
    for (const [beat, midi, beats] of LEAD[bar]) {
      tone('sine', frequency(midi), t + beat * BEAT, beats * BEAT, 0.16, { attack: 0.03, to });
    }
    for (let beat = 0; beat < 4; beat++) hiss('highpass', 6000, t + (beat + 0.5) * BEAT, 0.03, 0.05, { to });
  }

  // Queues bars a little ahead of the clock.
  function tick() {
    if (!nodes || ctx.state !== 'running') return;
    if (nextBar < ctx.currentTime) nextBar = ctx.currentTime + 0.05; // Don't catch up on missed bars.
    try {
      while (nextBar < ctx.currentTime + 0.6) {
        scheduleBar(barNo++ % 8, nextBar);
        nextBar += 4 * BEAT;
      }
    } catch {}
  }

  function updateTimer() {
    const on = !!nodes && musicStarted && prefs.music && wanted() === 'running';
    if (on && !musicTimer) musicTimer = setInterval(tick, 250);
    else if (!on && musicTimer) {
      clearInterval(musicTimer);
      musicTimer = 0;
    }
  }

  function fadeMusic(seconds) {
    if (!nodes) return;
    const { gain } = nodes.music;
    const now = ctx.currentTime;
    gain.cancelScheduledValues(now);
    if (!prefs.music || !musicStarted) {
      gain.setValueAtTime(0, now);
      return;
    }
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(MUSIC_GAIN, now + seconds);
  }

  // Fades the tune in the first time; later calls do nothing. Notes are only queued by tick(),
  // which waits for the context to be running.
  function startMusic() {
    if (musicStarted || !unlocked) return;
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
        nodes = null;
      }
    }
    apply();
  }

  function setGameState(state) {
    gameState = state;
    apply();
  }

  function setAway(isAway) {
    away = isAway;
    apply();
  }

  // Picks the engine voice of a car (by its id).
  function setCar(id) {
    voice = VOICES[id] || VOICES.hatch;
    if (!nodes) return;
    nodes.saw.type = voice.waves[0];
    nodes.square.type = voice.waves[1];
  }

  function setPrefs({ music, sounds }) {
    const musicChanged = prefs.music !== !!music;
    prefs.music = !!music;
    prefs.sounds = !!sounds;
    if (nodes) {
      nodes.sfx.gain.setValueAtTime(prefs.sounds ? SFX_GAIN : 0, ctx.currentTime);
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

  return { unlock, setGameState, setAway, setCar, setPrefs, play, engine, engineOff, startMusic, info, clearLog };
})();
