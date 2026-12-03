// Backroad sound regression: a fake Web Audio records every node, connection and parameter change
// while the sounds, engine voices, music and switches are exercised. The record must not change.
//   .claude/scripts/shot.py backroad/index.html <out.png> --eval .claude/scripts/audio.js
// Exits 1 on a mismatch. Change EXPECTED only when a change is meant to alter the sound.
// It checks what is asked of Web Audio, not how it sounds.
(() => {
  const EXPECTED = '2371 ops, hash 17fb5658';
  const ops = [];
  const num = (x) => (typeof x === 'number' ? +x.toFixed(5) : x);
  const op = (...parts) => ops.push(parts.map(num).join(' '));
  let seed = 12345;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let tick = null;
  window.setInterval = (fn) => { tick = fn; op('timer on'); return 1; };
  window.clearInterval = () => { tick = null; op('timer off'); };

  let ctx = null;
  let ids = 0;
  const param = (name, value = 0) => {
    const p = { value };
    for (const call of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
      p[call] = (...args) => op(name, call, ...args);
    }
    return p;
  };
  const node = (kind, params = []) => {
    const name = `${kind}${++ids}`;
    const n = { name, connect: (to) => op(name, '->', to.name), start: (...a) => op(name, 'start', ...a), stop: (...a) => op(name, 'stop', ...a) };
    for (const [key, value] of params) {
      const p = param(`${name}.${key}`, value);
      let v = value;
      Object.defineProperty(p, 'value', { get: () => v, set: (x) => { v = x; op(name, key, '=', x); } });
      n[key] = p;
    }
    for (const key of ['type', 'loop', 'buffer']) {
      let v;
      Object.defineProperty(n, key, { get: () => v, set: (x) => { v = x; op(name, key, '=', typeof x === 'object' ? 'buffer' : x); } });
    }
    return n;
  };
  window.AudioContext = function () {
    ctx = {
      state: 'running', currentTime: 0, sampleRate: 1000,
      destination: { name: 'out' },
      createGain: () => node('gain', [['gain', 1]]),
      createBiquadFilter: () => node('filter', [['frequency', 350], ['Q', 1]]),
      createOscillator: () => node('osc', [['frequency', 440]]),
      createBufferSource: () => node('source'),
      createBuffer: (channels, length, rate) => {
        const data = new Float32Array(length);
        op('buffer', channels, length, rate);
        return { getChannelData: () => data };
      },
      resume() { this.state = 'running'; op('resume'); return Promise.resolve(); },
      suspend() { this.state = 'suspended'; op('suspend'); return Promise.resolve(); },
    };
    return ctx;
  };
  localStorage.clear();

  const A = backroadAudio, B = window.__backroad;
  const step = (label) => op('--', label, JSON.stringify({ ...A.info(), log: A.info().log.length }));
  const drive = (extra) => A.engine({ kmh: 0, gas: false, brake: false, slip: 0, grass: 0, running: true, countdown: false, ...extra });
  const advance = (seconds) => { for (let t = 0; t < seconds; t += 0.25) { ctx.currentTime += 0.25; if (tick) tick(); } };

  step('locked');
  A.play('beep');
  A.setCar('sport'); // Chosen before the first gesture.
  A.unlock(); step('unlocked');
  A.setGameState('running');
  A.startMusic(); A.startMusic(); advance(21); step('music');
  for (const name of ['beep', 'go', 'cp', 'cp-up', 'finish', 'finish-best', 'thud', 'rustle', 'whoosh']) A.play(name, 0.6);
  A.play('thud', 7); step('effects');
  for (const car of ['hatch', 'sport', 'jeep']) {
    A.setCar(car);
    drive({ countdown: true });
    for (const kmh of [0, 20, 54, 90, 130, 200]) drive({ kmh, gas: true });
    drive({ kmh: 80, brake: true, slip: 0.2 });
    drive({ kmh: 40, grass: 1 });
    drive({ running: false });
  }
  A.engineOff(); step('engine');
  A.setPrefs({ music: false, sounds: true }); advance(1); A.play('beep');
  A.setPrefs({ music: false, sounds: false }); A.play('beep'); drive({ kmh: 50 });
  A.setPrefs({ music: true, sounds: true }); advance(3); step('switches');
  A.setGameState('paused'); drive({ kmh: 50 }); A.engineOff(); A.play('beep'); step('paused');
  A.setGameState('running'); A.setAway(true); A.engineOff(); step('away');
  A.setAway(false); advance(3); step('back');
  A.clearLog(); step('cleared');

  // Through the game: its switches, the saved setting and a start.
  const $ = (id) => document.getElementById(id);
  for (const id of ['music-toggle', 'sfx-toggle', 'sound-toggle', 'sound-toggle']) {
    $(id).click();
    op(id, localStorage.getItem('arcazooly:backroad:audio'), $('sound-toggle').getAttribute('aria-label'), $('music-toggle').getAttribute('aria-pressed'), $('sfx-toggle').getAttribute('aria-pressed'));
  }
  B.selectCar(2); B.start(); B.autopilot(true); for (let i = 0; i < 20; i++) { B.step(0.5); advance(0.5); }
  B.pause(); step('game');
  op(JSON.stringify(B.sounds()));

  let h = 2166136261;
  const text = ops.join('\n');
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const result = `${ops.length} ops, hash ${(h >>> 0).toString(16)}`;
  const ok = result === EXPECTED;
  window.__report = `${ok ? 'PASS' : 'FAIL'} audio: ${result}`;
  if (!ok) throw new Error('audio: the sound requests differ');
})();
