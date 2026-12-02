// Holdout sound: its effects, on the shared engine/audio (which handles unlocking, muting and
// pausing). It only listens to the game and never changes it.

const holdoutAudio = (() => {
  // A run of notes, `step` seconds apart.
  const notes = ({ tone }, t, type, freqs, step, length, peak) => freqs.forEach((f, n) => tone(type, f, t + n * step, length, peak));
  const click = ({ hiss }, t, freq, peak) => hiss('bandpass', freq, t, 0.04, peak, { attack: 0.002, q: 3 });

  // A shot: a crack of noise over a falling thump.
  const bang = ({ tone, hiss }, t, { crack, length, thump, level }) => {
    hiss('lowpass', crack, t, length, 0.7 * level, { attack: 0.002 });
    tone('triangle', thump, t, length * 0.8, 0.6 * level, { slideTo: thump / 4 });
  };

  const SOUNDS = {
    pistol: (kit, t) => bang(kit, t, { crack: 3200, length: 0.16, thump: 220, level: 0.8 }),
    rifle: (kit, t) => bang(kit, t, { crack: 2400, length: 0.1, thump: 170, level: 0.6 }),
    shotgun: (kit, t) => bang(kit, t, { crack: 1800, length: 0.28, thump: 110, level: 1 }),
    sniper: (kit, t) => {
      bang(kit, t, { crack: 4500, length: 0.45, thump: 130, level: 1 });
      kit.hiss('bandpass', 700, t + 0.12, 0.5, 0.2, { attack: 0.05 }); // Its echo.
    },
    empty: (kit, t) => click(kit, t, 3500, 0.5),
    reload: (kit, t) => {
      click(kit, t, 1800, 0.45);
      click(kit, t + 0.18, 1200, 0.4);
    },
    reloaded: (kit, t) => {
      click(kit, t, 2200, 0.5);
      click(kit, t + 0.08, 3000, 0.5);
    },
    switch: (kit, t) => click(kit, t, 1500, 0.35),
    buy: (kit, t) => notes(kit, t, 'square', [988, 1319], 0.07, 0.12, 0.14),
    deny: ({ tone }, t) => tone('square', 140, t, 0.14, 0.18, { slideTo: 100 }),
    upgrade: (kit, t) => notes(kit, t, 'triangle', [523, 659, 784, 1047], 0.09, 0.2, 0.3),
    throw: ({ hiss }, t) => hiss('bandpass', 900, t, 0.25, 0.25, { attack: 0.06 }),
    boom: ({ tone, hiss }, t) => {
      hiss('lowpass', 900, t, 0.7, 0.9, { attack: 0.005 });
      tone('triangle', 90, t, 0.6, 0.8, { slideTo: 28 });
    },
    jump: ({ hiss }, t) => hiss('bandpass', 500, t, 0.12, 0.12, { attack: 0.03 }),
    land: ({ tone }, t) => tone('sine', 100, t, 0.1, 0.3, { slideTo: 50 }),
    knife: ({ hiss }, t) => hiss('bandpass', 3000, t, 0.14, 0.28, { attack: 0.04, q: 2 }),
    stab: ({ tone, hiss }, t) => {
      tone('square', 200, t, 0.08, 0.25, { slideTo: 80 });
      hiss('lowpass', 1200, t, 0.08, 0.3);
    },
    // Robots walking, quieter the further they are (strength): clanking steps, a runner's electric
    // motor, a heavy's thud and the big one's tread.
    step: ({ tone, hiss }, t, s) => {
      tone('square', 150, t, 0.09, 0.2 * s, { slideTo: 75 });
      hiss('bandpass', 1800, t, 0.05, 0.14 * s);
    },
    motor: ({ tone }, t, s) => {
      tone('sawtooth', 330, t, 0.34, 0.09 * s, { attack: 0.12, slideTo: 480 });
      tone('square', 1350, t, 0.34, 0.025 * s, { attack: 0.12, slideTo: 1950 });
      tone('sine', 165, t, 0.34, 0.08 * s, { attack: 0.12, slideTo: 240 });
    },
    stomp: ({ tone, hiss }, t, s) => {
      tone('triangle', 75, t, 0.28, 0.6 * s, { slideTo: 35 });
      hiss('lowpass', 320, t, 0.16, 0.4 * s);
    },
    bossStep: ({ tone, hiss }, t, s) => {
      tone('triangle', 52, t, 0.45, 0.8 * s, { slideTo: 24 });
      hiss('lowpass', 220, t, 0.3, 0.55 * s);
    },
    hit: ({ tone }, t) => tone('square', 1200, t + 0.03, 0.05, 0.12),
    kill: ({ tone, hiss }, t) => {
      tone('sawtooth', 420, t, 0.25, 0.2, { slideTo: 60 });
      hiss('bandpass', 1400, t, 0.2, 0.3);
    },
    hurt: ({ tone, hiss }, t) => {
      tone('sine', 140, t, 0.2, 0.7, { slideTo: 60 });
      hiss('lowpass', 600, t, 0.12, 0.4);
    },
    wave: (kit, t) => notes(kit, t, 'square', [392, 523], 0.16, 0.22, 0.16),
    cleared: (kit, t) => notes(kit, t, 'triangle', [523, 659, 784], 0.1, 0.18, 0.3),
    boss: ({ tone }, t) => [0, 0.5].forEach((at) => {
      tone('sawtooth', 87, t + at, 0.42, 0.32, { attack: 0.04 });
      tone('sawtooth', 92, t + at, 0.42, 0.32, { attack: 0.04 });
    }),
    bossDown: (kit, t) => {
      kit.tone('sawtooth', 200, t, 0.9, 0.35, { slideTo: 35 });
      kit.hiss('lowpass', 900, t, 0.7, 0.5);
      notes(kit, t + 0.5, 'triangle', [523, 659, 784, 1047], 0.11, 0.25, 0.3);
    },
    over: (kit, t) => notes(kit, t, 'triangle', [392, 311, 233], 0.22, 0.35, 0.35),
  };

  return createAudio({ sfxGain: 0.6, sounds: SOUNDS });
})();
