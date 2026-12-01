// Controls and frame loop regression for every game: real key, pointer and window events, with
// requestAnimationFrame and the clock driven by hand.
//   .claude/scripts/shot.py <game>/index.html <out.png> --eval .claude/scripts/controls.js
// Exits 1 on a mismatch. In Backroad Space is the handbrake while driving, so it doesn't pause there. Change EXPECTED only when a change is meant to alter the controls.
(() => {
  const EXPECTED = {
    snake: 'load:r 6,14 Start | ctrl+P:r 6,14 Start | direction:r 6,11 - | released:r 6,9 - | space:pa 6,9 menu | held while paused:pa 6,9 menu | P:r 6,8 - | escape:pa 6,8 menu | enter:r 6,8 - | new game:r 6,14 Start | overlay button:r 7,14 - | pause button:pa 7,14 menu | resume button:r 7,14 - | blur:pa 7,14 menu | hidden:pa 7,14 menu | space on page:r 6,14 - | space on button:r 6,14 - | mousedown on button blocked true | pad:r 6,12 - | pad primary:pa 6,12 menu | pad primary by keyboard:r 6,12 - | swipe up:r 6,12 - | menu in ready ready Back | escape closes ready | back closes ready | steer under menu running | escape pauses paused Resume | escape resumes running | menu resume running | long run:o 19,14 Play again | too soon:r 6,14 - | again:r 6,14 -',
    glider: 'load:r 0.00/0 Start | ctrl+P:r 0.00/0 Start | direction:r -6.71/9 - | released:r -7.60/13 - | space:pa -7.60/13 menu | held while paused:pa -7.60/13 menu | P:r -7.60/15 - | escape:pa -7.60/15 menu | enter:r -7.60/17 - | new game:r 0.00/0 Start | overlay button:r 0.00/3 - | pause button:pa 0.00/3 menu | resume button:r 0.00/4 - | blur:pa 0.00/4 menu | hidden:pa 0.00/4 menu | space on page:r 0.00/0 - | space on button:r 0.00/0 - | mousedown on button blocked true | pad held:r -7.60/13 - | pad released:r -7.60/19 - | pad primary:pa -7.60/19 menu | pad primary by keyboard:r -7.60/20 - | view left:r -2.44/4 - | view right:r 2.83/14 - | menu in ready ready Back | escape closes ready | back closes ready | steer under menu running | escape pauses paused Resume | escape resumes running | menu resume running | long run:o 0.00/142 Play again | too soon:r 0.00/0 - | again:r 0.00/1 -',
    backroad: 'load:r -3/0 Start | ctrl+P:r -3/0 Start | direction:r -3/0 - | released:r -3/0 - | space:r -3/0 - | held while paused:r -3/0 - | P:pa -3/0 menu | escape:r -3/0 - | enter:r -3/0 - | new game:r -3/0 Start | overlay button:r -3/0 - | pause button:pa -3/0 menu | resume button:r -3/0 - | blur:pa -3/0 menu | hidden:pa -3/0 menu | space on page:r -3/0 - | space on button:r -3/0 - | mousedown on button blocked true | pad held:r 7/36 - | pad released:r 11/36 - | pad primary:pa 11/36 menu | pad primary by keyboard:r 12/36 - | T kestrel-pass | C sport | M Unmute | driving:r 11/52 - | reset:r 11/7 - | menu in ready ready Back | escape closes ready | back closes ready | steer under menu running | escape pauses paused Resume | escape resumes running | menu resume running',
  };
  let now = 1000;
  let queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => queue.push({ fn });
  window.cancelAnimationFrame = (id) => { if (queue[id - 1]) queue[id - 1].fn = null; };
  Element.prototype.setPointerCapture = () => {};
  let seed = 12345;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  localStorage.clear();

  let ran = 0;
  const frames = (n, ms = 20) => {
    for (let i = 0; i < n; i++) {
      now += ms;
      const due = ran;
      ran = queue.length;
      for (let k = due; k < ran; k++) if (queue[k].fn) queue[k].fn(now);
    }
  };
  const key = (code, extra = {}, type = 'keydown', target = document.body) =>
    target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...extra }));
  const tap = (code, extra) => { const free = key(code, extra); key(code, extra, 'keyup'); return free; };
  const $ = (q) => document.querySelector(q);
  const pointer = (el, type, id = 7, x = 0, y = 0) =>
    el.dispatchEvent(new PointerEvent(type, { pointerId: id, button: 0, bubbles: true, cancelable: true, clientX: x, clientY: y }));
  const press = (el) => { pointer(el, 'pointerdown'); pointer(el, 'pointerup'); };

  const game = GAME;
  const view = game === 'backroad' ? () => `${Math.round(window.__backroad.read().s)}/${Math.round(window.__backroad.read().kmh)}`
    : game === 'glider' ? () => `${window.__glider.read().x.toFixed(2)}/${Math.round(window.__glider.read().distance)}`
      : () => `${snake[0].x},${snake[0].y}`;
  const trace = [];
  const note = (label) => trace.push(`${label}:${state[0]}${state === 'paused' ? 'a' : ''} ${view()} ${!$('#menu').hidden ? 'menu' : $('#overlay').hidden ? '-' : $('#overlay-button').textContent}`);
  const gas = game === 'snake' ? 'ArrowUp' : game === 'glider' ? 'ArrowLeft' : 'ArrowUp';
  const fresh = () => { $('#new-game').click(); };

  // A fresh game, so nothing made before the seeding is left.
  if (game === 'glider') window.__glider.reset();
  else document.getElementById('new-game').click();
  note('load');
  tap('KeyP', { ctrlKey: true }); note('ctrl+P');
  key(gas); frames(30); note('direction');
  key(gas, {}, 'keyup'); frames(10); note('released');
  tap('Space'); note('space'); frames(10); note('held while paused');
  tap('KeyP'); frames(10); note('P');
  tap('Escape'); note('escape');
  tap('Enter'); frames(5); note('enter');
  fresh(); note('new game');
  $('#overlay-button').click(); frames(10); note('overlay button');
  $('#pause').click(); note('pause button'); $('#pause').click(); frames(5); note('resume button');
  dispatchEvent(new Event('blur')); note('blur');
  tap('Space'); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange')); note('hidden');
  delete document.hidden;
  fresh();
  const onButton = tap('Space', {}); note('space on page');
  const down = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
  $('#new-game').dispatchEvent(down); note('space on button');
  trace.push(`mousedown on button blocked ${!$('#new-game').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))}`);

  fresh();
  const pad = game === 'backroad' ? $('[data-hold="gas"]') : $('[data-dir="left"]');
  if (game === 'snake') { press($('[data-dir="up"]')); frames(20); note('pad'); }
  else { pointer(pad, 'pointerdown'); frames(game === 'backroad' ? 250 : 40); note('pad held'); pointer(pad, 'pointerup'); frames(20); note('pad released'); }
  press($('[data-action="primary"]')); note('pad primary');
  $('[data-action="primary"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); frames(3); note('pad primary by keyboard');

  if (game === 'glider') {
    fresh();
    const box = $('#view').getBoundingClientRect();
    pointer($('#view'), 'pointerdown', 3, box.left + 5, box.top + 5); frames(15); note('view left');
    pointer($('#view'), 'pointermove', 3, box.right - 5, box.top + 5); frames(30); note('view right');
    pointer($('#view'), 'pointerup', 3);
  }
  if (game === 'snake') {
    fresh();
    pointer($('#board'), 'pointerdown', 3, 100, 100); pointer($('#board'), 'pointermove', 3, 100, 60); frames(20); note('swipe up');
    pointer($('#board'), 'pointerup', 3);
  }
  if (game === 'backroad') {
    fresh();
    tap('KeyT'); trace.push(`T ${window.__backroad.read().trackId}`);
    tap('KeyC'); trace.push(`C ${window.__backroad.read().carId}`);
    tap('KeyM'); trace.push(`M ${$('#sound-toggle').getAttribute('aria-label')}`);
    key('ArrowUp'); frames(250); note('driving');
    tap('KeyR'); frames(40); note('reset');
    key('ArrowUp', {}, 'keyup');
  }
  // The pause menu: it opens before a run too, Escape and its button close it, and steering
  // from under it starts the game and closes it.
  const menuIs = (label) => trace.push(`${label} ${state}${$('#menu').hidden ? '' : ` ${$('#menu-resume').textContent}`}`);
  fresh();
  $('#pause').click(); menuIs('menu in ready');
  tap('Escape'); menuIs('escape closes');
  $('#pause').click(); $('#menu-resume').click(); menuIs('back closes');
  $('#pause').click(); key(gas); menuIs('steer under menu'); key(gas, {}, 'keyup');
  tap('Escape'); menuIs('escape pauses');
  tap('Escape'); menuIs('escape resumes');
  $('#pause').click(); $('#menu-resume').click(); menuIs('menu resume');

  // Run to the end (or a long way), then the finish screen's delay before playing again.
  if (game !== 'backroad') {
    fresh(); tap('Space'); frames(900); note('long run');
    tap('Space'); note('too soon');
    now += 500; tap('Enter'); frames(5); note('again');
  }

  const result = trace.join(' | ');
  const ok = result === EXPECTED[game];
  window.__report = `${ok ? 'PASS' : 'FAIL'} ${game}${ok ? '' : `: ${result}`}`;
  if (!ok) throw new Error(`controls: ${game} differs`);
})();
