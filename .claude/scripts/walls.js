#!/usr/bin/env node
// Backroad collision sweep on Kestrel Pass: drives from many starting poses around the bridge, the
// underpass and every wall end, and fails if the car ever jumps or floats.
//   .claude/scripts/walls.js [backroad dir]
const path = require('path');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '../../backroad'));
require(path.join(dir, 'tracks/kestrel-pass.js'));
const T = require(path.join(dir, 'track.js'));
const C = require(path.join(dir, 'car.js'));
global.roadHeight = T.roadHeight; // a browser global that car.js expects

// Metres. jump: movement in one step beyond what the speed explains. float: height above the ground
// 4 m or more off the road; floatNear: the same within the verge blend. yStep: height change per step.
const LIMITS = { jump: 0.05, float: 0.05, floatNear: 0.6, yStep: 0.4 };

const track = T.buildTrack(globalThis.BACKROAD_TRACKS.find((d) => d.id === 'kestrel-pass'));
const dt = 1 / 120;
const spots = [];
for (let s = 1780; s <= 1950; s += 6) spots.push(s); // bridge: both approaches and the deck
for (let s = 2130; s <= 2200; s += 6) spots.push(s); // underpass
for (const w of track.walls) {
  if (w.kind !== 'wall') continue;
  for (const end of [w.from, w.to]) for (const o of [-8, -2, 2, 8]) spots.push(end + o);
}
const offsets = [-13, -9, -6, -4.5, -3.95, -2, 0, 2, 3.95, 4.5, 6, 9, 13];
const headings = [0, 20, -20, 70, -70, 180, 160, -160];

const overlaps = (car, near) => {
  const c = { ...car };
  C.collideWalls(c, track, near);
  C.collideCar(c, track, dt);
  return Math.hypot(c.x - car.x, c.z - car.z) > 1e-9;
};
const worst = { jump: { v: 0 }, float: { v: 0 }, floatNear: { v: 0 }, yStep: { v: 0 } };
const note = (key, v, at) => { if (v > worst[key].v) worst[key] = { v: +v.toFixed(3), ...at }; };
let runs = 0;

for (const model of C.CARS) for (const s0 of spots) for (const off of offsets) for (const heading of headings) for (const kmh of [60, 140]) {
  const i = T.trackIndex(track, s0);
  const h = track.hs[i];
  const car = C.newCar(track.xs[i] + Math.cos(h) * off, track.zs[i] + Math.sin(h) * off, h + (heading * Math.PI) / 180, model.spec);
  car.u = kmh / 3.6;
  let near = T.trackNearest(track, car.x, car.z, i);
  // Starts inside stone, off the grass, or alongside the deck can't happen in play.
  if (overlaps(car, near) || near.offEdge > 12 || (track.deck[near.i] && Math.abs(near.d) > 3.6)) continue;
  runs++;
  let progress = near.s;
  let y = T.carHeight(track, near, car.x, car.z);
  for (let n = 0; n < 240; n++) {
    const { x, z } = car;
    const speed = Math.hypot(car.u, car.v);
    C.stepCar(car, { gas: 1, brake: 0, steer: 0 }, 0.5, dt, track.gs[near.i] * Math.cos(car.heading - near.h));
    C.collideCar(car, track, dt);
    near = T.trackNearest(track, car.x, car.z, near.i);
    C.collideWalls(car, track, near);
    if (near.offEdge > 12 || near.s - progress > 50) break; // the game puts the car back here
    progress = Math.max(progress, near.s);
    const at = { car: model.id, s0, off, heading, kmh, step: n };
    // Rocks and trees push the car on purpose, so their steps don't count as jumps.
    if (car.hitKind !== 'solid') note('jump', Math.hypot(car.x - x, car.z - z) - speed * dt, at);
    const ny = T.carHeight(track, near, car.x, car.z);
    note('yStep', Math.abs(ny - y), at);
    y = ny;
    const onRoad = near.offEdge <= 0 || (track.deck[near.i] && Math.abs(near.d) <= 3.6);
    if (!onRoad) note(near.offEdge >= 4 ? 'float' : 'floatNear', ny - (T.groundY(track, car.x, car.z) + 0.1), at);
  }
}

let failed = runs === 0 ? 1 : 0;
for (const [key, limit] of Object.entries(LIMITS)) {
  const ok = worst[key].v <= limit;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${key}: ${worst[key].v} m (limit ${limit})${ok ? '' : ` at ${JSON.stringify(worst[key])}`}`);
}
console.log(`walls: ${failed ? 'FAILED' : 'ok'}, ${runs} runs`);
process.exit(failed ? 1 : 0);
