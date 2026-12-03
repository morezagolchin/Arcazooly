// Glider sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting and
// pausing). Every effect is a recipe (up to 4 layers of waves, noise and percussion, with effects): design
// one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const gliderAudio = createAudio({
  sfxGain: 0.6,
  sounds: {
    start: { layers: [{ sound: 'wind', length: 0.6, volume: 0.35, attack: 0.15 }] },
    gem: { layers: [
      { sound: 'triangle', notes: [988, 1319], step: 0.06, length: 0.16, volume: 0.28 },
    ] },
    crash: { layers: [
      { sound: 'sawtooth', pitch: 180, slide: 40, length: 0.45, volume: 0.3 },
      { sound: 'white', length: 0.4, volume: 0.55, attack: 0.002, lowpass: 1200 },
    ] },
  },
});
