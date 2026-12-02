// Holdout: the maps, what's solid in them, and the geometry of walking and shooting there.
// x is left–right, y is up, z is front–back. A map is a rectangle centred on the origin, walled
// all round, with openings (gates) where robots come in and blocks inside. loadMap() makes one
// the current map; everything below works on that one.

const WALL_HEIGHT = 3;
const GATE_HALF = 1.7; // Half an opening's width.
const GATE_DEPTH = 5; // How far outside the wall robots appear.

// A block: centre, half sizes and height (its top). y0 is where it starts, 0 unless it hangs over
// a gap. Robots can't pass any block; the player can stand on one that's low enough to jump onto
// and walk under one that hangs high enough.
const block = (x, z, hx, hz, h, kind, y0 = 0) => ({ x, z, hx, hz, h, kind, y0 });

// ── The yard: a square with crates and low walls, and an opening in three of its walls. ──

const YARD_MAP = {
  id: 'yard',
  name: 'Yard',
  halfX: 18,
  halfZ: 18,
  tile: 3,
  trees: 46,
  start: { x: 0, z: 4 },
  gates: [{ out: [0, -1], at: 0 }, { out: [1, 0], at: 0 }, { out: [-1, 0], at: 0 }],
  blocks: [
    block(-8, -7, 1.2, 1.2, 2.4, 'crate'),
    block(8, -8, 3, 0.5, 1.3, 'wall'),
    block(0, -3.5, 1, 1, 2, 'crate'),
    block(-9, 4, 0.5, 3, 1.3, 'wall'),
    block(9, 3, 1.2, 1.2, 2.4, 'crate'),
    block(-2, 9, 3, 0.5, 1.3, 'wall'),
    block(6.5, 10, 0.8, 0.8, 1.6, 'crate'),
  ],
};

// ── The depot: five rooms round a long S-shaped hall, 60 by 32. ──

const DOOR = 2.6; // Doorways are this wide.
const VENT = 1.8; // A crawl vent: a gap in a wall, low enough that only a crouching player fits.
const VENT_HEIGHT = 1.25; // Where the wall starts above it.

// A wall along x (at z = `at`) or along z (at x = `at`), from one end to the other, with doorways
// and vents in it: { at: where, w: how wide, vent: true for a crawl vent }.
function wallRun(along, at, from, to, gaps = []) {
  const blocks = [];
  const piece = (a, b, vent) => {
    if (b - a < 0.05) return;
    const mid = (a + b) / 2, half = (b - a) / 2;
    blocks.push(along === 'x'
      ? block(mid, at, half, 0.4, WALL_HEIGHT, vent ? 'vent' : 'room', vent ? VENT_HEIGHT : 0)
      : block(at, mid, 0.4, half, WALL_HEIGHT, vent ? 'vent' : 'room', vent ? VENT_HEIGHT : 0));
  };
  let cursor = from;
  for (const { at: c, w = DOOR, vent = false } of [...gaps].sort((a, b) => a.at - b.at)) {
    piece(cursor, c - w / 2);
    if (vent) piece(c - w / 2, c + w / 2, true);
    cursor = c + w / 2;
  }
  piece(cursor, to);
  return blocks;
}

// Climbable steps in a row: 0.5, 1 and 1.5 high, a jump apart. From the first (x, z) in direction (dx, dz).
// They're narrow enough that a robot beside one can still hit someone in the middle.
const steps = (x, z, dx, dz) => [0.5, 1, 1.5].map((h, i) => block(x + dx * 1.8 * i, z + dz * 1.8 * i, 0.9, 0.9, h, 'step'));
const crate = (x, z, h = 2.4, half = 1.2) => block(x, z, half, half, h, 'crate');
const low = (x, z, hx, hz) => block(x, z, hx, hz, 0.85, 'low'); // Jumpable.

