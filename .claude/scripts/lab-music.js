// Sound Lab Music view check: grid editing with the pointer, key/scale/bar changes, text round trips
// and the playback scheduler (on a fake clock and kit).
//   .claude/scripts/shot.py sound-lab/index.html /tmp/m.png --eval .claude/scripts/lab-music.js
(() => {
  const problems = [];
  const expect = (ok, what) => { if (!ok) problems.push(what); };
  Element.prototype.setPointerCapture = () => {};
  const M = window.__music;
  document.getElementById('tab-music').click();
  M.setTune('t', { bpm: 120, bars: 2, key: 'C', scale: 'Minor pentatonic', tracks: [{ name: 'Lead', wave: 'square', notes: [] }, { name: 'Kick', recipe: { layers: [{ sound: 'sine', pitch: 100, length: 0.1, volume: 0.5 }] }, hits: [] }] });

  const canvases = [...document.querySelectorAll('#tracks canvas')];
  const fire = (canvas, type, col, row, rowH) => {
    const box = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: box.left + 46 + col * 18 + 5, clientY: box.top + row * rowH + 3 }));
  };
  const notes = () => M.state.tracks[0].notes;
  fire(canvases[0], 'pointerdown', 2, 3, 14);
  expect(notes().length === 1 && notes()[0][0] === 2 && notes()[0][2] === 1, `tap adds a one-step note: ${JSON.stringify(notes())}`);
  fire(canvases[0], 'pointermove', 5, 3, 14);
  expect(notes()[0][2] === 4, `dragging lengthens it: ${JSON.stringify(notes())}`);
  fire(canvases[0], 'pointerup', 5, 3, 14);
  fire(canvases[0], 'pointermove', 9, 3, 14);
  expect(notes()[0][2] === 4, 'moving without a button changes nothing');
  fire(canvases[0], 'pointerdown', 3, 3, 14);
  expect(notes().length === 0, 'tapping a note removes it');
  fire(canvases[0], 'pointerdown', 40, 3, 14);
  expect(notes().length === 0, 'tapping past the loop adds nothing');
  fire(canvases[1], 'pointerdown', 4, 0, 28);
  fire(canvases[1], 'pointerup', 4, 0, 28);
  expect(M.state.tracks[1].hits.join() === '4', 'tap adds a drum hit');
  fire(canvases[1], 'pointerdown', 4, 0, 28);
  expect(M.state.tracks[1].hits.length === 0, 'tap removes a drum hit');

  // A finger: a tap adds a note of the chosen length when it lifts; a scroll (cancelled) adds nothing.
  const touch = (type, col, row, extra = {}) => { const box = canvases[0].getBoundingClientRect(); canvases[0].dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 2, pointerType: 'touch', clientX: box.left + 46 + col * 18 + 5 + (extra.dx || 0), clientY: box.top + row * 14 + 3 })); };
  const len = document.getElementById('m-notelen'); len.value = '4'; len.dispatchEvent(new Event('change'));
  touch('pointerdown', 6, 2); expect(notes().length === 0, 'a touch adds nothing until it lifts');
  touch('pointercancel', 6, 2); touch('pointerup', 6, 2);
  expect(notes().length === 0, 'a cancelled touch (a scroll) adds nothing');
  touch('pointerdown', 6, 2); touch('pointerup', 6, 2);
  expect(notes().length === 1 && notes()[0][2] === 4, `a tap adds a note of the chosen length: ${JSON.stringify(notes())}`);
  touch('pointerdown', 6, 2); touch('pointerup', 6, 2, { dx: 40 });
  expect(notes().length === 1, 'a touch that moved is a scroll, not a tap');
  touch('pointerdown', 7, 2); touch('pointerup', 7, 2);
  expect(notes().length === 0, 'a tap on a note removes it');
  len.value = '1'; len.dispatchEvent(new Event('change'));

  // Notes and the scale: a note on a scale row stays on one after a key or scale change.
  fire(canvases[0], 'pointerdown', 0, 5, 14);
  fire(canvases[0], 'pointerup', 0, 5, 14);
  const pitch0 = notes()[0][1];
  const keySelect = document.getElementById('m-key');
  keySelect.value = '2'; keySelect.dispatchEvent(new Event('change'));
  expect(notes()[0][1] === pitch0 + 2 && M.state.root === 2, `key change transposes: ${pitch0} → ${notes()[0][1]}`);
  const scaleSelect = document.getElementById('m-scale');
  scaleSelect.value = 'Major'; scaleSelect.dispatchEvent(new Event('change'));
  const major = [0, 2, 4, 5, 7, 9, 11];
  expect(major.includes((((notes()[0][1] - 2) % 12) + 12) % 12), `a note is on the new scale: ${notes()[0][1]}`);
  M.state.tracks[0].notes.push([30, 60, 5]);
  const bars = document.getElementById('m-bars');
  bars.value = '1'; bars.dispatchEvent(new Event('change'));
  expect(M.state.bars === 1 && notes().every((n) => n[0] < 16 && n[0] + n[2] <= 16), `fewer bars drop and trim notes: ${JSON.stringify(notes())}`);

  // Text round trip.
  const text = M.musicLine();
  const back = M.parseTune(text.replace(/^music:\s*/, '').replace(/,$/, ''));
  M.setTune('t2', back.tune);
  expect(M.musicLine() === text, 'text round trip');
  let threw = false;
  try { M.parseTune('{ layers: [] }'); } catch { threw = true; }
  expect(threw, 'a recipe is not a tune');

  // Playback on a fake clock: steps arrive in order, in a lane, and stop cuts the lane.
  M.setTune('p', { bpm: 120, bars: 1, key: 'C', scale: 'Minor', tracks: [{ name: 'Lead', wave: 'square', peak: 0.2, notes: [[0, 60, 1], [1, 62, 1], [2, 64, 1]] }] });
  const ctx = { currentTime: 100 };
  const log = [];
  const param = () => ({ cancelScheduledValues() { log.push('cancel'); }, setTargetAtTime() { log.push('fade'); }, setValueAtTime() {}, value: 0 });
  const lane = { gain: param(), context: ctx };
  const kit = { ctx, sfx: {}, gainNode: () => lane, tone: (wave, hz, t, len, peak, o) => log.push(`${Math.round(hz)}@${(t - 100).toFixed(3)}${o.to === lane ? '' : ' NOLANE'}`), hiss() {}, recipe() {} };
  labAudio.live = () => kit;
  labAudio.unlock = () => {};
  M.start();
  window.__wait = new Promise((resolve, reject) => {
    let n = 0;
    const id = setInterval(() => {
      ctx.currentTime += 0.1;
      if (++n === 8) {
        clearInterval(id);
        M.stop();
        const tones = log.filter((l) => /@/.test(l));
        expect(tones.length >= 3 && tones[0].startsWith('262@0.060'), `first notes ${tones.slice(0, 4)}`);
        expect(tones[1].startsWith('294@0.185') && tones[2].startsWith('330@0.310'), `step spacing is 0.125 s at 120 bpm: ${tones.slice(0, 3)}`);
        expect(!tones.some((l) => l.includes('NOLANE')), 'every note goes through the lane');
        expect(log.includes('fade'), 'stop fades the lane');
        const head = document.querySelector('.playhead');
        expect(head.style.display === 'none', 'the playhead hides when stopped');
        window.__report = problems.length ? `FAIL lab-music: ${problems.join(' | ')}` : 'PASS lab-music';
        problems.length ? reject(new Error(window.__report)) : resolve();
      }
    }, 40);
  });
  document.write('<script src="/__hold?ms=1500"><\/script>');
  window.__report = 'pending';
  window.__problems = problems;
})();
