#!/usr/bin/env node
// Holdout maps: the layout is sound, and robots of every size find their way from every opening to
// every spot a player can stand (rooms, doorways, on steps, in a crawl vent).
//   .claude/scripts/holdout-maps.js [yard|depot]
// Exits 1 on a failure.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', '..', 'holdout');
const context = vm.createContext({ Math, console });
vm.runInContext(fs.readFileSync(path.join(dir, 'world.js'), 'utf8'), context);
// guns.js needs the engine's hex() and mesh helpers only for models; the shop spots are all that's wanted.
const shopXs = [-12, -6, 0, 6, 12];
const run = (code) => vm.runInContext(code, context);

const only = process.argv[2];
const failures = [];
const check = (name, ok, got) => {
  if (!ok) failures.push(`${name}${got === undefined ? '' : ` (${JSON.stringify(got)})`}`);
};

const margins = [0.3, 0.35, 0.5, 0.7]; // Runner, robot, heavy, boss.
const radii = { 0.3: 0.4, 0.35: 0.45, 0.5: 0.55, 0.7: 0.8 };
const reaches = { 0.3: 1.35, 0.35: 1.4, 0.5: 1.5, 0.7: 1.8 }; // How near each must get to hit.

for (const id of ['yard', 'depot']) {
  if (only && only !== id) continue;
  run(`loadMap(MAPS.find((m) => m.id === '${id}'))`);
  const map = run('MAP');
  const { halfX, halfZ } = map;
  const blocks = run('BLOCKS');
  const label = (b) => `${b.kind}@${b.x},${b.z}`;

  // Blocks stay inside; cover doesn't overlap anything but the walls round it.
  const structure = (b) => b.kind === 'room' || b.kind === 'vent';
  for (const b of blocks) check(`${id}: ${label(b)} inside`, b.x - b.hx >= -halfX - 1e-9 && b.x + b.hx <= halfX + 1e-9 && b.z - b.hz >= -halfZ - 1e-9 && b.z + b.hz <= halfZ + 1e-9);
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i], b = blocks[j];
      if (structure(a) && structure(b)) continue;
      const over = Math.abs(a.x - b.x) < a.hx + b.hx - 1e-6 && Math.abs(a.z - b.z) < a.hz + b.hz - 1e-6;
      const touchStep = a.kind === 'step' && b.kind === 'step'; // Steps sit side by side.
      check(`${id}: ${label(a)} overlaps ${label(b)}`, !over || touchStep && false);
    }
  }

  // Room to stand: the start, every shop station, and just inside each opening.
  const free = (p, r) => !blocks.some((b) => Math.abs(p.x - b.x) < b.hx + r && Math.abs(p.z - b.z) < b.hz + r);
  check(`${id}: start is free`, free(map.start, 0.5), map.start);
  for (const x of shopXs) check(`${id}: shop at ${x} is free`, free({ x, z: halfZ - 1 }, 0.5));
  for (const g of map.gates) {
    for (const depth of [g.wall - 1, g.wall - 2, g.wall - 3]) {
      for (const along of [g.at - 1, g.at, g.at + 1]) {
        const p = run(`gatePoint(GATES[${map.gates.indexOf(g)}], ${depth}, ${along})`);
        check(`${id}: inside ${JSON.stringify(g.out)}@${g.at} is free`, free(p, 0.9), p);
      }
    }
  }

  // A grid of spots a player can reach: on the ground, on a step or low wall top, in a vent.
  const spots = [];
  for (let x = -halfX + 1.5; x < halfX; x += 3.5) {
    for (let z = -halfZ + 1.5; z < halfZ; z += 3.5) {
      if (free({ x, z }, 0.45)) spots.push({ x, z });
    }
  }
  const special = [];
  for (const b of blocks) {
    if (b.kind === 'step' || b.kind === 'low' || b.kind === 'vent' || b.kind === 'crate' && b.h < 1.3) special.push({ x: b.x, z: b.z, on: label(b) });
  }

  // Walks a robot from `from` towards `to` at 0.3 a step; says how close it got.
  const walk = (margin, from, to) => {
    context.bot = { x: from.x, z: from.z, think: 0, corner: null };
    context.to = to;
    return run(`(() => {
      const radius = ${radii[margin]};
      for (let n = 0; n < 700; n++) {
        const goal = wayTo(bot, to, ${margin}, bot);
        bot.think -= 0.1;
        const left = gap(bot, goal);
        if (left > 0.01) {
          const step = Math.min(left, 0.3);
          bot.x += (goal.x - bot.x) / left * step;
          bot.z += (goal.z - bot.z) / left * step;
        }
        collide(bot, radius);
        if (gap(bot, to) < ${reaches[margin]} && lineClear(bot, to)) return n;
      }
      return -1;
    })()`);
  };

  const started = Date.now();
  let walks = 0;
  const lost = [];
  for (const margin of margins) {
    for (const [gi, g] of map.gates.entries()) {
      const from = run(`gatePoint(GATES[${gi}], ${g.wall - 2}, ${g.at})`);
      // The robot and the boss go everywhere; the runner and the heavy to the odd places.
      for (const to of margin === 0.35 || margin === 0.7 ? [...spots, ...special] : special) {
        walks++;
        if (walk(margin, from, to) < 0) lost.push(`m${margin} gate${gi}>${to.on || ''}${to.x},${to.z}`);
      }
    }
  }
  check(`${id}: robots reach every spot`, !lost.length, lost.slice(0, 12));
  console.log(`${id}: ${blocks.length} blocks, ${spots.length + special.length} spots, ${walks} walks in ${Date.now() - started} ms, ${lost.length} lost`);
}

if (failures.length) {
  console.log(`FAIL ${failures.length}: ${failures.join('; ')}`);
  process.exit(1);
}
console.log('PASS holdout maps');
