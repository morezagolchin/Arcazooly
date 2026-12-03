// Sound module check, for every game page and the Sound Lab:
//   .claude/scripts/shot.py <game>/index.html /tmp/s.png --eval .claude/scripts/sound.js
// A game page: its <game>Audio exists, sounds play once unlocked and stay silent while away, and the
// sound button and the M key mute and unmute it (and remember the choice).
// Any page: recipes play through a recording kit exactly as written, bad numbers are kept in range,
// and sound.js never uses Math.random (a game's seeded random numbers stay its own).
// Sets window.__report to PASS or FAIL with the reasons.
(() => {
  const problems = [];
  const expect = (ok, what) => { if (!ok) problems.push(what); };

  // ── Recipes on a recording kit ──
  const calls = [];
  const rec = (name) => (...args) => { calls.push([name, ...args.map((a) => (typeof a === 'object' && a ? 'opts' : typeof a === 'number' ? +a.toFixed(4) : a))]); return { frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; };
  const kit = { sfx: 'sfx', tone: rec('tone'), hiss: rec('hiss') };
  playRecipe(kit, { layers: [{ kind: 'tone', wave: 'triangle', notes: [523, 659, 784], step: 0.1, length: 0.12, lastLength: 0.3, peak: 0.35 }] }, 1, 1);
  expect(JSON.stringify(calls) === JSON.stringify([
    ['tone', 'triangle', 523, 1, 0.12, 0.35, 'opts'],
    ['tone', 'triangle', 659, 1.1, 0.12, 0.35, 'opts'],
    ['tone', 'triangle', 784, 1.2, 0.3, 0.35, 'opts'],
  ]), `notes recipe made ${JSON.stringify(calls)}`);

  calls.length = 0;
  playRecipe(kit, { gain: 2, layers: [{ kind: 'noise', filter: 'lowpass', freq: 400, at: 0.5, length: 0.14, peak: 0.25, byStrength: true }] }, 0, 0.5);
  expect(JSON.stringify(calls) === JSON.stringify([['hiss', 'lowpass', 400, 0.5, 0.14, 0.25, 'opts']]), `noise recipe made ${JSON.stringify(calls)} (gain 2 × strength 0.5 × peak 0.25 is 0.25)`);

  const clean = cleanRecipe({ layers: [{ kind: 'tone', wave: 'nope', freq: -5, length: 99, peak: 'loud', notes: [1, 1e9] }, null, { kind: 'noise', filter: 'x', sweepTo: 1e9 }] });
  expect(clean.length === 3, 'cleanRecipe keeps one entry per layer');
  expect(clean[0].wave === 'sine' && clean[0].freq === 20 && clean[0].length === 4 && clean[0].peak === 0.3, 'tone fields are clamped or defaulted');
  expect(clean[0].notes[0] === 20 && clean[0].notes[1] === 18000, 'notes are clamped');
  expect(clean[2].filter === 'bandpass' && clean[2].sweepTo === 18000, 'noise fields are clamped or defaulted');
  expect(cleanRecipe(null).length === 0 && cleanRecipe({ layers: 'x' }).length === 0, 'junk is an empty recipe');

  // A held, fluttering layer: it must build its own nodes and end silent.
  const made = [];
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 });
  const node = (type) => { const n = { type, gain: param(), frequency: param(), connect() {}, start() {}, stop() {} }; made.push(type); return n; };
  const fake = {
    sfx: {}, noise: {},
    ctx: { createOscillator: () => node('osc'), createBufferSource: () => node('src') },
    gainNode: () => node('gain'), filterNode: () => node('filter'),
  };
  try {
    playRecipe(fake, { layers: [{ kind: 'tone', wave: 'sawtooth', freq: 120, length: 0.7, shape: 'hold', tremolo: { rate: 70, depth: 0.8 } }, { kind: 'noise', filter: 'highpass', freq: 5000, shape: 'hold' }] }, 0, 1);
    expect(made.filter((t) => t === 'osc').length === 2 && made.filter((t) => t === 'src').length === 1, `held layers built ${made.join(',')}`);
  } catch (e) {
    problems.push(`held layer threw ${e}`);
  }

  // ── The module and Math.random ──
  const realRandom = Math.random;
  let used = 0;
  Math.random = () => { used++; return realRandom(); };
  try {
    makeNoise({ sampleRate: 100, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) });
    const f = { sfx: {}, noise: {}, ctx: { createBufferSource: () => ({ connect() {}, start() {}, stop() {} }), createGain: () => ({ gain: param(), connect() {} }), createBiquadFilter: () => ({ frequency: param(), Q: {}, connect() {} }) } };
    makeKit(f.ctx, f.sfx, f.noise).hiss('lowpass', 500, 0, 0.1, 0.2);
  } catch (e) {
    problems.push(`noise threw ${e}`);
  }
  Math.random = realRandom;
  expect(used === 0, `sound.js called Math.random ${used} times`);

  // ── A game page ──
  const game = (location.pathname.match(/\/([^/]+)\/index\.html$/) || [])[1];
  // A top-level const is a global binding, not a window property: look it up by name.
  const audio = game && game !== 'sound-lab' && (0, eval)(`typeof ${game}Audio === 'undefined' ? null : ${game}Audio`);
  if (game && game !== 'sound-lab') {
    expect(!!audio && typeof audio.play === 'function', `${game}Audio is missing`);
    expect(!!document.getElementById('sound-toggle'), 'no #sound-toggle button');
    if (audio) {
      const button = document.getElementById('sound-toggle');
      const key = (code) => dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      const names = Object.keys(audio.info().log).length; // Starts empty.
      dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft', bubbles: true })); // A gesture: unlocks.
      audio.setGameState('running');
      const heard = (name) => { audio.clearLog(); audio.play(name); const e = audio.info().log; return e.length && e[e.length - 1].heard; };
      const first = { snake: 'eat', glider: 'gem', backroad: 'beep', holdout: 'pistol' }[game];
      expect(heard(first) === true || audio.info().ctxState === 'none', `${first} was not heard once unlocked (context ${audio.info().ctxState})`);
      audio.setAway(true);
      expect(!heard(first), 'a sound was heard while away');
      audio.setAway(false);
      const muted = () => button.hasAttribute('data-muted');
      const saved = () => { try { return JSON.parse(localStorage.getItem(`arcazooly:${game}:audio`)).sounds; } catch { return null; } };
      expect(!muted(), 'starts muted');
      key('KeyM');
      expect(muted() && saved() === false, `M did not mute (muted ${muted()}, saved ${saved()})`);
      expect(!heard(first), 'a sound was heard while muted');
      button.click();
      expect(!muted() && saved() === true, `the button did not unmute (muted ${muted()}, saved ${saved()})`);
      void names;
    }
  }

  window.__report = problems.length ? `FAIL ${game || 'page'}: ${problems.join(' | ')}` : `PASS sound ${game || 'page'}`;
  if (problems.length) throw new Error(window.__report);
})();
