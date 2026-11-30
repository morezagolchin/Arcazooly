// Backroad sound: its effects, engine, tyres and tune, on the shared engine/audio (which handles
// unlocking, the mixer, muting and pausing). It only listens to the game and never changes it.

const backroadAudio = (() => {
  const GEARS = [0, 30, 55, 85, 115, 175]; // km/h where each of the five fake gears starts.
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

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  let voice = VOICES.hatch;
  let nodes = null; // The three continuous voices, once there is a context.

  // ── Continuous voices ──

  function build({ ctx, noise, sfx, gainNode, filterNode }) {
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

    nodes = { saw, square, engineFilter, engineGain, squealGain, rumbleGain };
  }

  // ── Effects ──

  const SOUNDS = {
    beep: ({ tone }, t) => tone('square', 440, t, 0.12, 0.25),
    go: ({ tone }, t) => tone('square', 880, t, 0.35, 0.25),
    cp: ({ tone }, t) => [880, 880].forEach((f, n) => tone('triangle', f, t + n * 0.13, 0.12, 0.35)),
    'cp-up': ({ tone }, t) => [659, 880].forEach((f, n) => tone('triangle', f, t + n * 0.13, 0.12, 0.35)),
    finish: ({ tone }, t) => [523, 659, 784].forEach((f, n) => tone('triangle', f, t + n * 0.1, n === 2 ? 0.3 : 0.12, 0.35)),
    'finish-best': ({ tone }, t) => [523, 659, 784, 1047, 1319].forEach((f, n) => tone('square', f, t + n * 0.1, n === 4 ? 0.5 : 0.12, 0.18)),
    thud: ({ tone, hiss }, t, strength) => {
      tone('sine', 90, t, 0.18, 0.5 * strength, { slideTo: 45 });
      hiss('lowpass', 400, t, 0.14, 0.5 * strength);
    },
    rustle: ({ hiss }, t) => hiss('highpass', 2500, t, 0.2, 0.12, { attack: 0.02 }),
    whoosh: ({ hiss }, t) => {
      const filter = hiss('bandpass', 300, t, 0.45, 1.4, { attack: 0.15 });
      filter.frequency.setValueAtTime(300, t);
      filter.frequency.exponentialRampToValueAtTime(1500, t + 0.4);
    },
  };

  // ── Music ──

  function schedule({ tone, hiss }, bar, t, to) {
    const root = BASS[bar];
    for (const [beat, midi] of [[0, root], [1, root], [2, root + 7], [3, root]]) {
      tone('triangle', noteHz(midi), t + beat * BEAT, 0.9 * BEAT, 0.35, { attack: 0.01, to });
    }
    for (const [beat, midi, beats] of LEAD[bar]) {
      tone('sine', noteHz(midi), t + beat * BEAT, beats * BEAT, 0.16, { attack: 0.03, to });
    }
    for (let beat = 0; beat < 4; beat++) hiss('highpass', 6000, t + (beat + 0.5) * BEAT, 0.03, 0.05, { to });
  }

  const audio = createAudio({
    sfxGain: 0.7, musicGain: 0.32, build, sounds: SOUNDS,
    music: { barSeconds: 4 * BEAT, bars: 8, schedule },
  });

  // ── Engine ──

  // Called every frame with what the car is doing. slip is the sideways angle in radians.
  function engine({ kmh, gas, brake, slip, grass, running, countdown }) {
    const kit = audio.live();
    if (!kit) return;
    let g = 0;
    while (g < GEARS.length - 2 && kmh >= GEARS[g + 1]) g++;
    const frac = clamp01((kmh - GEARS[g]) / (GEARS[g + 1] - GEARS[g]));
    const f = countdown ? 52 : 60 + 95 * frac + 8 * g;
    const note = (f / 2) * voice.pitch;
    kit.glide(nodes.saw.frequency, note);
    kit.glide(nodes.square.frequency, note * voice.ratio);
    kit.glide(nodes.engineFilter.frequency, (600 + 6 * f) * voice.cutoff);
    kit.glide(nodes.engineGain.gain, !running ? 0 : (gas ? 0.11 : 0.055) * voice.level);

    const speed = kmh / 3.6;
    let squeal = 0;
    if (running && grass < 0.5) {
      if (speed > 5) squeal = clamp01((Math.abs(slip) - 0.105) / 0.15) * 0.75;
      if (brake && kmh > 40) squeal = Math.max(squeal, 0.45);
    }
    kit.glide(nodes.squealGain.gain, squeal);
    kit.glide(nodes.rumbleGain.gain, running && grass > 0.5 ? 0.8 * Math.min(1, speed / 20) : 0);
  }

  function engineOff() {
    if (nodes) audio.silence([nodes.engineGain, nodes.squealGain, nodes.rumbleGain]);
  }

  // Picks the engine voice of a car (by its id).
  function setCar(id) {
    voice = VOICES[id] || VOICES.hatch;
    if (!nodes) return;
    nodes.saw.type = voice.waves[0];
    nodes.square.type = voice.waves[1];
  }

  return { ...audio, setCar, engine, engineOff };
})();
