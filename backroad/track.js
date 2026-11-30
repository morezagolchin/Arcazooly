// Backroad track builder: turns a track data file into the road, scenery and ground.
// Pure functions with no DOM or GL, so node can load this file for tests.
// Heading h is in radians. Forward is (sin h, -cos h) in (x, z), right is (cos h, sin h),
// and a right turn increases h. The start gate (s = 0) is at the origin, and the road runs towards -z.

const ROAD_STEP = 1; // Metres between centre-line samples.
const LEAD_IN = 60; // Extra straight before the start gate, so the camera has road behind the car.
const RUN_OUT = 250; // Extra straight after the finish, for braking.
const TURN_SIZES = { gentle: 200, medium: 80, sharp: 30, hairpin: 14 };
const CLEARANCE = 60; // The road may not come this close to itself.
const SOLID_GAP = 3; // Trees and rocks stay at least this far from the road edge…
const SOFT_GAP = 0.5; // …and bushes this far.
const SHOULDER = 12; // How far past the edge the grass is still drivable.
const SCENERY_TYPES = ['pine', 'tree', 'rock', 'bush', 'sign'];
const ITEM_RADIUS = { pine: 1.0, tree: 0.5, rock: 1.0, bush: 0.9, sign: 0, chevron: 0 };
const ROAD_CELL = 25; // Cell size of the road-sample hash.
const ITEM_CELL = 10; // Cell size of the item grid.
const TERRAIN_CELL = 10; // Cell size of the ground height grid.

