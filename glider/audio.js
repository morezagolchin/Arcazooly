// Glider sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting and
// pausing). Every effect is a recipe: design one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const gliderAudio = createAudio({
  sfxGain: 0.6,
  sounds: {
    // Lifting off: air rushing past, rising.
    start: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 400, sweepTo: 1800, sweepTime: 0.5, length: 0.6, peak: 0.5, attack: 0.15 }] },
    gem: { layers: [{ kind: 'tone', wave: 'triangle', notes: [988, 1319], step: 0.06, length: 0.16, peak: 0.28 }] },
    crash: { layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 180, slideTo: 40, length: 0.45, peak: 0.3 },
      { kind: 'noise', filter: 'lowpass', freq: 1200, length: 0.4, peak: 0.55, attack: 0.002 },
    ] },
  },
});