const DEPOT_MAP = {
  id: 'depot',
  name: 'Depot',
  halfX: 30,
  halfZ: 16,
  tile: 4,
  trees: 60,
  start: { x: 0, z: 10.5 },
  gates: [
    { out: [-1, 0], at: -9 }, // North west.
    { out: [0, -1], at: 0 }, // North.
    { out: [1, 0], at: -9 }, // North east.
    { out: [1, 0], at: 10 }, // South east.
    { out: [-1, 0], at: 10 }, // South west.
  ],
  blocks: [
    // The walls between the wings and the middle, and across each wing.
    ...wallRun('z', -14, -16, 16, [{ at: -8 }, { at: 7 }]),
    ...wallRun('z', 14, -16, 16, [{ at: -10 }, { at: 8 }]),
    ...wallRun('x', 0, -30, -14, [{ at: -22 }]),
    ...wallRun('x', -2, 14, 30, [{ at: 17 }, { at: 27, w: VENT, vent: true }]),
    // The middle: two walls that make an S, each with a vent for anyone who crawls.
    ...wallRun('x', -6, -14, 5, [{ at: -8, w: VENT, vent: true }]),
    ...wallRun('x', 2, -5, 14, [{ at: 8, w: VENT, vent: true }]),

    // South hall, with the shop on its south wall: a low wall each side and a pillar to climb.
    low(-6.5, 8.5, 2.4, 0.35), low(6.5, 8.5, 2.4, 0.35),
    block(0, 5.5, 0.85, 0.85, 1, 'step'), block(-1.75, 5.5, 0.9, 0.9, 0.5, 'step'),
    crate(-10.5, 10.5), crate(10.5, 10.5),
    // North pocket, under the north opening.
    crate(-8, -11), crate(8, -12), low(-2.5, -9, 2.2, 0.35), low(5, -8.5, 0.35, 1.6),
    // The hall between the S's two walls.
    crate(-9, -2, 2, 1), crate(9, -2.5, 2, 1), low(0, -2, 2.4, 0.35),

    // North west room: cover, and steps up to a perch in the corner.
    crate(-20, -6), low(-24, -3.5, 2.5, 0.35), crate(-18, -12, 2.4, 1),
    ...steps(-25, -14.9, -1, 0),
    // South west room, with steps along its south wall.
    crate(-24, 5), crate(-22, 10), low(-25, 13.8, 0.35, 1.6),
    ...steps(-17, 14.8, -1, 0),
    // North east room: lanes of low walls, and steps up to a perch along the north wall.
    crate(20, -8.5), crate(24.5, -5), low(21, -12.5, 2, 0.35), low(17.6, -4.2, 0.35, 0.9),
    ...steps(24.6, -14.9, 1, 0),
    // South east room.
    crate(22, 5), crate(19.5, 12), low(25, 8, 0.35, 2), low(17.5, 2, 0.35, 1.2),
    ...steps(27.6, 14.8, -1, 0),
  ],
};

const MAPS = [YARD_MAP, DEPOT_MAP];

// ── The current map ──

let MAP = null;
let BLOCKS = [];
let GATES = [];
let HALF_X = 0;
let HALF_Z = 0;
let SHOP_Z = 0; // The shop stands along the south wall.
let routeCache = new Map();

function loadMap(map) {
  MAP = map;
  BLOCKS = map.blocks;
  HALF_X = map.halfX;
  HALF_Z = map.halfZ;
  SHOP_Z = HALF_Z;
  GATES = map.gates;
  // `wall` is how far from the centre the wall stands, along the way out.
  for (const gate of GATES) gate.wall = gate.out[0] ? HALF_X : HALF_Z;
  routeCache = new Map();
}

// Where someone stands along the wall a gate is in.
const alongOf = ({ out }, p) => (out[0] ? p.z : p.x);

// The point `depth` from the centre towards a gate, at `along` the wall.
const gatePoint = ({ out: [ox, oz] }, depth, along) => ({ x: ox ? ox * depth : along, z: oz ? oz * depth : along });

// Whether the straight line between someone inside and someone outside a gate goes through the
// opening, not the wall beside it.
function throughGate(inside, outside, gate) {
  const { out: [ox, oz], wall, at } = gate;
  const depth = (p) => p.x * ox + p.z * oz;
  if (depth(outside) <= wall) return true;
  const t = (wall - depth(inside)) / (depth(outside) - depth(inside));
  const along = alongOf(gate, inside) + (alongOf(gate, outside) - alongOf(gate, inside)) * t;
  return Math.abs(along - at) < GATE_HALF;
}

// Whether a circle at p is within `radius` of a block's footprint.
function reaches(p, b, radius) {
  const dx = Math.max(Math.abs(p.x - b.x) - b.hx, 0);
  const dz = Math.max(Math.abs(p.z - b.z) - b.hz, 0);
  return dx * dx + dz * dz < radius * radius;
}

