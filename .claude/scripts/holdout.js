// Holdout: guns, magazines, reloading, shooting, robots and controls.
//   .claude/scripts/shot.py holdout/index.html <out.png> --eval .claude/scripts/holdout.js
// Exits 1 on a failure.
(() => {
  const G = window.__holdout;
  const failed = [];
  let count = 0;
  const check = (name, ok, got) => {
    count++;
    if (!ok) failed.push(`${name}${got === undefined ? '' : ` (${JSON.stringify(got)})`}`);
  };
  let now = 1000;
  performance.now = () => now;
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.requestPointerLock = () => {};
  let seed = 12345;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  localStorage.clear();

  const key = (code, type = 'keydown') => document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  const tap = (code) => { key(code); key(code, 'keyup'); };
  const fresh = () => { G.reset(); G.spawning(false); G.start(); G.step(0.5); };
  // Holds the trigger for `seconds`, and says how many rounds that used.
  const hold = (seconds) => {
    const gun = ['pistol', 'rifle', 'sniper'].indexOf(G.read().gun);
    const before = G.read().rounds[gun];
    G.trigger(true); G.step(seconds); G.trigger(false);
    return before - G.read().rounds[gun];
  };

  // Magazines, fire modes and reloading, for each gun.
  for (const [i, name, mag, reload] of [[0, 'pistol', 12, 1.1], [1, 'rifle', 30, 1.8], [2, 'sniper', 5, 2.4]]) {
    fresh();
    tap(`Digit${i + 1}`); G.step(0.5);
    check(`${name} selected`, G.read().gun === name, G.read().gun);
    check(`${name} full`, G.read().rounds[i] === mag, G.read().rounds);
    tap('KeyR');
    check(`${name} no reload when full`, G.read().reloading === 0);
    const used = hold(1);
    check(`${name} fire mode`, name === 'rifle' ? used >= 9 && used <= 11 : used === 1, used);
    for (let n = 0; n < 60; n++) { G.trigger(true); G.trigger(false); G.step(1.3); }
    check(`${name} empties`, G.read().rounds[i] === 0, G.read().rounds);
    check(`${name} says empty`, /Empty/.test(document.getElementById('gun-note').textContent));
    tap('KeyR');
    check(`${name} reloading`, G.read().reloading > 0);
    G.step(reload - 0.1);
    check(`${name} not early`, G.read().rounds[i] === 0, G.read().rounds);
    check(`${name} can't fire while reloading`, hold(0.01) === 0);
    G.step(0.2);
    check(`${name} reloaded`, G.read().rounds[i] === mag, G.read().rounds);
  }

  // Switching drops a reload, keeps each magazine and doesn't skip the sniper's wait.
  fresh();
  hold(0.1); G.reload(); G.step(0.3); G.select(1); G.step(3);
  check('switching cancels reload', G.read().rounds[0] === 11 && G.read().reloading === 0, G.read());
  G.select(2); G.step(0.5); hold(0.05); G.select(0); G.select(2); G.step(0.4);
  check('switching keeps the sniper wait', hold(0.05) === 0);

  // Aim, damage, headshots, score and walls.
  fresh();
  G.place(3, 14, 0); G.addBot(3, 8);
  G.step(0.001);
  const aimAt = (height) => {
    const bot = G.read().bots[0], me = G.read();
    G.place(me.x, me.z, Math.atan2(me.x - bot.x, me.z - bot.z), Math.atan2(height - 1.6, Math.hypot(bot.x - me.x, bot.z - me.z)));
  };
  G.select(2); G.step(0.5); G.press('scope');
  check('sniper scopes', G.read().scoped);
  aimAt(1.1); hold(0.02);
  check('sniper kills with one body shot', G.read().bots.length === 0 && G.read().score === 10, G.read());
  check('best saved', localStorage.getItem('arcazooly:holdout:best') === '10');
  fresh();
  G.place(3, 14, 0); G.addBot(3, 10); aimAt(1.66); hold(0.02);
  const head = G.read().bots[0];
  check('pistol headshot does double', head && head.health === 32, head);
  fresh();
  G.place(0, 2, 0); G.addBot(0, -9);
  aimAt(1.1); hold(0.02);
  check('blocks stop bullets', G.read().bots[0].health === 100, G.read().bots);
  G.select(0); G.press('scope');
  check('only the sniper scopes', !G.read().scoped);

  // Robots get round blocks from every entry, hurt, and end the run.
  const spots = [[0, 4], [0, -6], [-11, 4], [8, -10], [-2, 11], [15, 15]];
  const entries = [-12, 0, 12].flatMap((t) => [[t, -17], [t, 17], [-17, t], [17, t]]);
  const stuck = [];
  for (const [px, pz] of spots) {
    for (const [x, z] of entries) {
      G.reset(); G.spawning(false); G.place(px, pz); G.start(); G.addBot(x, z);
      let n = 0;
      while (n++ < 60 && G.read().health === 100) G.step(0.5);
      if (G.read().health === 100) stuck.push(`${x},${z}>${px},${pz}`);
    }
  }
  check('robots reach the player', !stuck.length, stuck);
  // Pressed against a block's corner, where the player is hardest to see.
  for (const [px, pz, x, z] of [[7.52, 4.48, -17, 0], [-1.28, -4.78, 0, 17], [5.42, 11.08, 17, 0]]) {
    G.reset(); G.spawning(false); G.place(px, pz); G.start(); G.addBot(x, z); G.step(40);
    check(`robot reaches a corner ${px},${pz}`, G.read().health < 100, G.read().bots);
  }
  fresh();
  G.place(0, 4); G.addBot(0, 6);
  G.step(60);
  check('the player can die', G.read().state === 'over' && G.read().health === 0, G.read().state);
  check('play again shown', document.getElementById('overlay-button').textContent === 'Play again');
  tap('Enter');
  check('no instant restart', G.read().state === 'over');
  now += 1000; tap('Enter');
  check('plays again', G.read().state === 'running' && G.read().health === 100, G.read().state);

  // Spawning on its own.
  G.reset(); G.spawning(true); G.start(); G.step(6);
  check('robots spawn', G.read().bots.length >= 2, G.read().bots.length);

  // Keys, mouse and pausing.
  fresh();
  G.place(0, 14, 0);
  key('KeyW'); G.step(0.5); key('KeyW', 'keyup');
  check('W walks forward', G.read().z < 12, G.read().z);
  key('KeyD'); G.step(0.4); key('KeyD', 'keyup');
  check('D steps right', G.read().x > 1.5, G.read().x);
  G.step(5);
  const view = document.getElementById('view');
  const mouse = (type, button, target = view) => target.dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true }));
  mouse('mousedown', 0); mouse('mouseup', 0);
  check('click shoots', G.read().rounds[0] === 11, G.read().rounds);
  G.select(2); G.step(0.5); mouse('mousedown', 2);
  check('right button scopes', G.read().scoped);
  mouse('mouseup', 2);
  check('releasing it unscopes', !G.read().scoped);
  const wheel = () => view.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true }));
  wheel();
  check('wheel switches', G.read().gun === 'pistol', G.read().gun);
  now += 50; wheel();
  check('a swipe switches once', G.read().gun === 'pistol', G.read().gun);
  mouse('mousedown', 0, document.querySelector('.pad'));
  check('gaps between buttons do not shoot', G.read().rounds[0] === 11, G.read().rounds);
  dispatchEvent(new Event('blur'));
  check('blur pauses', G.read().state === 'paused');
  mouse('mousedown', 0); tap('KeyR'); tap('Digit1');
  check('nothing fires while paused', G.read().rounds[0] === 11 && G.read().reloading === 0);
  tap('KeyP');
  check('P resumes', G.read().state === 'running');
  tap('Escape');
  check('Escape pauses', G.read().state === 'paused');

  // A browser that has captured the mouse once, then refuses to.
  fresh();
  let locked = view;
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => locked });
  document.dispatchEvent(new Event('pointerlockchange'));
  locked = null;
  mouse('mousedown', 0); mouse('mouseup', 0);
  check('the capturing click does not shoot', G.read().rounds[0] === 12, G.read().rounds);
  document.dispatchEvent(new Event('pointerlockerror'));
  check('a refused capture pauses', G.read().state === 'paused', G.read().state);
  delete document.pointerLockElement;

  // Touch: the stick moves, the other side looks, and the buttons work.
  fresh();
  G.place(0, 14, 0);
  const box = view.getBoundingClientRect();
  const finger = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  const left = box.left + box.width * 0.2, right = box.left + box.width * 0.7, mid = box.top + box.height / 2;
  finger(view, 'pointerdown', 1, left, mid); finger(view, 'pointermove', 1, left, mid - 80);
  finger(view, 'pointerdown', 2, right, mid); finger(view, 'pointermove', 2, right + 50, mid);
  check('right finger looks', G.read().yaw < -0.2, G.read().yaw);
  G.place(0, 14, 0);
  G.step(0.5);
  check('left thumb walks', G.read().z < 12, G.read().z);
  finger(view, 'pointerup', 1, left, mid); finger(view, 'pointerup', 2, right, mid);
  const fire = document.querySelector('[data-act="fire"]');
  finger(fire, 'pointerdown', 3, 0, 0); finger(fire, 'pointerup', 3, 0, 0);
  check('Fire button', G.read().rounds[0] === 11, G.read().rounds);
  finger(document.querySelector('[data-act="reload"]'), 'pointerdown', 4, 0, 0);
  check('Reload button', G.read().reloading > 0);
  finger(document.querySelectorAll('.slot')[1], 'pointerdown', 5, 0, 0);
  check('gun slot', G.read().gun === 'rifle', G.read().gun);

  window.__report = failed.length ? `FAIL ${failed.length}/${count}: ${failed.join('; ')}` : `PASS ${count} checks`;
  if (failed.length) throw new Error('holdout failed');
})();
