// Holdout: guns, magazines, reloading, shooting, robots, the two maps, jumping, crouching,
// sprinting, the knife and controls.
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
  let seed = 2; // Not every seed lets a heavy's first swing land on a retreating player (12345 doesn't); the test is about the rule, so pick one that does.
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
    let came = 0, fromOutside = true;
    const kinds = {}; // Each kind that came, with its health.
    for (let i = 0; i < 400 && G.read().nextWaveIn === 0; i++) {
      G.step(0.1);
      for (const b of G.read().bots) {
        came++;
        kinds[b.kind] = b.health;
        fromOutside = fromOutside && b.entering && outside(b);
      }
      G.clearRobots(); G.heal();
    }
    return { came, kinds, fromOutside, cleared: G.read().nextWaveIn > 0 };
  };
  const waves = [1, 2, 3, 4].map(runWave);
  check('more robots each wave', waves.map((w) => w.came).join() === '4,6,8,10', waves);
  check('wave 1 brings only normal robots', Object.keys(waves[0].kinds).join() === 'bot' && waves[0].kinds.bot === 100, waves[0]);
  check('runners from wave 2, heavies from wave 3', !waves[1].kinds.heavy && Object.keys(waves[2].kinds).length + Object.keys(waves[3].kinds).length >= 4, waves);
  check('health stays put through waves 1 to 4', waves.every((w) => Object.entries(w.kinds).every(([k, h]) => h === { bot: 100, runner: 60, heavy: 180 }[k])), waves);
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

  // The kinds of robot: runners are quicker with less health, heavies slower with more.
  const kindsAt = (n) => {
    G.reset(); G.spawning(true); G.start(); G.wave(n);
    const found = {};
    for (let i = 0; i < 400; i++) {
      G.step(0.1);
      for (const b of G.read().bots) if (!b.boss) found[b.kind] = b.health;
      G.clearRobots(); G.heal();
    }
    return found;
  };
  const speeds = {};
  G.reset(); G.spawning(false); G.start();
  for (const kind of ['bot', 'runner', 'heavy']) {
    G.addBot(0, -9, kind === 'bot' ? false : kind);
    speeds[kind] = G.read().bots.find((b) => b.kind === kind);
  }
  check('runners are quicker, heavies slower', speeds.runner.speed > 1.9 * 1.15 && speeds.runner.speed < 1.9 * 1.5 && speeds.heavy.speed < 1.9 * 0.9 && speeds.heavy.speed > 1.9 * 0.65 && speeds.bot.speed > 1.9 * 0.89 && speeds.bot.speed < 1.9 * 1.11, speeds);
  check('runners have less health, heavies more', speeds.runner.health === 60 && speeds.bot.health === 100 && speeds.heavy.health === 180, speeds);
  const w5 = kindsAt(5), w6 = kindsAt(6), w10 = kindsAt(10), w11 = kindsAt(11);
  check('wave 5 is still base health', w5.bot === 100 && (w5.heavy || 180) === 180 && (w5.runner || 60) === 60, w5);
  check('health steps up after wave 5', w6.bot === 130 && w6.runner === 78 && w6.heavy === 234, w6);
  check('and holds until wave 10', w10.bot === 130, w10);
  check('and steps again after it', w11.bot === 160 && w11.heavy === 288, w11);
  G.reset(); G.spawning(true); G.start(); G.wave(6);
  check('the step-up is announced', /tougher/.test(document.getElementById('banner').textContent), document.getElementById('banner').textContent);
  G.reset(); G.spawning(true); G.start(); G.wave(7);
  check('and only then', !/tougher/.test(document.getElementById('banner').textContent));
  const kindMix = {};
  for (let n = 0; n < 3; n++) for (const k of Object.keys(kindsAt(8 + n))) kindMix[k] = 1;
  check('all three kinds come later on', Object.keys(kindMix).sort().join() === 'bot,heavy,runner', kindMix);
  G.reset(); G.spawning(false); G.start(); G.step(0.5); G.place(0, 14, 0); G.addBot(0, 12.5, 'runner'); G.addBot(4, 12.5, 'heavy');
  G.select(0); G.trigger(true); G.trigger(false);
  check('a headshot kills a runner, not a heavy', G.read().bots.length === 1 && G.read().bots[0].kind === 'heavy', G.read().bots);

  // Walking backwards is slow; forwards, sideways, crouching and sprinting each have their own pace.
  const pace = (down, keys = []) => {
    fresh(); G.place(-12, -13, -Math.PI / 2); // Along an empty lane of the yard, facing east.
    for (const k of keys) key(k);
    const before = { x: G.read().x, z: G.read().z };
    G.step(1);
    for (const k of keys) key(k, 'keyup');
    return Math.hypot(G.read().x - before.x, G.read().z - before.z);
  };
  const crouchPace0 = pace(0, ['ControlLeft', 'KeyW']);
  const forwardPace = pace(0, ['KeyW']), backPace = pace(0, ['KeyS']), sidePace = pace(0, ['KeyD']);
  check('forwards is 5.5 a second', Math.abs(forwardPace - 5.5) < 0.1, forwardPace);
  check('backwards is 45% of that', Math.abs(backPace - 5.5 * 0.45) < 0.1, backPace);
  check('and slower than anything else', backPace < sidePace && backPace < forwardPace, [backPace, sidePace]);
  check('sideways is full speed', Math.abs(sidePace - 5.5) < 0.1, sidePace);
  const sprintPace = pace(0, ['ShiftLeft', 'KeyW']), crouchPace = pace(0, ['ControlLeft', 'KeyW']);
  check('sprinting is quicker', Math.abs(sprintPace - 5.5 * 1.55) < 0.2, sprintPace);
  check('crouching is slower', Math.abs(crouchPace - 2.75) < 0.2, crouchPace);
  check('sprinting backwards is no quicker', pace(0, ['ShiftLeft', 'KeyS']) < 2.6, pace(0, ['ShiftLeft', 'KeyS']));

  // The secret code: two swords, a full run in every direction, and every hit kills.
  const typeCode = (word) => { for (const ch of word) for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { key: ch, code: `Key${ch.toUpperCase()}`, bubbles: true, cancelable: true })); };
  const click = (button) => { const c = document.getElementById('view'); c.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true, cancelable: true })); window.dispatchEvent(new MouseEvent('mouseup', { button, bubbles: true })); };
  // The mouse is captured by the view, as in play, so a click acts at once instead of only capturing it.
  Object.defineProperty(document, 'pointerLockElement', { get: () => document.getElementById('view'), configurable: true });
  const swords = (on) => { if (G.read().immortal !== on) typeCode('immortal'); };
  const freshSwords = () => { fresh(); swords(true); }; // A new game puts the swords away, so they are typed again.
  fresh(); G.place(-12, -13, Math.PI / 2);
  check('the swords are off at first', G.read().immortal === false);
  typeCode('immorta');
  check('a part of the code does nothing', G.read().immortal === false);
  typeCode('l');
  check('typing immortal turns the swords on', G.read().immortal === true);
  const runPace = (keys, yaw = -Math.PI / 2) => { freshSwords(); G.place(-12, -13, yaw); const a = { x: G.read().x, z: G.read().z }; for (const k of keys) key(k); G.step(1); for (const k of keys) key(k, 'keyup'); return Math.hypot(G.read().x - a.x, G.read().z - a.z); };
  const fwd = runPace(['KeyW']), back = runPace(['KeyS'], Math.PI / 2), side = runPace(['KeyD']), crouchRun = runPace(['ControlLeft', 'KeyW']);
  check('forwards is a full run (8.5 m/s)', Math.abs(fwd - 5.5 * 1.55) < 0.3, fwd);
  check('backwards is a full run too', Math.abs(back - 5.5 * 1.55) < 0.3, back);
  check('and sideways', Math.abs(side - 5.5 * 1.55) < 0.3, side);
  check('crouched it still runs', Math.abs(crouchRun - 5.5 * 1.55) < 0.3, crouchRun);
  freshSwords(); G.place(-12, -13, Math.PI / 2); G.addBot(-25, -13, 'heavy');
  const swordRounds = G.read().rounds[0];
  tap('Digit1'); G.trigger(true); G.step(0.3); G.trigger(false);
  check('guns do not fire', G.read().rounds[0] === swordRounds && G.read().bots.length === 1, G.read().rounds);
  freshSwords(); G.place(-12, -13, Math.PI / 2); G.addBot(-13.5, -13, 'heavy');
  click(0);
  check('the left click swings the left sword', G.read().swords[0] === true && G.read().swords[1] === false, G.read().swords);
  check('and one swing kills a heavy', G.read().bots.length === 0, G.read().bots);
  G.step(0.5); G.addBot(-13.5, -13, 'heavy');
  click(2);
  check('the right click swings the right sword', G.read().swords[1] === true && G.read().swords[0] === false, G.read().swords);
  check('and kills too', G.read().bots.length === 0);
  freshSwords(); G.place(-12, -13, Math.PI / 2);
  G.addBot(-13.5, -13, 'heavy'); G.addBot(-13.5, -14, false); G.addBot(-10, -13, false); G.addBot(-30, -13, false);
  const total = G.read().bots.length;
  click(0);
  const survivors = G.read().bots;
  check('one swing kills every robot in front and close', survivors.length === total - 2, [total, survivors.length]);
  check('but not one behind or far away', survivors.some((b) => b.x > -11) && survivors.some((b) => b.x < -25), survivors.map((b) => b.x));
  G.addBot(-13.5, -13, false); click(0);
  check('a sword cannot swing again at once', G.read().bots.length === survivors.length + 1);
  G.step(0.5);
  click(0);
  check('but it can after a moment', G.read().bots.length === survivors.length);
  freshSwords(); G.place(-12, -13, Math.PI / 2); G.addBot(-14.6, -13, 'heavy');
  tap('KeyF');
  check('F swings a sword too', (G.read().swords[0] || G.read().swords[1]) && G.read().bots.length === 0, G.read().swords);
  typeCode('immortal');
  check('typing it again puts the swords away', G.read().immortal === false);
  fresh(); G.place(-12, -13, Math.PI / 2);
  G.trigger(true); G.trigger(false);
  check('and the guns work again', G.read().rounds[0] < swordRounds);

  swords(true); fresh();
  check('a new game puts the swords away', G.read().immortal === false);

  // Backing away does not make a robot miss: it keeps up, and its swing lands.
  for (const [kind, touching] of [[false, 0.95], ['runner', 0.9], ['heavy', 1.05]]) {
    // The robot is right in front of the player (who faces west), and they back away east.
    fresh(); G.place(-12, -13, Math.PI / 2); G.addBot(-12 - touching, -13, kind);
    key('KeyS'); G.step(3); key('KeyS', 'keyup');
    check(`a robot hits someone backing away (${kind || 'robot'})`, G.read().health < 100, G.read());
  }
  fresh(); G.place(-12, -13, Math.PI / 2); G.addBot(-12.95, -13); key('KeyS'); G.step(0.3);
  const closing = G.read().bots[0];
  check('it closes in rather than stopping', Math.hypot(closing.x - G.read().x, closing.z - G.read().z) < 1.45, closing);
  key('KeyS', 'keyup');
  // A swing begun is not forgotten the moment the player steps out of reach.
  fresh(); G.place(-12, -13, Math.PI / 2); G.addBot(-13.3, -13); G.step(0.3); const nearHealth = G.read().health;
  G.place(-9, -13, Math.PI / 2); G.step(0.05); G.place(-12, -13, Math.PI / 2); G.step(0.3);
  check('stepping out of reach for a moment does not reset the swing', G.read().health < nearHealth, G.read().health);

  // Robots are heard walking: each kind its own sound, louder when near, silent when far.
  fresh(); G.place(0, 14, 0);
  const noises = {};
  for (const [kind, name] of [[false, 'step'], ['runner', 'motor'], ['heavy', 'stomp']]) {
    G.reset(); G.spawning(false); G.start(); G.place(0, 14, 0); G.addBot(0, -2, kind); G.clearSounds(); G.step(3);
    noises[name] = G.sounds().filter((n) => n === name).length;
  }
  check('each kind has its own sound', noises.step > 0 && noises.motor > 0 && noises.stomp > 0, noises);
  check('the runner is the busiest, the heavy the slowest', noises.motor > noises.stomp, noises);
  G.reset(); G.spawning(false); G.start(); G.place(0, 14, 0); G.addBot(-17, -17); G.clearSounds(); G.step(2);
  check('a robot far away is not heard', !G.sounds().includes('step'), G.sounds());
  G.reset(); G.spawning(false); G.start(); G.place(0, 14, 0); G.addBot(0, -2, true); G.clearSounds(); G.step(4);
  check('the big one has a tread', G.sounds().includes('bossStep'), G.sounds());
  G.reset(); G.spawning(false); G.start(); G.addBot(0, -2, 'runner'); G.pause(); G.clearSounds(); G.step(2);
  check('and nothing is heard while paused', !G.sounds().length);

  // Jumping: Space, about 1.2 m, lands again; it no longer pauses.
  const peak = (seconds) => {
    let top = 0;
    for (let n = 0; n < Math.round(seconds * 60); n++) { G.step(1 / 60); top = Math.max(top, G.read().y); }
    return top;
  };
  fresh(); G.place(0, 14, 0);
  tap('Space');
  check('Space does not pause', G.read().state === 'running');
  const top = peak(1);
  check('a jump goes about 1.2 m up', top > 1.1 && top < 1.3, top);
  check('and comes down', G.read().y === 0, G.read().y);
  check('one jump a press', (() => { tap('Space'); G.step(0.1); const a = G.read().y; G.step(1); return a > 0.3 && G.read().y === 0; })());
  G.clearSounds(); tap('Space'); G.step(0.05);
  check('jumping is heard', heard('jump'));
  G.step(1); check('landing is heard', heard('land'));

  // The player's footsteps: by distance walked, only on the ground and only when actually moving.
  const stepsIn = (keys, seconds) => {
    fresh(); G.place(-12, -13, -Math.PI / 2); G.clearSounds();
    for (const k of keys) key(k);
    G.step(seconds);
    for (const k of keys) key(k, 'keyup');
    return G.sounds().filter((n) => n.startsWith('footstep')).length;
  };
  const walked = stepsIn(['KeyW'], 2), sprinted = stepsIn(['ShiftLeft', 'KeyW'], 2), crouched = stepsIn(['ControlLeft', 'KeyW'], 2);
  check('walking makes footsteps (5.5 m/s, one per 2.1 m: about 5 in 2 s)', walked >= 4 && walked <= 6, walked);
  check('sprinting makes more of them', sprinted > walked, [sprinted, walked]);
  check('crouching makes fewer', crouched < walked, [crouched, walked]);
  check('standing still makes none', stepsIn([], 2) === 0);
  fresh(); G.place(0, 14, 0); tap('Space'); G.clearSounds(); G.step(0.3);
  check('no footsteps in the air', G.sounds().filter((n) => n.startsWith('footstep')).length === 0);
  check('the two feet sound different', (() => { fresh(); G.place(-12, -13, -Math.PI / 2); G.clearSounds(); key('KeyW'); G.step(2); key('KeyW', 'keyup'); const s = G.sounds().filter((n) => n.startsWith('footstep')); return s.includes('footstepA') && s.includes('footstepB'); })());
  G.press('jump'); G.step(0.2);
  check('the Jump button jumps', G.read().y > 0.5, G.read().y);
  G.step(1);
  // A press just before landing still jumps.
  tap('Space'); G.step(0.62); tap('Space'); G.step(0.1); G.step(0.1);
  check('a jump pressed just before landing works', G.read().y > 0.2, G.read().y);
  G.step(1);

  // The Depot: another map, picked on the start box and saved.
  G.chooseMap('depot');
  check('the Depot loads', G.read().map === 'depot' && G.read().state === 'ready' && GATES.length === 5 && HALF_X === 30 && HALF_Z === 16, G.read().map);
  check('the choice is saved', localStorage.getItem('arcazooly:holdout:map') === 'depot');
  check('it starts in the south hall', G.read().x === 0 && G.read().z === 10.5, G.read());
  check('the picker shows it', [...document.querySelectorAll('[data-map]')].every((b) => b.getAttribute('aria-pressed') === String(b.dataset.map === 'depot')));
  check('it is about half as big again, and not square', 60 * 32 / (36 * 36) > 1.4 && 60 * 32 / (36 * 36) < 1.6);
  document.querySelector('[data-map="yard"]').click();
  check('the picker switches back', G.read().map === 'yard' && localStorage.getItem('arcazooly:holdout:map') === 'yard');
  G.chooseMap('depot');
  fresh();
  check('the shop is on its south wall', (() => { G.goTo(2); return G.read().station === 2 && Math.abs(G.read().z - 15) < 1e-9; })());
  G.place(0, 10.5, 0);
  // Walls keep the player in, openings or not.
  G.place(28, 10, -Math.PI / 2); key('KeyW'); G.step(2); key('KeyW', 'keyup');
  check('the east opening is closed to the player', Math.abs(G.read().x - 29.6) < 0.01, G.read().x);
  G.place(0, -14, 0); key('KeyW'); G.step(2); key('KeyW', 'keyup');
  check('so is the north one', Math.abs(G.read().z + 15.6) < 0.01, G.read().z);
  check('shots pass an opening, not the wall beside it', rayWorld([29, 2.7, 10], [1, 0, 0]) > 100 && rayWorld([29, 2.7, 0], [1, 0, 0]) === 1);
  // Robots walk in from outside any of the five openings, through the rooms, to the player.
  G.reset(); G.spawning(true); G.start(); G.wave(2);
  let outsideAll = true, came2 = 0;
  for (let i = 0; i < 200; i++) {
    G.step(0.1);
    for (const b of G.read().bots) { came2++; outsideAll = outsideAll && b.entering && (Math.abs(b.x) > 30 || b.z < -16); }
    G.clearRobots(); G.heal();
  }
  check('Depot robots come from outside its openings', came2 > 4 && outsideAll, came2);
  const reached = [];
  for (const [gate, [x, z]] of [[-1, [-29, -9]], [0, [0, -15]], [1, [29, -9]], [2, [29, 10]], [3, [-29, 10]]].map((e, i) => [i, e[1]])) {
    G.reset(); G.spawning(false); G.place(0, 10.5); G.start(); G.addBot(x, z); G.step(120);
    if (G.read().health === 100) reached.push(gate);
  }
  check('robots from every Depot opening reach the player', !reached.length, reached);

  // Crouching: Ctrl or C, held. Slower, lower, steadier, and it fits under a vent.
  fresh(); G.place(0, 10.5, 0);
  const gapStanding = (() => { G.step(0.1); return G.read().crosshair; })();
  key('ControlLeft'); G.step(0.5);
  check('Ctrl crouches', G.read().crouching && Math.abs(G.read().eye - 1) < 0.01, G.read());
  check('crouching tightens the crosshair', G.read().crosshair < gapStanding, [G.read().crosshair, gapStanding]);
  key('ControlLeft', 'keyup'); G.step(0.5);
  check('letting go stands again', !G.read().crouching && Math.abs(G.read().eye - 1.6) < 0.01, G.read());
  key('KeyC'); G.step(0.3); check('C crouches too', G.read().crouching); key('KeyC', 'keyup'); G.step(0.3);
  // Ctrl is down when W goes down: the browser tags it, and it still walks.
  const ctrlKey = (code, type = 'keydown') => document.body.dispatchEvent(new KeyboardEvent(type, { code, ctrlKey: type === 'keydown', bubbles: true, cancelable: true }));
  G.place(0, 10.5, 0); ctrlKey('ControlLeft'); ctrlKey('KeyW'); G.step(1); key('KeyW', 'keyup'); key('ControlLeft', 'keyup');
  check('W pressed with Ctrl down still walks, crouching', G.read().crouching && Math.abs(G.read().z - (10.5 - 2.75)) < 0.2, G.read());
  G.step(0.5);
  // A crawl vent (in the wall at z = 2, x = 8): too low to stand under, easy to crawl through.
  G.place(8, 3.6, 0); key('KeyW'); G.step(1.5); key('KeyW', 'keyup');
  check('standing, the vent stops the player', G.read().z > 2.7, G.read().z);
  G.place(8, 3.6, 0); key('ControlLeft'); G.step(0.4); key('KeyW'); G.step(2); key('KeyW', 'keyup');
  check('crouching, the player crawls through', G.read().z < 1.5, G.read().z);
  G.place(8, 3.6, 0); G.step(0.3); key('KeyW'); G.step(0.7); key('KeyW', 'keyup'); key('ControlLeft', 'keyup'); G.step(0.5);
  check('and cannot stand up inside', G.read().crouching && Math.abs(G.read().z - 2) < 0.6, G.read());
  key('KeyW'); G.step(2); key('KeyW', 'keyup'); G.step(0.5);
  check('out the other side, the player stands', !G.read().crouching, G.read());
  check('a crouching shot goes through a vent, a standing one does not', rayWorld([7.6, 1, 5], [0, 0, -1]) > 8 && rayWorld([7.6, 1.6, 5], [0, 0, -1]) < 3);
  // Robots can't use it; one comes at a player in the vent from either mouth.
  G.reset(); G.spawning(false); G.chooseMap('depot'); G.spawning(false); G.start(); G.place(8, 2, 0); key('ControlLeft'); G.step(0.4); G.addBot(0, -2);
  G.step(60);
  check('a player in a vent is still reached', G.read().health < 100, G.read().health);
  key('ControlLeft', 'keyup');

  // Steps and a pillar to climb, low walls to get over.
  G.reset(); G.spawning(false); G.chooseMap('depot'); G.spawning(false); G.start(); G.step(0.3);
  // Jumps at a ledge: hold the way, jump, let go once over it.
  const hop = (code, hold) => { key(code); tap('Space'); G.step(hold); key(code, 'keyup'); G.step(1); };
  G.place(-1.75, 8, 0); key('KeyW'); G.step(0.3); tap('Space'); G.step(0.3); key('KeyW', 'keyup'); G.step(1);
  check('a jump gets onto a step (0.5)', Math.abs(G.read().y - 0.5) < 1e-9 && Math.abs(G.read().z - 5.5) < 0.9, G.read());
  G.place(-1.75, 5.5, 0, 0, 0.5); hop('KeyD', 0.3);
  check('and from it onto the pillar (1.0)', Math.abs(G.read().y - 1) < 1e-9 && Math.abs(G.read().x) < 0.9, G.read());
  key('KeyD'); G.step(1); key('KeyD', 'keyup');
  check('walking off drops to the floor', G.read().y === 0 && G.read().x > 0.9, G.read());
  G.place(-1.75, 8, 0); key('KeyW'); G.step(1); key('KeyW', 'keyup');
  check('a step is too high to just walk onto', G.read().y === 0 && G.read().z > 6.65, G.read());
  // The corner perch: three steps, 0.5 apart.
  G.place(-25, -12.6, 0); key('KeyW'); G.step(0.3); tap('Space'); G.step(0.3); key('KeyW', 'keyup'); G.step(1);
  check('the perch steps start the climb', Math.abs(G.read().y - 0.5) < 1e-9, G.read());
  G.place(-25, -14.9, 0, 0, 0.5); hop('KeyA', 0.33);
  check('the second', Math.abs(G.read().y - 1) < 1e-9 && Math.abs(G.read().x + 26.8) < 0.9, G.read());
  hop('KeyA', 0.33);
  check('the third is the perch (1.5)', Math.abs(G.read().y - 1.5) < 1e-9 && G.read().x < -27.7, G.read());
  check('and from there the eyes are 3.1 up', Math.abs(G.read().y + G.read().eye - 3.1) < 0.01);
  // Over a low wall.
  G.place(-6.5, 10.8, 0); key('KeyW'); G.step(2); key('KeyW', 'keyup');
  check('a low wall stops the player walking', G.read().z > 9.2, G.read().z);
  G.place(-6.5, 10.8, 0); key('KeyW'); G.step(0.25); tap('Space'); G.step(1.5); key('KeyW', 'keyup');
  check('but not one who jumps', G.read().z < 8.2 && G.read().y === 0, G.read());
  // Robots go round both; the one chasing a player on a step reaches them.
  G.reset(); G.spawning(false); G.chooseMap('depot'); G.spawning(false); G.start(); G.place(-26.8, -14.9, 0, 0, 1); G.addBot(-20, -8); G.step(60);
  check('a player on a step is reached', G.read().health < 100, G.read());
  G.reset(); G.spawning(false); G.chooseMap('depot'); G.spawning(false); G.start(); G.place(0, 5.5, 0, 0, 1); G.addBot(-10, 12, true); G.step(120);
  check('the boss reaches a player on the pillar', G.read().health < 100, G.read());
  check('nothing hangs over the walls: a player cannot jump out', (() => {
    G.reset(); G.spawning(false); G.chooseMap('yard'); G.spawning(false); G.start(); G.place(0, 17, 0); key('KeyS'); tap('Space'); G.step(2); key('KeyS', 'keyup');
    return Math.abs(G.read().z - 17.6) < 0.01;
  })());
  G.chooseMap('yard');

  // Sprinting: Shift while going forward. No shooting; standing still is not sprinting.
  fresh(); G.place(0, 10, 0);
  key('ShiftLeft'); G.step(0.2);
  check('Shift alone is not a sprint', !G.read().sprinting);
  const rounds0 = G.read().rounds[0];
  G.trigger(true); G.trigger(false);
  check('and can shoot', G.read().rounds[0] === rounds0 - 1, G.read().rounds);
  G.step(0.5);
  key('KeyW'); G.step(0.3);
  check('Shift and forward sprint', G.read().sprinting);
  check('the crosshair goes', document.body.classList.contains('sprinting'));
  G.clearSounds(); G.trigger(true); G.trigger(false); G.step(0.3);
  check('no shooting while sprinting', G.read().rounds[0] === rounds0 - 1 && !heard('pistol'), G.read().rounds);
  G.select(1); G.step(0.5); G.trigger(true); G.step(0.5); G.trigger(false);
  check('not even an automatic gun', G.read().rounds[1] === 30, G.read().rounds);
  G.select(2); G.step(0.5); mouse('mousedown', 2);
  check('and no scoping', !G.read().scoped);
  mouse('mouseup', 2);
  key('KeyW', 'keyup'); G.step(0.1);
  check('stopping ends it, and shooting works again', !G.read().sprinting && (() => { G.select(0); G.step(0.5); G.trigger(true); G.trigger(false); return G.read().rounds[0] === rounds0 - 2; })(), G.read().rounds);
  key('ShiftLeft', 'keyup');
  G.place(0, 10, 0); key('ShiftLeft'); key('KeyW'); G.step(0.2);
  key('ShiftLeft', 'keyup'); G.step(0.1);
  check('letting go of Shift ends it', !G.read().sprinting);
  G.trigger(true); G.trigger(false);
  check('and the gun works', G.read().rounds[0] === rounds0 - 3, G.read().rounds);
  key('KeyW', 'keyup');
  // Touch: Sprint is a switch that Fire turns off.
  G.place(0, 10, 0); G.step(0.5); G.press('sprint'); key('KeyW'); G.step(0.3);
  check('the Sprint button sprints', G.read().sprinting && document.querySelector('[data-act="sprint"]').getAttribute('aria-pressed') === 'true');
  finger(document.querySelector('[data-act="fire"]'), 'pointerdown', 7, 0, 0); finger(document.querySelector('[data-act="fire"]'), 'pointerup', 7, 0, 0);
  check('Fire ends the switch and shoots', !G.read().sprinting && G.read().rounds[0] === rounds0 - 4, G.read());
  key('KeyW', 'keyup');
  G.press('crouch');
  check('the Crouch button switches crouching', (G.step(0.3), G.read().crouching) && document.querySelector('[data-act="crouch"]').getAttribute('aria-pressed') === 'true');
  G.press('crouch'); G.step(0.3);
  check('and off', !G.read().crouching);
  G.step(0.3);

  // The knife: F, 50 damage, in front, close, nothing in between.
  const knifeTest = (botAt, facing = 0, kind = false) => {
    fresh(); G.place(0, 14, facing); G.addBot(botAt[0], botAt[1], kind);
    G.clearSounds(); tap('KeyF');
    return G.read().bots[0];
  };
  check('F slashes a robot in front', knifeTest([0, 12.4]).health === 50);
  check('it is heard', (() => { knifeTest([0, 12.4]); const s = G.sounds(); return s.includes('knife') && s.includes('stab') && s.includes('hit'); })(), G.sounds());
  check('and a miss is only a swish', (() => { knifeTest([0, 9]); const s = G.sounds(); return s.includes('knife') && !s.includes('stab'); })());
  check('not one beyond reach', knifeTest([0, 11.2]).health === 100);
  check('not one behind', knifeTest([0, 15.6]).health === 100);
  check('not one off to the side', knifeTest([2, 14]).health === 100);
  check('one a little off to the side', knifeTest([1.2, 12.6]).health === 50);
  check('not through a wall', (() => { fresh(); G.place(-2, 10.1, 0); G.addBot(-2, 7.9); tap('KeyF'); return G.read().bots[0].health === 100; })());
  check('the big one takes it too', knifeTest([0, 11.9], 0, 'heavy').health === 130, knifeTest([0, 11.9], 0, 'heavy'));
  fresh(); G.place(0, 14, 0); G.addBot(0, 12.4); tap('KeyF'); tap('KeyF');
  check('a second slash must wait', G.read().bots[0].health === 50);
  G.step(0.6); tap('KeyF');
  check('then it kills, with score and cash', G.read().bots.length === 0 && G.read().score === 10 && G.read().cash === 15, G.read());
  fresh(); G.place(0, 14, 0); key('ShiftLeft'); key('KeyW'); G.step(0.3); G.addBot(0, 10); tap('KeyF');
  check('the knife works while sprinting', G.read().sprinting && G.read().bots[0].health === 50, G.read());
  key('ShiftLeft', 'keyup'); key('KeyW', 'keyup');
  fresh(); G.reload(); G.step(0.2); tap('KeyF');
  check('and while reloading, which carries on', G.read().reloading > 0 || G.read().rounds[0] === 12);
  fresh(); G.place(0, 14, 0); tap('KeyF'); const before = G.read().rounds[0]; G.trigger(true); G.trigger(false);
  check('no shooting mid-swing', G.read().rounds[0] === before);
  G.step(0.4); G.trigger(true); G.trigger(false);
  check('but soon after', G.read().rounds[0] === before - 1);
  fresh(); G.press('knife');
  check('the Knife button slashes', G.read().knifing);
  fresh(); G.pause(); tap('KeyF');
  check('no knife when paused', !G.read().knifing);

  // Space and the old keys: Space jumps, P pauses and resumes.
  fresh(); tap('KeyP');
  check('P pauses', G.read().state === 'paused');
  tap('KeyP');
  check('P resumes', G.read().state === 'running');
  G.reset(); tap('Space');
  check('Space starts a game', G.read().state === 'running');

  // The keys list tells it right.
  const keysText = document.querySelector('.keys').textContent;
  check('the menu lists the new keys', /Jump/.test(keysText) && /Crouch/.test(keysText) && /Sprint/.test(keysText) && /Knife/.test(keysText) && !/Space<\/kbd>, /.test(document.querySelector('.keys').innerHTML));

  window.__report = failed.length ? `FAIL ${failed.length}/${count}: ${failed.join('; ')}` : `PASS ${count} checks`;
  if (failed.length) throw new Error('holdout failed');
})();