// Moves a circle on the ground out of the blocks and keeps it inside the walls. Only blocks that
// the circle's body (from `low` up to `high`) is level with count: that's how someone on top of a
// block, or under one that hangs, gets by.
function collide(p, radius, low = 0, high = Infinity) {
  for (const b of BLOCKS) {
    if (b.h <= low + 0.02 || b.y0 >= high - 0.02) continue;
    const nx = Math.max(b.x - b.hx, Math.min(p.x, b.x + b.hx));
    const nz = Math.max(b.z - b.hz, Math.min(p.z, b.z + b.hz));
    const dx = p.x - nx, dz = p.z - nz;
    const d = Math.hypot(dx, dz);
    if (d >= radius) continue;
    if (d > 0) {
      p.x = nx + (dx / d) * radius;
      p.z = nz + (dz / d) * radius;
    } else if (b.hx - Math.abs(p.x - b.x) < b.hz - Math.abs(p.z - b.z)) {
      p.x = b.x + (p.x < b.x ? -1 : 1) * (b.hx + radius);
    } else {
      p.z = b.z + (p.z < b.z ? -1 : 1) * (b.hz + radius);
    }
  }
  p.x = Math.max(-(HALF_X - radius), Math.min(HALF_X - radius, p.x));
  p.z = Math.max(-(HALF_Z - radius), Math.min(HALF_Z - radius, p.z));
}

// The height of what a circle at p would land on, falling from `y`: the top of the highest block
// under it that isn't above `y`, or the ground. Standing a little over the edge still counts.
function floorAt(p, radius, y) {
  let top = 0;
  for (const b of BLOCKS) {
    if (b.h > y + 0.05 || b.h <= top) continue;
    if (reaches(p, b, radius * 0.5)) top = b.h;
  }
  return top;
}

// How high the room is over a circle at p whose body starts at `y`: the underside of the lowest
// block above it, or Infinity.
function ceilingAt(p, radius, y) {
  let lowest = Infinity;
  for (const b of BLOCKS) {
    if (b.y0 <= y + 0.05 || b.y0 >= lowest) continue;
    if (reaches(p, b, radius)) lowest = b.y0;
  }
  return lowest;
}

// Where a ray from o along d enters the box from min to max: the distance, or Infinity if it misses.
function rayBox(o, d, min, max) {
  let near = 0;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    let t0 = (min[i] - o[i]) / d[i];
    let t1 = (max[i] - o[i]) / d[i];
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return Infinity;
  }
  return near;
}

// How far a shot gets before it hits the ground, a wall or a block.
function rayWorld(o, d) {
  let t = Infinity;
  for (const b of BLOCKS) t = Math.min(t, rayBox(o, d, [b.x - b.hx, b.y0, b.z - b.hz], [b.x + b.hx, b.h, b.z + b.hz]));
  if (d[1] < 0) t = Math.min(t, -o[1] / d[1]);
  // i is the axis a wall faces along, j the one it runs along.
  for (const [i, j] of [[0, 2], [2, 0]]) {
    if (Math.abs(d[i]) < 1e-9) continue;
    const side = Math.sign(d[i]);
    const wall = (side * (i ? HALF_Z : HALF_X) - o[i]) / d[i];
    const along = o[j] + d[j] * wall;
    if (wall < 0 || Math.abs(along) > (j ? HALF_Z : HALF_X) + 0.6 || o[1] + d[1] * wall > WALL_HEIGHT) continue;
    const open = GATES.some((g) => g.out[i / 2] === side && Math.abs(along - g.at) < GATE_HALF);
    if (!open) t = Math.min(t, wall);
  }
  return t;
}

// Whether the segment a to c, on the ground, enters the box (grown by `grow` all round) of block b.
function walkHits(a, c, b, grow) {
  const dx = c.x - a.x, dz = c.z - a.z;
  const x0 = b.x - b.hx - grow, x1 = b.x + b.hx + grow, z0 = b.z - b.hz - grow, z1 = b.z + b.hz + grow;
  let near = 0;
  let far = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (a.x < x0 || a.x > x1) return false;
  } else {
    let t0 = (x0 - a.x) / dx, t1 = (x1 - a.x) / dx;
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (a.z < z0 || a.z > z1) return false;
  } else {
    let t0 = (z0 - a.z) / dz, t1 = (z1 - a.z) / dz;
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return false;
  }
  return near < 1;
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const within = (p, b, grow) => Math.abs(p.x - b.x) < b.hx + grow && Math.abs(p.z - b.z) < b.hz + grow;

// Whether there's a straight walk from a to c, keeping `margin` off the blocks. Someone pressed
// closer to a block than that (round a corner, say) is looked for with no margin, or they
// couldn't be seen from anywhere; collide() takes care of the rest.
const openWalk = (a, c, margin) => !BLOCKS.some((b) => walkHits(a, c, b, within(a, b, margin) || within(c, b, margin) ? 0 : margin));

