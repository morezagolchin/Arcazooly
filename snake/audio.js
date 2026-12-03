// Snake sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting and
// pausing). Every effect is a recipe (up to 4 layers of waves, noise and percussion, with effects): design
// one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const snakeAudio = createAudio({
  sfxGain: 0.6,
  sounds: {
    eat: { layers: [
      { sound: 'square', notes: [660, 880], step: 0.055, length: 0.09, volume: 0.2 },
    ] },
    turn: { layers: [
      { sound: 'white', length: 0.03, volume: 0.1, attack: 0.002, lowpass: 2160, highpass: 1500 },
    ] },
    crash: { layers: [
      { sound: 'sawtooth', pitch: 240, slide: 50, length: 0.32, volume: 0.3 },
      { sound: 'white', length: 0.25, volume: 0.35, attack: 0.002, lowpass: 900 },
    ] },
    win: { layers: [
      { sound: 'triangle', notes: [523, 659, 784, 1047], step: 0.1, length: 0.2, volume: 0.3 },
    ] },
  },
});