function clampNumber(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

function smoothstep(a, b, x) {
  const t = clampNumber((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// A repeatable random number in [0, 1) for each grid point (the same as Glider's hash).
function hashCell(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// mulberry32: a small seeded random generator, so scatter is the same every run.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trackIndex(track, s) {
  return clampNumber(Math.round(s + LEAD_IN), 0, track.N - 1);
}

function buildTrack(def) {
  const warnings = [];
  const warn = (message) => {
    warnings.push(message);
    console.warn(`Backroad track "${def.id}": ${message}`);
  };
  const width = def.width ?? 8;
  const halfWidth = width / 2;

  // ── Centre line ──
  // Each piece has a closed-form pose, so there's no drift however long the road is.
  const list = [{ straight: LEAD_IN }, ...def.road, { straight: RUN_OUT }];
  const pieces = [];
  let x = 0, z = LEAD_IN, h = 0, start = -LEAD_IN;
  list.forEach((p, index) => {
    const user = index > 0 && index < list.length - 1;
    let len, k, R = 0;
    if (p.straight != null) {
      len = p.straight;
      k = 0;
      if (user && !(len > 0)) warn(`piece ${index}: straight needs a length above 0`);
    } else if (p.turn === 'left' || p.turn === 'right') {
      R = p.radius ?? TURN_SIZES[p.size];
      if (!(R > 0)) {
        warn(`piece ${index}: unknown turn size "${p.size}"`);
        R = TURN_SIZES.medium;
      }
      if (!(p.angle > 0 && p.angle <= 270)) warn(`piece ${index}: turn angle ${p.angle} is outside 1 to 270 degrees`);
      if (R < halfWidth + 6) warn(`piece ${index}: radius ${R} m is too tight for a ${width} m road`);
      len = R * (p.angle * Math.PI) / 180;
      k = (p.turn === 'right' ? 1 : -1) / R;
    } else {
      warn(`piece ${index}: needs "straight" or a left/right "turn"`);
      len = 0;
      k = 0;
    }
    const x0 = x, z0 = z, h0 = h;
    const signedR = k ? 1 / k : 0;
    const pose = (t) => {
      if (!k) return [x0 + Math.sin(h0) * t, z0 - Math.cos(h0) * t, h0];
      const h1 = h0 + t * k;
      const cx = x0 + Math.cos(h0) * signedR, cz = z0 + Math.sin(h0) * signedR;
      return [cx - Math.cos(h1) * signedR, cz - Math.sin(h1) * signedR, h1];
    };
    pieces.push({ start, len, k, R: Math.abs(signedR), angle: p.angle || 0, pose, user });
    start += len;
    [x, z, h] = pose(len);
  });
  const total = start;
  const length = total - RUN_OUT;
  const N = Math.floor((total + LEAD_IN) / ROAD_STEP) + 1;
  const xs = new Float64Array(N), zs = new Float64Array(N), hs = new Float64Array(N);
  const ks = new Float64Array(N), ss = new Float64Array(N);
  let pi = 0;
  for (let i = 0; i < N; i++) {
    const s = -LEAD_IN + i * ROAD_STEP;
    while (pi < pieces.length - 1 && s >= pieces[pi].start + pieces[pi].len) pi++;
    const [px, pz, ph] = pieces[pi].pose(s - pieces[pi].start);
    xs[i] = px; zs[i] = pz; hs[i] = ph; ks[i] = pieces[pi].k; ss[i] = s;
  }

  // ── Validation: the road crossing or running close to itself ──
  // Two points closer than CLEARANCE are fine if they're close along the road too
  // (a hairpin's two legs), and flagged if the road really returns.
  for (let i = 0; i < N; i += 4) {
    for (let j = i + 4; j < N; j += 4) {
      const d = Math.hypot(xs[i] - xs[j], zs[i] - zs[j]);
      if (d < CLEARANCE && ss[j] - ss[i] > 3 * d + CLEARANCE) {
        warn(`the road comes within ${d.toFixed(0)} m of itself at ${ss[i].toFixed(0)} m and ${ss[j].toFixed(0)} m`);
        j += 40;
      }
    }
  }

  // ── Checkpoints and gates ──
  let checkpoints = def.checkpoints;
  if (!checkpoints) checkpoints = [1, 2, 3].map((n) => Math.round((length * n) / 4));
  checkpoints.forEach((s, n) => {
    if (!(s > 0 && s < length)) warn(`checkpoint ${n + 1} at ${s} m is outside the road`);
    if (n > 0 && !(s > checkpoints[n - 1])) warn(`checkpoint ${n + 1} at ${s} m is not after the one before`);
  });
  const gates = [{ s: 0, kind: 'start' }, ...checkpoints.map((s) => ({ s, kind: 'cp' })), { s: length, kind: 'finish' }];

  // ── Road hash: samples by 25 m cell, to find the distance to the road ──
  const roadHash = new Map();
  for (let i = 0; i < N; i++) {
    const key = `${Math.floor(xs[i] / ROAD_CELL)},${Math.floor(zs[i] / ROAD_CELL)}`;
    if (!roadHash.has(key)) roadHash.set(key, []);
    roadHash.get(key).push(i);
  }
  const track = {
    def, name: def.name, halfWidth, length, N, xs, zs, hs, ks, ss, pieces, checkpoints, gates, roadHash,
    items: [], itemGrid: new Map(), itemCell: ITEM_CELL, warnings, groundGrid: null, profiles: null,
  };

  // ── Scenery ──
  const solidTypes = { pine: true, tree: true, rock: true };
  const sceneryGrid = new Map(); // Every item, to keep scatter from overlapping.
  const addItem = (item) => {
    track.items.push(item);
    const key = `${Math.floor(item.x / ITEM_CELL)},${Math.floor(item.z / ITEM_CELL)}`;
    if (!sceneryGrid.has(key)) sceneryGrid.set(key, []);
    sceneryGrid.get(key).push(item);
    if (item.solid || item.type === 'bush') {
      if (!track.itemGrid.has(key)) track.itemGrid.set(key, []);
      track.itemGrid.get(key).push(item);
    }
  };
  const isFree = (px, pz, r) => {
    const cx = Math.floor(px / ITEM_CELL), cz = Math.floor(pz / ITEM_CELL);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const it of sceneryGrid.get(`${cx + a},${cz + b}`) || []) {
          if (Math.hypot(it.x - px, it.z - pz) < it.radius + r + 0.5) return false;
        }
      }
    }
    return true;
  };
  const pose = (s, side, off) => {
    const i = trackIndex(track, s);
    const lat = (side === 'left' ? -1 : 1) * (halfWidth + off);
    return { x: xs[i] + Math.cos(hs[i]) * lat, z: zs[i] + Math.sin(hs[i]) * lat, h: hs[i] };
  };

  // Placed items first.
  const placedRnd = seededRandom((def.seed ?? 1) + 99991);
  for (const p of def.scenery || []) {
    if (!SCENERY_TYPES.includes(p.type)) { warn(`unknown scenery type "${p.type}"`); continue; }
    if (!(p.at >= -LEAD_IN && p.at <= length + RUN_OUT)) { warn(`${p.type} at ${p.at} m is outside the road`); continue; }
    if (p.side !== 'left' && p.side !== 'right') { warn(`${p.type} at ${p.at} m needs a side, left or right`); continue; }
    let off = p.offset ?? 4;
    const solid = !!solidTypes[p.type];
    const gap = solid ? SOLID_GAP : SOFT_GAP;
    if (p.type !== 'sign' && off < gap) {
      warn(`${p.type} at ${p.at} m is ${off} m from the edge: moved out to ${gap} m`);
      off = gap;
    }
    const q = pose(p.at, p.side, off);
    if (p.type !== 'sign' && roadDistance(track, q.x, q.z) - halfWidth < gap - 0.01) {
      warn(`${p.type} at ${p.at} m is too close to another part of the road`);
    }
    const scale = p.scale ?? 1;
    const rot = ((p.rotation ?? 0) * Math.PI) / 180;
    addItem({
      type: p.type, x: q.x, z: q.z, s: p.at, scale,
      yaw: p.type === 'sign' ? -q.h + rot : rot,
      radius: ITEM_RADIUS[p.type] * scale, solid, variant: Math.floor(placedRnd() * 3),
    });
  }

  // Scatter: each rule has its own generator, and each draw takes the same number of
  // numbers whether or not the item is kept, so editing one rule never reshuffles another.
  (def.scatter || []).forEach((rule, ri) => {
    if (!SCENERY_TYPES.includes(rule.type) || rule.type === 'sign') { warn(`scatter rule ${ri + 1}: unknown type "${rule.type}"`); return; }
    if (!Array.isArray(rule.offset) || !(rule.density >= 0)) { warn(`scatter rule ${ri + 1}: needs an offset range and a density`); return; }
    const rnd = seededRandom(def.seed + ri * 7919);
    const sides = rule.side === 'both' ? ['left', 'right'] : [rule.side];
    const from = Math.max(-LEAD_IN, rule.from), to = Math.min(length + RUN_OUT, rule.to);
    const solid = !!solidTypes[rule.type];
    const gap = solid ? SOLID_GAP : SOFT_GAP;
    for (const side of sides) {
      const n = Math.round(((to - from) / 100) * rule.density);
      for (let c = 0; c < n; c++) {
        const s = from + (to - from) * rnd();
        const off = rule.offset[0] + (rule.offset[1] - rule.offset[0]) * rnd();
        const scale = 0.8 + 0.45 * rnd();
        const rotation = rnd() * 360;
        const variant = Math.floor(rnd() * 3);
        const q = pose(s, side, off);
        const radius = ITEM_RADIUS[rule.type] * scale;
        if (roadDistance(track, q.x, q.z) - halfWidth < gap) continue;
        if (!isFree(q.x, q.z, radius)) continue;
        if (off < 8 && gates.some((g) => Math.abs(g.s - s) < 8)) continue;
        addItem({ type: rule.type, x: q.x, z: q.z, s, scale, yaw: (rotation * Math.PI) / 180, radius, solid, variant });
      }
    }
  });

  // Chevron signs on the outside of every bend tighter than 40 m, so it can be seen coming.
  for (const p of pieces) {
    if (!p.user || !p.k || p.R >= 40) continue;
    const count = clampNumber(Math.round(p.angle / 25) + 1, 3, 8);
    for (let c = 0; c < count; c++) {
      const s = p.start + p.len * (0.1 + (0.8 * c) / (count - 1));
      const q = pose(s, p.k > 0 ? 'left' : 'right', 1.5);
      track.items.push({
        type: 'chevron', x: q.x, z: q.z, s, scale: 1, yaw: -q.h, radius: 0, solid: false, variant: 0, dir: p.k > 0 ? 1 : -1,
      });
    }
  }

  // ── Ground: heights on a 10 m grid. Flat near the road, rolling hills further out ──
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) {
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
    minZ = Math.min(minZ, zs[i]); maxZ = Math.max(maxZ, zs[i]);
  }
  const x0 = Math.floor((minX - 260) / TERRAIN_CELL) * TERRAIN_CELL;
  const z0 = Math.floor((minZ - 260) / TERRAIN_CELL) * TERRAIN_CELL;
  const nx = Math.ceil((maxX + 260 - x0) / TERRAIN_CELL) + 1;
  const nz = Math.ceil((maxZ + 260 - z0) / TERRAIN_CELL) + 1;
  const dist = new Float32Array(nx * nz).fill(1e9);
  const reach = Math.ceil(300 / TERRAIN_CELL);
  for (let i = 0; i < N; i += 3) {
    const cx = Math.round((xs[i] - x0) / TERRAIN_CELL), cz = Math.round((zs[i] - z0) / TERRAIN_CELL);
    for (let iz = Math.max(0, cz - reach); iz <= Math.min(nz - 1, cz + reach); iz++) {
      for (let ix = Math.max(0, cx - reach); ix <= Math.min(nx - 1, cx + reach); ix++) {
        const d = Math.hypot(x0 + ix * TERRAIN_CELL - xs[i], z0 + iz * TERRAIN_CELL - zs[i]);
        if (d < dist[iz * nx + ix]) dist[iz * nx + ix] = d;
      }
    }
  }
  const noise = (px, pz) => { // Value noise on a 60 m lattice.
    const gx = px / 60, gz = pz / 60;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const fx = smoothstep(0, 1, gx - ix), fz = smoothstep(0, 1, gz - iz);
    const a = hashCell(ix, iz, 11), b = hashCell(ix + 1, iz, 11), c = hashCell(ix, iz + 1, 11), d = hashCell(ix + 1, iz + 1, 11);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  };
  const height = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const d = Math.min(dist[iz * nx + ix], 300);
      const t = smoothstep(18, 70, d);
      height[iz * nx + ix] = t * (5 + 9 * noise(x0 + ix * TERRAIN_CELL, z0 + iz * TERRAIN_CELL))
        + Math.max(0, d - 70) * 0.18 + (d > 18 ? (hashCell(ix, iz, 3) - 0.5) * 0.8 : 0);
    }
  }
  track.groundGrid = { x0, z0, nx, nz, cell: TERRAIN_CELL, dist, height };

  // Items stand on the ground (the road and its shoulder are flat, so only the hills matter).
  for (const it of track.items) it.y = groundY(track, it.x, it.z) - 0.25;

  return track;
}

