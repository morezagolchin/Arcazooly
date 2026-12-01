// Holdout: the yard, what's solid in it, and the geometry of walking and shooting there.
// x is left–right, y is up, z is front–back. The yard is a square centred on the origin.

const YARD = 18; // The walls stand this far from the centre.
const WALL_HEIGHT = 3;

// Crates and low walls: centre, half sizes and height. Gaps between them are wide enough to walk through.
const BLOCKS = [
  { x: -8, z: -7, hx: 1.2, hz: 1.2, h: 2.4, kind: 'crate' },
  { x: 8, z: -8, hx: 3, hz: 0.5, h: 1.3, kind: 'wall' },
  { x: 0, z: -3.5, hx: 1, hz: 1, h: 2, kind: 'crate' },
  { x: -9, z: 4, hx: 0.5, hz: 3, h: 1.3, kind: 'wall' },
  { x: 9, z: 3, hx: 1.2, hz: 1.2, h: 2.4, kind: 'crate' },
  { x: -2, z: 9, hx: 3, hz: 0.5, h: 1.3, kind: 'wall' },
  { x: 6.5, z: 10, hx: 0.8, hz: 0.8, h: 1.6, kind: 'crate' },
];

// Openings in the north, east and west walls, where robots come in. `out` points out of the yard
// as [x, z]. A barrier across each keeps the player in; robots and bullets pass.
const GATES = [{ out: [0, -1] }, { out: [1, 0] }, { out: [-1, 0] }];
const GATE_HALF = 1.7; // Half an opening's width.
const GATE_DEPTH = 5; // How far outside the wall robots appear.

// The point `depth` from the centre towards a gate, `across` to one side of its middle.
const gatePoint = ({ out: [ox, oz] }, depth, across) => ({ x: ox * depth - oz * across, z: oz * depth + ox * across });

// Whether the straight line between someone in the yard and someone outside a gate goes through
// the opening, not the wall beside it.
function throughGate(inside, outside, { out: [ox, oz] }) {
  const depth = (p) => p.x * ox + p.z * oz;
  const across = (p) => p.z * ox - p.x * oz;
  if (depth(outside) <= YARD) return true;
  const t = (YARD - depth(inside)) / (depth(outside) - depth(inside));
  return Math.abs(across(inside) + (across(outside) - across(inside)) * t) < GATE_HALF;
}

// Moves a circle on the ground out of the blocks and keeps it inside the walls.
function collide(p, radius) {
  for (const b of BLOCKS) {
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
  const edge = YARD - radius;
  p.x = Math.max(-edge, Math.min(edge, p.x));
  p.z = Math.max(-edge, Math.min(edge, p.z));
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
  for (const b of BLOCKS) t = Math.min(t, rayBox(o, d, [b.x - b.hx, 0, b.z - b.hz], [b.x + b.hx, b.h, b.z + b.hz]));
  if (d[1] < 0) t = Math.min(t, -o[1] / d[1]);
  // i is the axis a wall faces along, j the one it runs along.
  for (const [i, j] of [[0, 2], [2, 0]]) {
    if (Math.abs(d[i]) < 1e-9) continue;
    const side = Math.sign(d[i]);
    const wall = (side * YARD - o[i]) / d[i];
    const along = o[j] + d[j] * wall;
    if (wall < 0 || Math.abs(along) > YARD + 0.6 || o[1] + d[1] * wall > WALL_HEIGHT) continue;
    const open = Math.abs(along) < GATE_HALF && GATES.some((g) => g.out[i / 2] === side);
    if (!open) t = Math.min(t, wall);
  }
  return t;
}

// Whether the straight walk from a to c runs into block b, grown by `grow` all round.
function walkHits(a, c, b, grow) {
  return rayBox([a.x, 0, a.z], [c.x - a.x, 0, c.z - a.z], [b.x - b.hx - grow, -1, b.z - b.hz - grow], [b.x + b.hx + grow, 1, b.z + b.hz + grow]) < 1;
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const within = (p, b, grow) => Math.abs(p.x - b.x) < b.hx + grow && Math.abs(p.z - b.z) < b.hz + grow;

// Whether there's a straight walk from a to c, keeping `margin` off the blocks. Someone pressed
// closer to a block than that (round a corner, say) is looked for with no margin, or they
// couldn't be seen from anywhere; collide() takes care of the rest.
const openWalk = (a, c, margin) => !BLOCKS.some((b) => walkHits(a, c, b, within(a, b, margin) || within(c, b, margin) ? 0 : margin));

// For one size of robot: spots just off every block's corners, the places to turn on a way round
// them, and which of those can be walked between. The margin is a little less than its width.
function routes(margin) {
  const off = margin + 0.2;
  const corners = BLOCKS.flatMap((b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: b.x + sx * (b.hx + off), z: b.z + sz * (b.hz + off) })));
  const links = corners.map((a) => corners.map((c) => a !== c && openWalk(a, c, margin)));
  return { margin, corners, links };
}

const ROUTES = routes(0.35);
const BIG_ROUTES = routes(0.7);

// Where to head for next on the way from `from` to `to`: straight there, or to the corner that
// starts the shortest way round the blocks.
function wayTo(from, to, { margin, corners, links } = ROUTES) {
  if (openWalk(from, to, margin)) return to;
  // How far each corner is from the target, going by other corners where needed (Dijkstra).
  const left = corners.map((c) => (openWalk(c, to, margin) ? gap(c, to) : Infinity));
  const done = new Set();
  while (done.size < corners.length) {
    let near = -1;
    left.forEach((d, i) => {
      if (!done.has(i) && (near < 0 || d < left[near])) near = i;
    });
    done.add(near);
    corners.forEach((c, i) => {
      if (links[near][i]) left[i] = Math.min(left[i], left[near] + gap(corners[near], c));
    });
  }
  let best = to;
  let cost = Infinity;
  corners.forEach((c, i) => {
    // A corner already reached is no place to head for.
    const d = gap(from, c);
    if (d < 0.15 || d + left[i] >= cost || !openWalk(from, c, margin)) return;
    best = c;
    cost = d + left[i];
  });
  return best;
}
