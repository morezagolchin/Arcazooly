// Snake sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting and
// pausing). Every effect is a recipe: design one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const snakeAudio = createAudio({
  sfxGain: 0.6,
  sounds: {
    eat: { layers: [{ kind: 'tone', wave: 'square', notes: [660, 880], step: 0.055, length: 0.09, peak: 0.2 }] },
    turn: { layers: [{ kind: 'noise', filter: 'bandpass', freq: 1800, length: 0.03, peak: 0.1, attack: 0.002, q: 3 }] },
    crash: { layers: [
      { kind: 'tone', wave: 'sawtooth', freq: 240, slideTo: 50, length: 0.32, peak: 0.3 },
      { kind: 'noise', filter: 'lowpass', freq: 900, length: 0.25, peak: 0.35, attack: 0.002 },
    ] },
    win: { layers: [{ kind: 'tone', wave: 'triangle', notes: [523, 659, 784, 1047], step: 0.1, length: 0.2, peak: 0.3 }] },
  },
});