// Whether there's nothing solid between a and c. A block that either stands on or under (the
// footprint holds them) doesn't count: someone on a crate can still be hit from the ground.
const lineClear = (a, c) => !BLOCKS.some((b) => !within(a, b, 0) && !within(c, b, 0) && walkHits(a, c, b, 0));

// For one size of robot: spots just off every block's corners, the places to turn on a way round
// them, and which of those can be walked between. The margin is a little less than its width.
function routesFor(margin) {
  const cached = routeCache.get(margin);
  if (cached) return cached;
  const off = margin + 0.2;
  const corners = BLOCKS.flatMap((b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: b.x + sx * (b.hx + off), z: b.z + sz * (b.hz + off) })))
    // Not outside the walls, nor squeezed in against another block.
    .filter((c) => Math.abs(c.x) < HALF_X - margin - 0.05 && Math.abs(c.z) < HALF_Z - margin - 0.05 && !BLOCKS.some((b) => within(c, b, margin)));
  const links = corners.map(() => corners.map(() => false));
  for (let i = 0; i < corners.length; i++) {
    for (let j = i + 1; j < corners.length; j++) links[i][j] = links[j][i] = openWalk(corners[i], corners[j], margin);
  }
  const routes = { margin, corners, links, field: null };
  routeCache.set(margin, routes);
  return routes;
}

// Someone standing on a block or under one that hangs is inside its footprint, where no robot
// can go: the spot beside it that's nearest them (and then nearest `from`) is what's walked to.
// It's close enough to the block that collide() presses the robot against it, within its reach.
function standOff(from, to, margin) {
  const b = BLOCKS.find((o) => within(to, o, 0));
  if (!b) return to;
  const e = margin * 0.8;
  const spots = [{ x: b.x - b.hx - e, z: to.z }, { x: b.x + b.hx + e, z: to.z }, { x: to.x, z: b.z - b.hz - e }, { x: to.x, z: b.z + b.hz + e }]
    .filter((p) => Math.abs(p.x) < HALF_X - margin && Math.abs(p.z) < HALF_Z - margin && !BLOCKS.some((o) => within(p, o, margin * 0.5)));
  if (!spots.length) return to;
  const cost = (p) => gap(p, to) * 10 + gap(p, from);
  return spots.reduce((best, p) => (cost(p) < cost(best) ? p : best));
}

// How far each corner is from the target, going by other corners where needed (Dijkstra).
// Kept while the target stays put, as every robot of a size asks about the same one.
function fieldTo(routes, to) {
  const { margin, corners, links, field } = routes;
  if (field && field.x === to.x && field.z === to.z) return field.left;
  const left = corners.map((c) => (openWalk(c, to, margin) ? gap(c, to) : Infinity));
  const done = new Set();
  while (done.size < corners.length) {
    let near = -1;
    left.forEach((d, i) => {
      if (!done.has(i) && (near < 0 || d < left[near])) near = i;
    });
    if (left[near] === Infinity) break;
    done.add(near);
    corners.forEach((c, i) => {
      if (links[near][i]) left[i] = Math.min(left[i], left[near] + gap(corners[near], c));
    });
  }
  routes.field = { x: to.x, z: to.z, left };
  return left;
}

// Where to head for next on the way from `from` to `to`: straight there, or to the corner that
// starts the shortest way round the blocks. `memo` (a robot) keeps its corner for a moment, so
// the search isn't redone every step.
function wayTo(from, to, margin = 0.35, memo = null) {
  const routes = routesFor(margin);
  to = standOff(from, to, margin);
  if (openWalk(from, to, margin)) {
    if (memo) memo.corner = null;
    return to;
  }
  if (memo?.corner && memo.think > 0 && gap(from, memo.corner) > 0.15 && openWalk(from, memo.corner, margin)) return memo.corner;
  const left = fieldTo(routes, to);
  let best = to;
  let cost = Infinity;
  routes.corners.forEach((c, i) => {
    // A corner already reached is no place to head for.
    const d = gap(from, c);
    if (d < 0.15 || d + left[i] >= cost || !openWalk(from, c, margin)) return;
    best = c;
    cost = d + left[i];
  });
  if (memo) {
    memo.corner = best === to ? null : best;
    memo.think = 0.15;
  }
  return best;
}

loadMap(YARD_MAP);
