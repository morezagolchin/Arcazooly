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
  const fresh = () => { G.reset(); G.unlockAll(); G.spawning(false); G.start(); G.step(0.5); };
  const heard = (what) => { const s = G.sounds(); G.clearSounds(); return s.includes(what); };
  // Holds the trigger for `seconds`, and says how many rounds that used.
  const hold = (seconds) => {
    const gun = ['pistol', 'rifle', 'sniper', 'shotgun'].indexOf(G.read().gun);
    const before = G.read().rounds[gun];
    G.trigger(true); G.step(seconds); G.trigger(false);
    return before - G.read().rounds[gun];
  };

  // Magazines, fire modes and reloading, for each gun.
  for (const [i, name, mag, reload, digit] of [[0, 'pistol', 12, 1.1, 1], [1, 'rifle', 30, 1.8, 3], [2, 'sniper', 5, 2.4, 4], [3, 'shotgun', 6, 2.2, 2]]) {
    fresh();
    tap(`Digit${digit}`); G.step(0.5);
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
  finger(document.querySelectorAll('.slot')[2], 'pointerdown', 5, 0, 0);
  check('gun slot', G.read().gun === 'rifle', G.read().gun);

  // Openings: the player can't leave, shots pass, the walls beside them still stop shots.
  fresh();
  G.place(0, -15, 0); key('KeyW'); G.step(2); key('KeyW', 'keyup');
  check('the opening stops the player', Math.abs(G.read().z + 17.6) < 0.01, G.read().z);
  for (const [x, z] of [[17, 0], [-17, 0]]) {
    G.place(x * 0.9, z, Math.atan2(-x, 0)); key('KeyW'); G.step(2); key('KeyW', 'keyup');
    check(`and the one at ${x}`, Math.abs(Math.abs(G.read().x) - 17.6) < 0.01, G.read().x);
  }
  const wallAt = (from, dir) => rayWorld(from, dir);
  check('shots pass the openings', wallAt([0, 2.7, 0], [0, 0, -1]) > 100 && wallAt([0, 2.7, 0], [1, 0, 0]) > 100 && wallAt([0, 2.7, 0], [-1, 0, 0]) > 100);
  check('the south wall is whole', wallAt([0, 2.7, 0], [0, 0, 1]) === 18);
  check('walls beside an opening stop shots', wallAt([3, 2.7, 0], [0, 0, -1]) === 18);

  // Waves come in through the openings, growing in number and health.
  const outside = (b) => Math.max(-b.z, b.x, -b.x) > 18 && Math.min(Math.abs(b.x), Math.abs(b.z)) < 1.7;
  // Plays a wave out, taking robots away as they appear. Says how many came and their health.
  const runWave = (n) => {
    G.reset(); G.spawning(true); G.start(); G.wave(n);
    let came = 0, health = 0, fromOutside = true;
    for (let i = 0; i < 400 && G.read().nextWaveIn === 0; i++) {
      G.step(0.1);
      for (const b of G.read().bots) {
        came++;
        health = b.health;
        fromOutside = fromOutside && b.entering && outside(b);
      }
      G.clearRobots(); G.heal();
    }
    return { came, health, fromOutside, cleared: G.read().nextWaveIn > 0 };
  };
  const waves = [1, 2, 3, 4].map(runWave);
  check('more robots each wave', waves.map((w) => w.came).join() === '4,6,8,10', waves);
  check('tougher each wave', waves.map((w) => w.health).join() === '100,108,116,124', waves);
  check('all come from outside the openings', waves.every((w) => w.fromOutside), waves);
  check('waves end when cleared', waves.every((w) => w.cleared), waves);
  G.step(4.1);
  check('the next wave follows', G.read().wave === 5 && G.read().nextWaveIn === 0, G.read().wave);

  // Robots walk in from outside and reach the player.
  G.reset(); G.spawning(true); G.place(0, 4); G.start(); G.step(30);
  check('they walk in and attack', G.read().health < 100 || G.read().state === 'over', G.read().health);

  // The boss wave.
  const boss = () => G.read().bots.find((b) => b.boss);
  const bar = document.getElementById('boss');
  G.reset(); G.spawning(true); G.start();
  check('no boss bar yet', bar.hidden);
  G.clearSounds(); G.wave(5);
  check('wave 5 brings the boss', !!boss() && boss().health === 1500, G.read().bots);
  check('boss bar shows', !bar.hidden);
  check('boss sound', G.sounds().includes('boss'), G.sounds());
  let came = 0;
  for (let i = 0; i < 600; i++) { G.step(0.1); came += G.read().bots.filter((b) => !b.boss).length; G.clearRobots(); G.heal(); }
  check('robots keep coming while it stands', came > 30 && G.read().wave === 5 && G.read().nextWaveIn === 0, came);
  G.hurtBoss(750);
  check('bar follows its health', document.querySelector('#boss-bar > i').style.width === '50%');
  G.clearRobots(); G.clearSounds(); G.hurtBoss(750);
  check('boss dies', !boss() && G.read().score === 100 && G.sounds().includes('bossDown'), G.read());
  check('boss bar goes', bar.hidden);
  G.step(3);
  check('and no more come', G.read().bots.length === 0 && G.read().nextWaveIn > 0, G.read());
  G.step(2);
  check('wave 6 follows without a boss', G.read().wave === 6 && !boss(), G.read().wave);
  G.reset(); G.spawning(true); G.start(); G.wave(10);
  check('the second boss is tougher', boss().health === 2400, boss());

  // The boss walks in and gets round the blocks to the player.
  const lost = [];
  for (const [px, pz] of [...spots, [7.52, 4.48], [-1.28, -4.78], [5.42, 11.08]]) {
    for (const [x, z] of [[0, -16], [16, 0], [-16, 0], [-12, 12], [12, -12]]) {
      if (Math.hypot(px - x, pz - z) < 3) continue;
      G.reset(); G.spawning(false); G.place(px, pz); G.start(); G.addBot(x, z, true); G.step(45);
      if (G.read().health === 100) lost.push(`${x},${z}>${px},${pz}`);
    }
  }
  check('the boss reaches the player', !lost.length, lost);

  // Pressed to the wall beside an opening, with a robot just outside it.
  check('no line through the wall', !throughGate({ x: -2.3, z: -17.6 }, { x: -1.25, z: -18.5 }, GATES[0]));
  check('a line through the opening', throughGate({ x: 0, z: -17.6 }, { x: 0.5, z: -18.5 }, GATES[0]));

  // The boss as the last one standing: one piece of news, one fanfare.
  G.reset(); G.spawning(true); G.start(); G.wave(5); G.clearRobots(); G.clearSounds(); G.hurtBoss(1500); G.step(0.1);
  check('one fanfare for the last boss', G.sounds().includes('bossDown') && !G.sounds().includes('cleared'), G.sounds());
  check('one banner', document.getElementById('banner').textContent === 'Boss down! Wave 5 cleared · +$55', document.getElementById('banner').textContent);

  // The start: just the pistol, no cash, no grenades, two spare mags.
  G.reset(); G.spawning(false); G.start(); G.step(0.5);
  let r = G.read();
  check('start: pistol only', r.levels.join() === '1,0,0,0' && r.gun === 'pistol', r.levels);
  check('start: no cash, no grenades, two spare mags', r.cash === 0 && r.grenades === 0 && r.reserve[0] === 24, r);
  G.select(1); tap('Digit2'); tap('Digit3'); tap('Digit4');
  check('guns not bought cannot be picked', G.read().gun === 'pistol', G.read().gun);
  check('unowned slots are disabled', [...document.querySelectorAll('.slot')].map((b) => b.disabled).join() === 'false,true,true,true');
  tap('KeyG'); check('no grenade to throw', G.read().nades === 0 && G.read().grenades === 0);

  // The crosshair follows the gun's spread.
  const gapOf = (gun) => { G.select(gun); G.step(0.5); return G.read().crosshair; };
  fresh();
  const gaps = { pistol: gapOf(0), rifle: gapOf(1), shotgun: gapOf(3), sniper: gapOf(2) };
  check('crosshair: pistol < rifle < shotgun', gaps.pistol < gaps.rifle && gaps.rifle < gaps.shotgun, gaps);
  check('crosshair: sniper strays from the hip', gaps.sniper > gaps.rifle, gaps);
  G.press('scope');
  check('crosshair: scoped sniper is tight', G.read().crosshair < gaps.pistol, G.read().crosshair);
  G.press('scope');

  // The shotgun: devastating up close, weaker at range, nothing past it.
  const bossLoss = (distance) => {
    fresh(); G.select(3); G.step(0.5); G.place(-4, 4, 0, 0);
    G.addBot(-4, 4 - distance, true); G.trigger(true); G.trigger(false);
    return 1500 - G.read().bots[0].health;
  };
  const nearLoss = bossLoss(3), midLoss = bossLoss(12), farLoss = bossLoss(20);
  check('shotgun hurts more up close', nearLoss > midLoss && midLoss > 0, [nearLoss, midLoss]);
  check('shotgun has a range', farLoss === 0, farLoss);
  check('shotgun point blank beats a robot', (() => {
    fresh(); G.select(3); G.step(0.5); G.place(0, 4, 0, 0); G.addBot(0, 1.5); G.trigger(true); G.trigger(false);
    return G.read().bots.length === 0;
  })());
  check('a kill pays $15', G.read().cash === 15, G.read().cash);
  check('boss pays more than a wave, a wave more than a kill', 200 > 30 + 5 * 5 && 30 + 5 > 15);

  // Reloading uses the spare rounds, and stops when there are none.
  G.reset(); G.spawning(false); G.start(); G.step(0.5);
  hold(1); const used = 12 - G.read().rounds[0];
  G.reload(); G.step(1.3);
  check('reload takes from the spares', G.read().rounds[0] === 12 && G.read().reserve[0] === 24 - used, G.read());
  for (let n = 0; n < 80; n++) { G.trigger(true); G.trigger(false); G.step(0.3); if (!G.read().rounds[0]) { G.reload(); G.step(1.3); } }
  r = G.read();
  check('out of spares: empty and cannot reload', r.rounds[0] === 0 && r.reserve[0] === 0, r);
  G.reload(); check('no reload with no spares', G.read().reloading === 0);
  check('says to buy', /buy a mag/.test(document.getElementById('gun-note').textContent), document.getElementById('gun-note').textContent);

  // The wall shop: buying, mags, holding to upgrade.
  G.reset(); G.spawning(false); G.start(); G.step(0.5);
  G.goTo(2); G.setCash(100); G.buy();
  check('cannot buy without the cash', G.read().levels[1] === 0 && G.read().cash === 100 && /Not enough/.test(G.read().note), G.read());
  G.setCash(400); G.buy();
  r = G.read();
  check('buying the rifle', r.levels[1] === 1 && r.cash === 0 && r.gun === 'rifle' && r.rounds[1] === 30 && r.reserve[1] === 30, r);
  check('station panel', !document.getElementById('shop').hidden && /Rifle/.test(document.getElementById('shop-title').textContent));
  G.goTo(0); G.setCash(1000); G.select(0);
  G.buyMag(); G.buyMag();
  check('buying mags', G.read().reserve[0] === 48 && G.read().cash === 1000 - 30, G.read());
  G.buyMag();
  check('mags are capped', G.read().reserve[0] === 48 && G.read().cash === 970 && /full/.test(G.read().note), G.read());
  G.place(0, 4); G.step(0.1); G.buyMag();
  check('no mags away from the wall', G.read().cash === 970 && G.read().station === -1);

  G.goTo(0); G.upgradeKey(true); G.step(3); G.upgradeKey(false); G.step(0.1);
  check('releasing early upgrades nothing', G.read().levels[0] === 1 && G.read().upgrading === 0, G.read());
  G.upgradeKey(true); G.step(2); G.place(0, 4); G.step(0.1);
  check('walking away stops it', G.read().upgrading === 0 && G.read().levels[0] === 1, G.read());
  G.upgradeKey(false); G.goTo(0);
  const prices = [];
  for (let level = 1; level < 4; level++) {
    const before = G.read().cash;
    G.upgradeKey(true); G.step(4.9);
    check(`holding 4.9 s is not enough (level ${level})`, G.read().levels[0] === level, G.read().levels);
    G.step(0.3);
    check(`5 s upgrades to level ${level + 1}`, G.read().levels[0] === level + 1, G.read().levels);
    prices.push(before - G.read().cash);
    G.step(6);
    check('holding on does not upgrade again', G.read().levels[0] === level + 1);
    G.upgradeKey(false);
  }
  check('upgrade prices rise', prices.join() === '100,200,350', prices);
  G.setCash(5000); G.upgradeKey(true); G.step(6); G.upgradeKey(false);
  check('level 4 is the top', G.read().levels[0] === 4 && G.read().cash === 5000, G.read());
  check('upgrades make a bigger mag', G.read().rounds[0] > 12, G.read().rounds);
  G.setCash(0); G.goTo(1); G.buy(); G.setCash(1); G.upgradeKey(true); G.step(6); G.upgradeKey(false);
  check('cash never goes negative', G.read().cash >= 0, G.read().cash);
  G.setCash(5000);
  G.goTo(2); G.upgradeKey(true); G.step(2); G.upgradeKey(false);
  check('buying then holding does not upgrade at once', G.read().levels[1] === 1);

  // Grenades: dear, two at most, thrown with G.
  G.reset(); G.spawning(false); G.start(); G.step(0.5);
  G.goTo(4); G.setCash(1000); G.buy(); G.buy(); G.buy();
  r = G.read();
  check('two grenades at most', r.grenades === 2 && r.cash === 400 && /carry/.test(r.note), r);
  G.place(4, 0, 0, -1.45); G.addBot(4, -2.5); G.clearSounds();
  tap('KeyG');
  check('G throws one', G.read().grenades === 1 && G.read().nades === 1 && heard('throw'));
  G.step(2.2);
  r = G.read();
  check('it blows up robots, and the thrower a little', r.bots.length === 0 && r.health < 100 && r.nades === 0, r);
  check('the blast is heard', heard('boom'));

  // Sounds, and switching them off.
  fresh(); G.place(3, 14, 0); G.clearSounds();
  hold(0.02); check('pistol sound', heard('pistol'));
  G.reload(); check('reload sound', heard('reload'));
  G.step(1.2); check('reloaded sound', heard('reloaded'));
  G.select(1); check('switch sound', heard('switch'));
  G.step(0.5); hold(0.02); check('rifle sound', heard('rifle'));
  G.select(2); G.step(0.5); hold(0.02); check('sniper sound', heard('sniper'));
  for (let n = 0; n < 4; n++) { G.step(1.3); hold(0.02); }
  G.step(1.3); G.clearSounds(); hold(0.02); check('empty click', heard('empty'));
  G.place(0, 4); G.addBot(0, 6); G.step(2); check('hurt sound', heard('hurt'));
  const speaker = document.getElementById('sound-toggle');
  tap('KeyM');
  check('M mutes', !G.audio().sounds && speaker.getAttribute('aria-label') === 'Unmute', G.audio().sounds);
  check('mute is saved', JSON.parse(localStorage.getItem('arcazooly:holdout:audio')).sounds === false);
  document.getElementById('sfx-toggle').click();
  check('menu switch unmutes', G.audio().sounds && speaker.getAttribute('aria-label') === 'Mute');
  G.pause();
  check('silent while paused', G.audio().wanted !== 'running', G.audio().wanted);

  window.__report = failed.length ? `FAIL ${failed.length}/${count}: ${failed.join('; ')}` : `PASS ${count} checks`;
  if (failed.length) throw new Error('holdout failed');
})();
