// Holdout sound: its effects, on the shared engine/core/sound.js (which handles unlocking, muting
// and pausing). Every effect is a recipe (up to 4 layers of waves, noise and percussion, with effects): design
// one in sound-lab/index.html and paste it here.
// It only listens to the game and never changes it.

const holdoutAudio = (() => {
  const SOUNDS = {
    // Guns: a crack of noise over a falling thump.
    pistol: { layers: [
      { sound: 'white', length: 0.16, volume: 0.56, attack: 0.002, lowpass: 3200 },
      { sound: 'triangle', pitch: 220, slide: 55, length: 0.128, volume: 0.48 },
    ] },
    rifle: { layers: [
      { sound: 'white', length: 0.1, volume: 0.42, attack: 0.002, lowpass: 2400 },
      { sound: 'triangle', pitch: 170, slide: 42.5, length: 0.08, volume: 0.36 },
    ] },
    shotgun: { layers: [
      { sound: 'white', length: 0.28, volume: 0.7, attack: 0.002, lowpass: 1800 },
      { sound: 'triangle', pitch: 110, slide: 27.5, length: 0.224, volume: 0.6 },
    ] },
    sniper: { layers: [
      { sound: 'white', length: 0.45, volume: 0.7, attack: 0.002, lowpass: 4500 },
      { sound: 'triangle', pitch: 130, slide: 32.5, length: 0.36, volume: 0.6 },
      { sound: 'white', at: 0.12, length: 0.5, volume: 0.2, attack: 0.05, lowpass: 1050, highpass: 466.7 },
    ] },
    empty: { layers: [
      { sound: 'white', length: 0.04, volume: 0.5, attack: 0.002, lowpass: 4200, highpass: 2917 },
    ] },
    reload: { layers: [
      { sound: 'white', length: 0.04, volume: 0.45, attack: 0.002, lowpass: 2160, highpass: 1500 },
      { sound: 'white', at: 0.18, length: 0.04, volume: 0.4, attack: 0.002, lowpass: 1440, highpass: 1000 },
    ] },
    reloaded: { layers: [
      { sound: 'white', length: 0.04, volume: 0.5, attack: 0.002, lowpass: 2640, highpass: 1833 },
      { sound: 'white', at: 0.08, length: 0.04, volume: 0.5, attack: 0.002, lowpass: 3600, highpass: 2500 },
    ] },
    switch: { layers: [
      { sound: 'white', length: 0.04, volume: 0.35, attack: 0.002, lowpass: 1800, highpass: 1250 },
    ] },
    buy: { layers: [
      { sound: 'square', notes: [988, 1319], step: 0.07, length: 0.12, volume: 0.14 },
    ] },
    deny: { layers: [
      { sound: 'square', pitch: 140, slide: 100, length: 0.14, volume: 0.18 },
    ] },
    upgrade: { layers: [
      { sound: 'triangle', notes: [523, 659, 784, 1047], step: 0.09, length: 0.2, volume: 0.3 },
    ] },
    throw: { layers: [
      { sound: 'white', length: 0.25, volume: 0.25, attack: 0.06, lowpass: 1350, highpass: 600 },
    ] },
    boom: { layers: [
      { sound: 'white', length: 0.7, volume: 0.9, lowpass: 900 },
      { sound: 'triangle', pitch: 90, slide: 28, length: 0.6, volume: 0.8 },
    ] },
    jump: { layers: [
      { sound: 'white', length: 0.12, volume: 0.12, attack: 0.03, lowpass: 750, highpass: 333.3 },
    ] },
    // The player's own footsteps: a soft thump and a scuff, a little different for each foot.
    footstepA: { layers: [
      { sound: 'sine', pitch: 120, slide: 60, length: 0.08, volume: 0.28, byStrength: true },
      { sound: 'white', length: 0.07, volume: 0.22, attack: 0.004, byStrength: true, lowpass: 800 },
    ] },
    footstepB: { layers: [
      { sound: 'sine', pitch: 105, slide: 55, length: 0.08, volume: 0.26, byStrength: true },
      { sound: 'white', length: 0.07, volume: 0.22, attack: 0.004, byStrength: true, lowpass: 650 },
    ] },
    land: { layers: [
      { sound: 'sine', pitch: 100, slide: 50, length: 0.1, volume: 0.3 },
    ] },
    knife: { layers: [
      { sound: 'white', length: 0.14, volume: 0.28, attack: 0.04, lowpass: 3600, highpass: 2500 },
    ] },
    stab: { layers: [
      { sound: 'square', pitch: 200, slide: 80, length: 0.08, volume: 0.25 },
      { sound: 'white', length: 0.08, volume: 0.3, lowpass: 1200 },
    ] },
    // Robots walking, quieter the further they are (byStrength): clanking steps, a runner's electric
    // motor (a buzzing hum, a thin whine and a little air, held so the repeats run together), a heavy's thud
    // and the big one's tread.
    step: { layers: [
      { sound: 'square', pitch: 150, slide: 75, length: 0.09, volume: 0.2, byStrength: true },
      { sound: 'white', length: 0.05, volume: 0.14, byStrength: true, lowpass: 2700, highpass: 1200 },
    ] },
    motor: { gain: 0.1, layers: [
      { sound: 'thin', pitch: 80, slide: 86, length: 0.7, volume: 0.35, attack: 0.1, sustain: true, byStrength: true },
      { sound: 'organ', pitch: 240, slide: 256, length: 0.7, volume: 0.22, attack: 0.1, sustain: true, byStrength: true },
      { sound: 'sine', pitch: 2400, slide: 2480, length: 0.7, volume: 0.04, attack: 0.1, sustain: true, byStrength: true },
      { sound: 'steam', length: 0.7, volume: 0.2, attack: 0.1, sustain: true, byStrength: true },
    ] },
    stomp: { layers: [
      { sound: 'triangle', pitch: 75, slide: 35, length: 0.28, volume: 0.6, byStrength: true },
      { sound: 'white', length: 0.16, volume: 0.4, byStrength: true, lowpass: 320 },
    ] },
    bossStep: { layers: [
      { sound: 'triangle', pitch: 52, slide: 24, length: 0.45, volume: 0.8, byStrength: true },
      { sound: 'white', length: 0.3, volume: 0.55, byStrength: true, lowpass: 220 },
    ] },
    hit: { layers: [
      { sound: 'square', pitch: 1200, at: 0.03, length: 0.05, volume: 0.12 },
    ] },
    kill: { layers: [
      { sound: 'sawtooth', pitch: 420, slide: 60, length: 0.25, volume: 0.2 },
      { sound: 'white', length: 0.2, volume: 0.3, lowpass: 2100, highpass: 933.3 },
    ] },
    hurt: { layers: [
      { sound: 'sine', pitch: 140, slide: 60, length: 0.2, volume: 0.7 },
      { sound: 'white', length: 0.12, volume: 0.4, lowpass: 600 },
    ] },
    wave: { layers: [
      { sound: 'square', notes: [392, 523], step: 0.16, length: 0.22, volume: 0.16 },
    ] },
    cleared: { layers: [
      { sound: 'triangle', notes: [523, 659, 784], step: 0.1, length: 0.18, volume: 0.3 },
    ] },
    boss: { layers: [
      { sound: 'sawtooth', pitch: 87, length: 0.42, volume: 0.32, attack: 0.04 },
      { sound: 'sawtooth', pitch: 92, length: 0.42, volume: 0.32, attack: 0.04 },
      { sound: 'sawtooth', pitch: 87, at: 0.5, length: 0.42, volume: 0.32, attack: 0.04 },
      { sound: 'sawtooth', pitch: 92, at: 0.5, length: 0.42, volume: 0.32, attack: 0.04 },
    ] },
    bossDown: { layers: [
      { sound: 'sawtooth', pitch: 200, slide: 35, length: 0.9, volume: 0.35 },
      { sound: 'white', length: 0.7, volume: 0.5, lowpass: 900 },
      { sound: 'triangle', notes: [523, 659, 784, 1047], step: 0.11, at: 0.5, length: 0.25, volume: 0.3 },
    ] },
    over: { layers: [
      { sound: 'triangle', notes: [392, 311, 233], step: 0.22, length: 0.35, volume: 0.35 },
    ] },
  };

  return createAudio({ sfxGain: 0.6, sounds: SOUNDS });
})();