// The distance from a point to the nearest road sample (Infinity if none is within a cell).
function roadDistance(track, x, z) {
  const cx = Math.floor(x / ROAD_CELL), cz = Math.floor(z / ROAD_CELL);
  let best = Infinity;
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      for (const i of track.roadHash.get(`${cx + a},${cz + b}`) || []) {
        best = Math.min(best, Math.hypot(track.xs[i] - x, track.zs[i] - z));
      }
    }
  }
  return best;
}

// Ground height at a point, from the grid (bilinear).
function groundY(track, x, z) {
  const g = track.groundGrid;
  const fx = clampNumber((x - g.x0) / g.cell, 0, g.nx - 1.001);
  const fz = clampNumber((z - g.z0) / g.cell, 0, g.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const at = (a, b) => g.height[(iz + b) * g.nx + ix + a];
  return at(0, 0) * (1 - tx) * (1 - tz) + at(1, 0) * tx * (1 - tz) + at(0, 1) * (1 - tx) * tz + at(1, 1) * tx * tz;
}

// Where a point is relative to the road, searching samples near `hint` (the last answer).
// Returns the sample index, distance along the road s, sideways offset d (+ is right),
// the road heading there, and offEdge: how far outside the asphalt (0 on the road).
function trackNearest(track, x, z, hint, back = 30, ahead = 60) {
  let best = clampNumber(hint, 0, track.N - 1), bd = Infinity;
  for (let i = Math.max(0, hint - back); i <= Math.min(track.N - 1, hint + ahead); i++) {
    const d = (track.xs[i] - x) ** 2 + (track.zs[i] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  const h = track.hs[best];
  const dx = x - track.xs[best], dz = z - track.zs[best];
  const along = dx * Math.sin(h) - dz * Math.cos(h);
  const d = dx * Math.cos(h) + dz * Math.sin(h);
  const beyond = best === 0 && along < 0 ? -along : best === track.N - 1 && along > 0 ? along : 0;
  return {
    i: best,
    s: track.ss[best] + clampNumber(along, -0.5, 0.5),
    d,
    h,
    offEdge: Math.hypot(Math.max(0, Math.abs(d) - track.halfWidth), beyond),
  };
}

if (typeof module !== 'undefined') {
  module.exports = { buildTrack, trackNearest, trackIndex, roadDistance, groundY, seededRandom, smoothstep, LEAD_IN, RUN_OUT, SHOULDER };
}
