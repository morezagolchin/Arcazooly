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

// Where robots come in, just inside the walls.
const ENTRIES = [-12, 0, 12].flatMap((t) => [
  { x: t, z: -YARD + 1 },
  { x: t, z: YARD - 1 },
  { x: -YARD + 1, z: t },
  { x: YARD - 1, z: t },
]);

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
  for (const i of [0, 2]) {
    if (Math.abs(d[i]) < 1e-9) continue;
    const wall = (Math.sign(d[i]) * YARD - o[i]) / d[i];
    if (o[1] + d[1] * wall <= WALL_HEIGHT) t = Math.min(t, wall);
  }
  return t;
}

// Whether the straight walk from a to c runs into block b, grown by `grow` all round.
function walkHits(a, c, b, grow) {
  return rayBox([a.x, 0, a.z], [c.x - a.x, 0, c.z - a.z], [b.x - b.hx - grow, -1, b.z - b.hz - grow], [b.x + b.hx + grow, 1, b.z + b.hz + grow]) < 1;
}

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Spots just off every block's corners: the places to turn on a way round them.
const CORNERS = BLOCKS.flatMap((b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ x: b.x + sx * (b.hx + 0.55), z: b.z + sz * (b.hz + 0.55) })));

const within = (p, b, grow) => Math.abs(p.x - b.x) < b.hx + grow && Math.abs(p.z - b.z) < b.hz + grow;

// Whether there's a straight walk from a to c, keeping a little less than a robot's width off the
// blocks. Someone pressed closer to a block than that (round a corner, say) is looked for with no
// margin, or they couldn't be seen from anywhere; collide() takes care of the rest.
const openWalk = (a, c) => !BLOCKS.some((b) => walkHits(a, c, b, within(a, b, 0.35) || within(c, b, 0.35) ? 0 : 0.35));

// Which corners can be walked between, worked out once.
const LINKS = CORNERS.map((a) => CORNERS.map((c) => a !== c && openWalk(a, c)));

// Where to head for next on the way from `from` to `to`: straight there, or to the corner that
// starts the shortest way round the blocks.
function wayTo(from, to) {
  if (openWalk(from, to)) return to;
  // How far each corner is from the target, going by other corners where needed (Dijkstra).
  const left = CORNERS.map((c) => (openWalk(c, to) ? gap(c, to) : Infinity));
  const done = new Set();
  while (done.size < CORNERS.length) {
    let near = -1;
    left.forEach((d, i) => {
      if (!done.has(i) && (near < 0 || d < left[near])) near = i;
    });
    done.add(near);
    CORNERS.forEach((c, i) => {
      if (LINKS[near][i]) left[i] = Math.min(left[i], left[near] + gap(CORNERS[near], c));
    });
  }
  let best = to;
  let cost = Infinity;
  CORNERS.forEach((c, i) => {
    // A corner already reached is no place to head for.
    const d = gap(from, c);
    if (d < 0.15 || d + left[i] >= cost || !openWalk(from, c)) return;
    best = c;
    cost = d + left[i];
  });
  return best;
}
