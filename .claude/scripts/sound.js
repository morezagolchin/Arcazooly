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

  // ── Recipes on a recording context ──
  // A fake context that notes every node made and every oscillator started.
  const param = () => ({ setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, value: 0 });
  const fakeContext = () => {
    const made = {};
    const starts = [];
    const count = (kind) => { made[kind] = (made[kind] || 0) + 1; };
    const node = (kind, extra = {}) => {
      count(kind);
      return { connect() {}, disconnect() {}, start(t) { if (kind === 'osc') starts.push(+(+t).toFixed(4)); }, stop() {}, frequency: param(), gain: param(), Q: param(), delayTime: param(), setPeriodicWave() {}, ...extra };
    };
    const ctx = {
      sampleRate: 1000, currentTime: 0, made, starts,
      createOscillator: () => node('osc'), createBufferSource: () => node('src'), createBiquadFilter: () => node('filter'),
      createGain: () => node('gain'), createDelay: () => node('delay'), createConvolver: () => node('convolver'),
      createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createPeriodicWave: () => ({}),
    };
    return ctx;
  };
  const kitOn = (ctx) => makeKit(ctx, ctx.createGain(), ctx.createBuffer(1, 100, 1000));

  expect(SOUND_LIST.length === 24 && SOUND_WAVES.length === 8, `${SOUND_LIST.length} sounds, ${SOUND_WAVES.length} waves`);
  expect(SOUND_LIST.filter((x) => x.group === 'Noise').length + SOUND_LIST.filter((x) => x.group === 'Percussion').length === 16, 'there are 16 noises and percussion sounds');
  // Every sound plays, with every effect on, without throwing, and makes nodes.
  for (const { id } of SOUND_LIST) {
    const ctx = fakeContext();
    try {
      playRecipe(kitOn(ctx), { layers: [{ sound: id, lowpass: 3000, highpass: 200, reverb: 0.4, delay: 0.3 }] }, 1, 1);
      expect((ctx.made.osc || 0) + (ctx.made.src || 0) > 0, `${id} made no source`);
      expect(ctx.made.convolver === 1 && ctx.made.delay === 1 && ctx.made.filter >= 2, `${id}: effects were not built (${JSON.stringify(ctx.made)})`);
    } catch (e) {
      problems.push(`${id} threw ${e}`);
    }
  }
  // The four extra waves use a drawn wave, the first four the native ones.
  const waveCtx = fakeContext();
  playRecipe(kitOn(waveCtx), { layers: SOUND_WAVES.map((w) => ({ sound: w })).slice(0, 4) }, 0);
  expect(waveCtx.made.osc === 4, 'four layers of waves make four oscillators');

  const notesCtx = fakeContext();
  playRecipe(kitOn(notesCtx), { layers: [{ sound: 'triangle', notes: [523, 659, 784], step: 0.1, at: 0.5, length: 0.12 }] }, 1);
  expect(JSON.stringify(notesCtx.starts) === '[1.5,1.6,1.7]', `notes start at ${JSON.stringify(notesCtx.starts)}`);

  const silent = fakeContext();
  playRecipe(kitOn(silent), { gain: 0, layers: [{ sound: 'kick' }] }, 0);
  expect(!silent.made.osc, 'gain 0 makes no sound');
  const far = fakeContext();
  playRecipe(kitOn(far), { layers: [{ sound: 'kick', byStrength: true }] }, 0, 0);
  expect(!far.made.osc, 'strength 0 silences a byStrength layer');

  const clean = cleanRecipe({ layers: [{ sound: 'nope', pitch: -5, length: 99, volume: 'loud', notes: [1, 1e9], reverb: 9, lowpass: 1 }, null, { sound: 'kick', tune: 99 }, {}, { sound: 'hat' }] });
  expect(clean.length === 4, `cleanRecipe keeps at most 4 layers (${clean.length})`);
  expect(clean[0].sound === 'sine' && clean[0].pitch === 20 && clean[0].length === 4 && clean[0].volume === 0.3, 'a wave layer is clamped or defaulted');
  expect(clean[0].notes[0] === 20 && clean[0].notes[1] === 18000 && clean[0].reverb === 1 && clean[0].lowpass === 40, 'notes and effects are clamped');
  expect(clean[2].tune === 24 && clean[2].pitch === undefined, 'a percussion layer has a tune, not a pitch');
  expect(cleanRecipe(null).length === 0 && cleanRecipe({ layers: 'x' }).length === 0, 'junk is an empty recipe');
  expect(recipeSeconds({ layers: [{ sound: 'kick', length: 0.2 }] }) < 0.4 && recipeSeconds({ layers: [{ sound: 'kick', length: 0.2, reverb: 0.5 }] }) > 1.5, 'reverb lengthens the recipe');

  // Recipes of the earlier kind still play: tone → wave, a low-pass noise → white noise with a low-pass.
  const old = cleanRecipe({ layers: [{ kind: 'tone', wave: 'square', freq: 440, slideTo: 220, peak: 0.2, length: 0.1 }, { kind: 'noise', filter: 'lowpass', freq: 900, peak: 0.5, length: 0.3 }] });
  expect(old[0].sound === 'square' && old[0].pitch === 440 && old[0].slide === 220 && old[0].volume === 0.2, `old tone layer became ${JSON.stringify(old[0])}`);
  expect(old[1].sound === 'white' && old[1].lowpass === 900 && old[1].volume === 0.5, `old noise layer became ${JSON.stringify(old[1])}`);

  // ── Tunes ──
  const tuneCtx = fakeContext();
  const kit = kitOn(tuneCtx);
  const noteCalls = [];
  kit.tone = (wave, hz, t, length, peak, o) => noteCalls.push(`${wave}:${+hz.toFixed(1)}@${t}:${length}:${peak}:${o.to}`);
  const tune = { bpm: 120, bars: 2, tracks: [
    { wave: 'organ', peak: 0.2, attack: 0.01, notes: [[0, 69, 2], [17, 60, 1]] },
    { recipe: { layers: [{ sound: 'tom', length: 0.1, volume: 0.5 }] }, hits: [4, 20] },
  ] };
  const music = tuneMusic(tune);
  expect(music.barSeconds === 2 && music.bars === 2, `tuneMusic gave ${music.barSeconds} s × ${music.bars}`);
  music.schedule(kit, 0, 10, 'lane');
  music.schedule(kit, 1, 12, 'lane');
  expect(noteCalls.join(' ') === 'organ:440@10:0.25:0.2:lane organ:261.6@12.125:0.125:0.2:lane', `tune notes ${noteCalls.join(' ')}`);
  expect(JSON.stringify(tuneCtx.starts) === '[10.5,12.5]', `drum hits start at ${JSON.stringify(tuneCtx.starts)}`);
  const dirty = cleanTune({ bpm: 1e9, bars: 99, steps: 7, tracks: [{ notes: [[99999, 1, 0], 'x'] }, null, { hits: [-5, 1e9] }] });
  expect(dirty.bpm === 240 && dirty.bars === 8 && dirty.steps === 16 && dirty.total === 128, 'tune numbers are clamped');
  expect(dirty.tracks[0].notes[0][0] === 127 && dirty.tracks[0].notes[0][1] === 24 && dirty.tracks[0].notes[0][2] === 0.25, 'note numbers are clamped');
  expect(dirty.tracks[2].hits[0] === 0 && dirty.tracks[2].hits[1] === 127, 'hits are clamped');
  expect(cleanTune(null).tracks.length === 0 && cleanTune({ tracks: 'x' }).tracks.length === 0, 'junk is an empty tune');
  expect(cleanTune({ tracks: new Array(20).fill({}) }).tracks.length === 8, 'tracks are capped at 8');

  // ── The module and Math.random ──
  const realRandom = Math.random;
  let used = 0;
  Math.random = () => { used++; return realRandom(); };
  try {
    makeNoise({ sampleRate: 100, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) });
    const f = { sfx: {}, noise: {}, ctx: { createBufferSource: () => ({ connect() {}, start() {}, stop() {} }), createGain: () => ({ gain: param(), connect() {} }), createBiquadFilter: () => ({ frequency: param(), Q: {}, connect() {} }) } };
    makeKit(f.ctx, f.sfx, f.noise).hiss('lowpass', 500, 0, 0.1, 0.2);
    playRecipe(kitOn(fakeContext()), { layers: SOUND_LIST.slice(8, 12).map((x) => ({ sound: x.id, reverb: 0.5 })) }, 0);
    playRecipe(kitOn(fakeContext()), { layers: SOUND_LIST.slice(12, 16).map((x) => ({ sound: x.id, reverb: 0.5 })) }, 0);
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
