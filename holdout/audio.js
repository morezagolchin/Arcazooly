// Holdout sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting
// and pausing). Every effect is a recipe: design one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const holdoutAudio = (() => {
  const SOUNDS = {
    // Guns: a crack of noise over a falling thump.
    pistol: { layers: [
      { kind: 'noise', filter: 'lowpass', freq: 3200, length: 0.16, peak: 0.56, attack: 0.002 },
      { kind: 'tone', wave: 'triangle', freq: 220, slideTo: 55, length: 0.128, peak: 0.48 },
    ] },
    rifle: { layers: [
      { kind: 'noise', filter: 'lowpass', freq: 2400, length: 0.1, peak: 0.42, attack: 0.002 },
      { kind: 'tone', wave: 'triangle', freq: 170, slideTo: 42.5, length: 0.08, peak: 0.36 },
    ] },
    shotgun: { layers: [
      { kind: 'noise', filter: 'lowpass', freq: 1800, length: 0.28, peak: 0.7, attack: 0.002 },
      { kind: 'tone', wave: 'triangle', freq: 110, slideTo: 27.5, length: 0.224, peak: 0.6 },
    ] },
    sniper: { layers: [
      { kind: 'noise', filter: 'lowpass', freq: 4500, length: 0.45, peak: 0.7, attack: 0.002 },
      { kind: 'tone', wave: 'triangle', freq: 130, slideTo: 32.5, length: 0.36, peak: 0.6 },
      { kind: 'noise', filter: 'bandpass', freq: 700, at: 0.12, length: 0.5, peak: 0.2, attack: 0.05 }, // Its echo.
    ] },
    empty: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 3500, length: 0.04, peak: 0.5, attack: 0.002, q: 3 }] },
    reload: { layers: [
      { kind: 'noise', filter: 'bandpass', freq: 1800, length: 0.04, peak: 0.45, attack: 0.002, q: 3 },
      { kind: 'noise', filter: 'bandpass', freq: 1200, at: 0.18, length: 0.04, peak: 0.4, attack: 0.002, q: 3 },
    ] },
    reloaded: { layers: [
      { kind: 'noise', filter: 'bandpass', freq: 2200, length: 0.04, peak: 0.5, attack: 0.002, q: 3 },
      { kind: 'noise', filter: 'bandpass', freq: 3000, at: 0.08, length: 0.04, peak: 0.5, attack: 0.002, q: 3 },
    ] },
    switch: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 1500, length: 0.04, peak: 0.35, attack: 0.002, q: 3 }] },
    buy: { layers: [{ kind: 'tone', wave: 'square', notes: [988, 1319], step: 0.07, length: 0.12, peak: 0.14 }] },
    deny: { layers: [{ kind: 'tone', wave: 'square', freq: 140, slideTo: 100, length: 0.14, peak: 0.18 }] },
    upgrade: { layers: [{ kind: 'tone', wave: 'triangle', notes: [523, 659, 784, 1047], step: 0.09, length: 0.2, peak: 0.3 }] },
    throw: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 900, length: 0.25, peak: 0.25, attack: 0.06 }] },
    boom: { layers: [
      { kind: 'noise', filter: 'lowpass', freq: 900, length: 0.7, peak: 0.9, attack: 0.005 },
      { kind: 'tone', wave: 'triangle', freq: 90, slideTo: 28, length: 0.6, peak: 0.8 },
    ] },
    jump: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 500, length: 0.12, peak: 0.12, attack: 0.03 }] },
    land: { layers: [{ kind: 'tone', wave: 'sine', freq: 100, slideTo: 50, length: 0.1, peak: 0.3 }] },
    knife: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 3000, length: 0.14, peak: 0.28, attack: 0.04, q: 2 }] },
    stab: { layers: [
      { kind: 'tone', wave: 'square', freq: 200, slideTo: 80, length: 0.08, peak: 0.25 },
      { kind: 'noise', filter: 'lowpass', freq: 1200, length: 0.08, peak: 0.3 },
    ] },

    // Robots walking, quieter the further they are (byStrength): clanking steps, a runner's electric
    // motor, a heavy's thud and the big one's tread.
    step: { layers: [
      { kind: 'tone', wave: 'square', freq: 150, slideTo: 75, length: 0.09, peak: 0.2, byStrength: true },
      { kind: 'noise', filter: 'bandpass', freq: 1800, length: 0.05, peak: 0.14, byStrength: true },
    ] },
    // A steady whirr, not a sweep: a hum chopped fast, a thin high whine and a little air. It lasts
    // longer than the gap between repeats, so they run together.
    motor: { gain: 0.1, layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 120, slideTo: 128, length: 0.7, peak: 0.375, attack: 0.1, shape: 'hold', release: 0.15, tremolo: { rate: 70, depth: 0.8 }, byStrength: true },
      { kind: 'tone', wave: 'triangle', freq: 240, slideTo: 256, length: 0.7, peak: 0.2625, attack: 0.1, shape: 'hold', release: 0.15, byStrength: true },
      { kind: 'tone', wave: 'sine', freq: 2400, slideTo: 2480, length: 0.7, peak: 0.0375, attack: 0.1, shape: 'hold', release: 0.15, byStrength: true },
      { kind: 'noise', filter: 'highpass', freq: 5000, length: 0.7, peak: 0.2, attack: 0.1, shape: 'hold', release: 0.15, byStrength: true },
    ] },
    stomp: { layers: [
      { kind: 'tone', wave: 'triangle', freq: 75, slideTo: 35, length: 0.28, peak: 0.6, byStrength: true },
      { kind: 'noise', filter: 'lowpass', freq: 320, length: 0.16, peak: 0.4, byStrength: true },
    ] },
    bossStep: { layers: [
      { kind: 'tone', wave: 'triangle', freq: 52, slideTo: 24, length: 0.45, peak: 0.8, byStrength: true },
      { kind: 'noise', filter: 'lowpass', freq: 220, length: 0.3, peak: 0.55, byStrength: true },
    ] },

    hit: { layers: [{ kind: 'tone', wave: 'square', freq: 1200, at: 0.03, length: 0.05, peak: 0.12 }] },
    kill: { layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 420, slideTo: 60, length: 0.25, peak: 0.2 },
      { kind: 'noise', filter: 'bandpass', freq: 1400, length: 0.2, peak: 0.3 },
    ] },
    hurt: { layers: [
      { kind: 'tone', wave: 'sine', freq: 140, slideTo: 60, length: 0.2, peak: 0.7 },
      { kind: 'noise', filter: 'lowpass', freq: 600, length: 0.12, peak: 0.4 },
    ] },
    wave: { layers: [{ kind: 'tone', wave: 'square', notes: [392, 523], step: 0.16, length: 0.22, peak: 0.16 }] },
    cleared: { layers: [{ kind: 'tone', wave: 'triangle', notes: [523, 659, 784], step: 0.1, length: 0.18, peak: 0.3 }] },
    boss: { layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 87, length: 0.42, peak: 0.32, attack: 0.04 },
      { kind: 'tone', wave: 'sawtooth', freq: 92, length: 0.42, peak: 0.32, attack: 0.04 },
      { kind: 'tone', wave: 'sawtooth', freq: 87, at: 0.5, length: 0.42, peak: 0.32, attack: 0.04 },
      { kind: 'tone', wave: 'sawtooth', freq: 92, at: 0.5, length: 0.42, peak: 0.32, attack: 0.04 },
    ] },
    bossDown: { layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 200, slideTo: 35, length: 0.9, peak: 0.35 },
      { kind: 'noise', filter: 'lowpass', freq: 900, length: 0.7, peak: 0.5 },
      { kind: 'tone', wave: 'triangle', notes: [523, 659, 784, 1047], at: 0.5, step: 0.11, length: 0.25, peak: 0.3 },
    ] },
    over: { layers: [{ kind: 'tone', wave: 'triangle', notes: [392, 311, 233], step: 0.22, length: 0.35, peak: 0.35 }] },
  };

  return createAudio({ sfxGain: 0.6, sounds: SOUNDS });
})();
