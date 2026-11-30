// Backroad track builder: turns a track data file into the road, scenery and ground.
// Pure functions with no DOM or GL, so node can load this file for tests.
// Heading h is in radians. Forward is (sin h, -cos h) in (x, z), right is (cos h, sin h),
// and a right turn increases h. The start gate (s = 0) is at the origin, and the road runs towards -z.
// Height y is up. A track with no `grade` on any piece is flat (y = 0 everywhere) and is built
// exactly as before; a track with grades also gets heights, bridges, walls and mountain ground.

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

// ── Hills (only used by tracks with grades) ──
const MAX_GRADE = 0.1; // 10 %.
const EASE = 30; // Grades blend over 2·EASE + 1 samples (61 m), so crests and dips are smooth.
const MIN_VERTICAL_RADIUS = 300; // Crests and dips gentler than this, so the car never takes off.
const BAND = 18.75; // Nothing rises within this distance of the centre line (a 10 m cell's diagonal past the verge).
const SINK = 0.1; // Ground beside the road sits this far below the road surface.
const HILL_REACH = 100; // Road samples further than this don't shape the ground.
const DECK_HALF = 38; // A bridge (deck and stone body) runs this far either side of the crossing.
const DECK_THICK = 1; // Road surface to the underside of the arch crown.
const ARCH_HALF = 8; // Half the arch opening, along the upper road.
const ARCH_RISE = 6; // The arch is half an ellipse this tall.
const MIN_CLEAR = 7; // Headroom over the lower road, at its edges.
const PIER_GAP = 3; // The arch's sides stand this far from the lower road's edge.
const BRIDGE_ZONE = 60; // Near a bridge, the two roads may pass close (one above the other).
const LEG_GAP = 40; // Stacked switchback legs at least this far apart…
const STACK_DY = 4; // …and at least this far apart in height.
const WALL_OFFSET = 1.5; // Default gap from the road edge to a stone wall.
const WALL_THICK = 0.5;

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

// Smooth value noise in [0, 1) on a `size`-metre lattice.
function valueNoise(px, pz, size, seed) {
  const gx = px / size, gz = pz / size;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = smoothstep(0, 1, gx - ix), fz = smoothstep(0, 1, gz - iz);
  const a = hashCell(ix, iz, seed), b = hashCell(ix + 1, iz, seed), c = hashCell(ix, iz + 1, seed), d = hashCell(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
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
  const hilly = def.road.some((p) => p.grade);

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
    if (user && p.grade != null && !(Math.abs(p.grade) <= MAX_GRADE * 100)) warn(`piece ${index}: grade ${p.grade} % is steeper than ${MAX_GRADE * 100} %`);
    const x0 = x, z0 = z, h0 = h;
    const signedR = k ? 1 / k : 0;
    const pose = (t) => {
      if (!k) return [x0 + Math.sin(h0) * t, z0 - Math.cos(h0) * t, h0];
      const h1 = h0 + t * k;
      const cx = x0 + Math.cos(h0) * signedR, cz = z0 + Math.sin(h0) * signedR;
      return [cx - Math.cos(h1) * signedR, cz - Math.sin(h1) * signedR, h1];
    };
    pieces.push({ start, len, k, R: Math.abs(signedR), angle: p.angle || 0, pose, user, grade: user ? (p.grade || 0) / 100 : 0 });
    start += len;
    [x, z, h] = pose(len);
  });
  const total = start;
  const length = total - RUN_OUT;
  const N = Math.floor((total + LEAD_IN) / ROAD_STEP) + 1;
  const xs = new Float64Array(N), zs = new Float64Array(N), hs = new Float64Array(N);
  const ks = new Float64Array(N), ss = new Float64Array(N);
  const ys = new Float64Array(N), gs = new Float64Array(N); // Height (m) and grade (rise per metre).
  let pi = 0;
  for (let i = 0; i < N; i++) {
    const s = -LEAD_IN + i * ROAD_STEP;
    while (pi < pieces.length - 1 && s >= pieces[pi].start + pieces[pi].len) pi++;
    const [px, pz, ph] = pieces[pi].pose(s - pieces[pi].start);
    xs[i] = px; zs[i] = pz; hs[i] = ph; ks[i] = pieces[pi].k; ss[i] = s;
  }

  // ── Heights: each piece's grade, integrated, then blended over 61 m ──
  if (hilly) {
    const raw = new Float64Array(N);
    let qi = 0;
    for (let i = 1; i < N; i++) {
      const s = -LEAD_IN + (i - 0.5) * ROAD_STEP;
      while (qi < pieces.length - 1 && s >= pieces[qi].start + pieces[qi].len) qi++;
      raw[i] = raw[i - 1] + pieces[qi].grade * ROAD_STEP;
    }
    const pre = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) pre[i + 1] = pre[i] + raw[i];
    for (let i = 0; i < N; i++) {
      const a = i - EASE, b = i + EASE; // Past either end, the end value repeats.
      let sum = pre[Math.min(N, b + 1)] - pre[Math.max(0, a)];
      if (a < 0) sum += -a * raw[0];
      if (b > N - 1) sum += (b - N + 1) * raw[N - 1];
      ys[i] = sum / (2 * EASE + 1);
    }
    const y0 = ys[LEAD_IN];
    for (let i = 0; i < N; i++) ys[i] -= y0; // The start gate is at height 0.
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1);
      gs[i] = (ys[b] - ys[a]) / ((b - a) * ROAD_STEP);
    }
    let steep = false, sharp = false;
    for (let i = 0; i + 1 < N; i++) {
      if (!steep && Math.abs(ys[i + 1] - ys[i]) > MAX_GRADE + 1e-9) { steep = true; warn(`the road is steeper than ${MAX_GRADE * 100} % at ${ss[i].toFixed(0)} m`); }
      if (!sharp && i >= 20 && i + 20 < N) {
        const curve = Math.abs(ys[i + 20] - 2 * ys[i] + ys[i - 20]) / 400;
        if (curve > 1 / MIN_VERTICAL_RADIUS) { sharp = true; warn(`the crest or dip at ${ss[i].toFixed(0)} m is too sharp`); }
      }
    }
  }

  // ── Bridges: where the road passes over itself ──
  const deck = new Uint8Array(N); // 1 on a bridge deck: the ground there belongs to the road below.
  const bridges = [];
  for (const b of def.bridges || []) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let i = Math.max(0, Math.round(b.at + LEAD_IN) - 20); i <= Math.min(N - 1, Math.round(b.at + LEAD_IN) + 20); i++) {
      for (let j = 0; j < N; j++) {
        if (Math.abs(ss[j] - ss[i]) < 100) continue;
        const d = Math.hypot(xs[i] - xs[j], zs[i] - zs[j]);
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
    }
    if (!hilly || bd > 2) { warn(`the bridge at ${b.at} m doesn't cross the road`); continue; }
    if (ys[bi] < ys[bj]) { warn(`the bridge at ${b.at} m is below the road it crosses`); continue; }
    const sinA = Math.abs(Math.sin(hs[bi] - hs[bj]));
    const edge = halfWidth / Math.max(sinA, 0.1); // Where the lower road's edges meet the arch, along the deck.
    const crown = ys[bi] - DECK_THICK;
    const archAtEdge = edge < ARCH_HALF ? crown - ARCH_RISE * (1 - Math.sqrt(1 - (edge / ARCH_HALF) ** 2)) : -Infinity;
    let low = -Infinity;
    for (let j = Math.max(0, bj - 6); j <= Math.min(N - 1, bj + 6); j++) low = Math.max(low, ys[j]);
    const clearance = archAtEdge - low;
    const gap = ARCH_HALF * sinA - halfWidth;
    if (sinA < Math.sin(Math.PI / 3)) warn(`the bridge at ${b.at} m crosses at less than 60°`);
    if (!(clearance >= MIN_CLEAR)) warn(`the bridge at ${b.at} m has ${clearance.toFixed(1)} m of headroom (needs ${MIN_CLEAR})`);
    if (gap < PIER_GAP) warn(`the bridge at ${b.at} m stands ${gap.toFixed(1)} m from the road below`);
    for (let i = 0; i < N; i++) if (Math.abs(ss[i] - ss[bi]) <= DECK_HALF) deck[i] = 1;
    bridges.push({ s: ss[bi], i: bi, under: ss[bj], j: bj, x: xs[bi], z: zs[bi], deckY: ys[bi], lowY: ys[bj], sinA, clearance, gap });
  }

  // ── Validation: the road crossing or running close to itself ──
  // Two points closer than CLEARANCE are fine if they're close along the road too
  // (a hairpin's two legs), and flagged if the road really returns. On a hill, stacked
  // switchback legs and the two roads at a bridge are fine too.
  const allowed = (i, j, d) => {
    if (!hilly) return false;
    const dy = Math.abs(ys[i] - ys[j]);
    if (dy < STACK_DY) return false;
    if (d >= LEG_GAP) return true;
    return bridges.some((b) => (Math.abs(ss[i] - b.s) <= BRIDGE_ZONE && Math.abs(ss[j] - b.under) <= BRIDGE_ZONE)
      || (Math.abs(ss[j] - b.s) <= BRIDGE_ZONE && Math.abs(ss[i] - b.under) <= BRIDGE_ZONE));
  };
  for (let i = 0; i < N; i += 4) {
    for (let j = i + 4; j < N; j += 4) {
      const d = Math.hypot(xs[i] - xs[j], zs[i] - zs[j]);
      if (d < CLEARANCE && ss[j] - ss[i] > 3 * d + CLEARANCE && !allowed(i, j, d)) {
        warn(`the road comes within ${d.toFixed(0)} m of itself at ${ss[i].toFixed(0)} m and ${ss[j].toFixed(0)} m`);
        j += 40;
      }
    }
  }
  // Downhill hairpins need a straight run-up to brake on.
  if (hilly) {
    pieces.forEach((p, n) => {
      if (!p.user || !p.k || p.R > 25 || p.angle < 150) return;
      const i0 = clampNumber(Math.round(p.start + LEAD_IN), 0, N - 1), i1 = clampNumber(Math.round(p.start + p.len + LEAD_IN), 0, N - 1);
      if (ys[i1] - ys[i0] >= -0.03 * p.len) return;
      const before = pieces[n - 1];
      if (!before || before.k || before.len < 80) warn(`the downhill hairpin at ${p.start.toFixed(0)} m needs 80 m of straight before it`);
    });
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

  // ── Walls: stone walls from the data, and the stonework of each bridge ──
  // Walls and parapets run from s `from` to `to` on one side, their inner face W m from the centre
  // line. Each also keeps its middle line in the world (`pts`, as [x, z, road height]), which is
  // what the car collides with, so the ends are solid too and never snap the car sideways.
  const walls = [];
  const beside = (i, lat) => [xs[i] + Math.cos(hs[i]) * lat, zs[i] + Math.sin(hs[i]) * lat, ys[i]];
  const addWall = (from, to, side, offset, thick, kind) => {
    const sign = side === 'left' ? -1 : 1;
    const W = halfWidth + offset;
    const i0 = clampNumber(Math.round(from + LEAD_IN), 0, N - 1), i1 = clampNumber(Math.round(to + LEAD_IN), 0, N - 1);
    const pts = [];
    for (let i = i0; i <= i1; i++) pts.push(beside(i, sign * (W + thick / 2)));
    walls.push({ from, to, side, sign, offset, W, T: thick, kind, pts });
  };
  for (const w of def.walls || []) {
    if (!(w.from < w.to) || (w.side !== 'left' && w.side !== 'right')) { warn(`a wall needs from < to and a side, left or right`); continue; }
    addWall(w.from, w.to, w.side, w.offset ?? WALL_OFFSET, WALL_THICK, 'wall');
  }
  for (const b of bridges) {
    for (const side of ['left', 'right']) {
      addWall(b.s - DECK_HALF - 6, b.s + DECK_HALF + 6, side, 0.1, WALL_THICK, 'parapet');
      // Wing walls run out from both ends of each parapet to past the drivable grass, so
      // nobody can drive alongside the deck, where the ground is far below.
      const sign = side === 'left' ? -1 : 1;
      for (const s of [b.s - DECK_HALF - 6, b.s + DECK_HALF + 6]) {
        const i = clampNumber(Math.round(s + LEAD_IN), 0, N - 1);
        const W = halfWidth + 0.1;
        walls.push({
          from: s, to: s, side, sign, offset: 0.1, W, T: WALL_THICK, kind: 'wing',
          pts: [beside(i, sign * (W + WALL_THICK / 2)), beside(i, sign * (halfWidth + SHOULDER + 1))],
        });
      }
    }
    // The stone body either side of the arch, as the road below meets it: two solid blocks.
    // a: metres along the deck from the crossing.
    for (const end of [-1, 1]) {
      const a = (end * (ARCH_HALF + DECK_HALF)) / 2;
      const h = hs[b.i];
      walls.push({
        kind: 'abutment', y: b.lowY,
        box: { x: b.x + Math.sin(h) * a, z: b.z - Math.cos(h) * a, h, halfLength: (DECK_HALF - ARCH_HALF) / 2, halfWidth: halfWidth + 0.6 },
      });
    }
  }
  const wallAt = (s, side) => walls.find((w) => w.kind === 'wall' && w.side === side && s >= w.from - 5 && s <= w.to + 5);

  const track = {
    def, name: def.name, halfWidth, length, N, xs, zs, hs, ks, ss, ys, gs, hilly, deck, bridges, walls,
    pieces, checkpoints, gates, roadHash,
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
  // On a hill: nothing near a bridge, and nothing on or just behind a wall.
  const nearBridge = (px, pz) => bridges.some((b) => Math.hypot(px - b.x, pz - b.z) < 30);
  const onWing = (px, pz, r) => walls.some((w) => w.kind === 'wing' && segmentDistance(px, pz, w.pts[0], w.pts[1]) < r + 1);
  const onWall = (s, side, off, r) => {
    const w = wallAt(s, side);
    return !!w && off < w.offset + WALL_THICK + 1 + r;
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
    if (hilly && (nearBridge(q.x, q.z) || onWing(q.x, q.z, ITEM_RADIUS[p.type] * (p.scale ?? 1)) || onWall(p.at, p.side, off, ITEM_RADIUS[p.type] * (p.scale ?? 1)))) {
      warn(`${p.type} at ${p.at} m is on a wall or by a bridge`);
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
        if (hilly && (nearBridge(q.x, q.z) || onWing(q.x, q.z, radius) || onWall(s, side, off, radius))) continue;
        addItem({ type: rule.type, x: q.x, z: q.z, s, scale, yaw: (rotation * Math.PI) / 180, radius, solid, variant });
      }
    }
  });

  // Chevron signs on the outside of every bend tighter than 40 m, so it can be seen coming.
  // Behind the wall where there is one.
  for (const p of pieces) {
    if (!p.user || !p.k || p.R >= 40) continue;
    const count = clampNumber(Math.round(p.angle / 25) + 1, 3, 8);
    const side = p.k > 0 ? 'left' : 'right';
    for (let c = 0; c < count; c++) {
      const s = p.start + p.len * (0.1 + (0.8 * c) / (count - 1));
      const w = hilly ? wallAt(s, side) : null;
      const q = pose(s, side, w ? w.offset + WALL_THICK + 0.4 : 1.5);
      track.items.push({
        type: 'chevron', x: q.x, z: q.z, s, scale: 1, yaw: -q.h, radius: 0, solid: false, variant: 0, dir: p.k > 0 ? 1 : -1,
      });
    }
  }

  // ── Ground ──
  if (hilly) buildHillGround(track);
  else buildFlatGround(track);

  // Items stand on the ground.
  for (const it of track.items) it.y = groundY(track, it.x, it.z) - 0.25;

  return track;
}

// Flat road, rolling hills further out (Pine Hollow): heights on a 10 m grid.
function buildFlatGround(track) {
  const { N, xs, zs } = track;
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
  const noise = (px, pz) => valueNoise(px, pz, 60, 11);
  const height = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const d = Math.min(dist[iz * nx + ix], 300);
      const t = smoothstep(18, 70, d);
      height[iz * nx + ix] = t * (5 + 9 * noise(x0 + ix * TERRAIN_CELL, z0 + iz * TERRAIN_CELL))
        + Math.max(0, d - 70) * 0.18 + (d > 18 ? (hashCell(ix, iz, 3) - 0.5) * 0.8 : 0);
    }
  }
  track.groundGrid = { x0, z0, nx, nz, cell: TERRAIN_CELL, dist, height, base: null, snowLine: 40 };
}

// Mountain ground on a 10 m grid, shaped around the road's own height:
// - right beside the road it is SINK below the road surface (exact on a straight grade);
// - nothing rises within BAND of the centre line, so the ground can't poke through the road,
//   but it may fall away from 2 m past the edge (the drop side of a pass);
// - between roads it ramps from one road's height to the other's (stacked switchbacks);
// - further out a noise relief adds bumps (or drops, on stretches listed in def.drops),
//   and far away it climbs into peaks.
// The ground around a bridge (GROUND_GAP either side of the crossing) belongs to the road below.
function buildHillGround(track) {
  const { N, xs, zs, ys, hs, gs, ss, def, halfWidth } = track;
  const cell = TERRAIN_CELL;
  const skip = new Uint8Array(N); // Samples that don't shape the ground: bridge decks.
  for (const b of track.bridges) for (let i = 0; i < N; i++) if (Math.abs(ss[i] - b.s) <= DECK_HALF) skip[i] = 1;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
  for (let i = 0; i < N; i++) {
    minX = Math.min(minX, xs[i]); maxX = Math.max(maxX, xs[i]);
    minZ = Math.min(minZ, zs[i]); maxZ = Math.max(maxZ, zs[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  const x0 = Math.floor((minX - 260) / cell) * cell;
  const z0 = Math.floor((minZ - 260) / cell) * cell;
  const nx = Math.ceil((maxX + 260 - x0) / cell) + 1;
  const nz = Math.ceil((maxZ + 260 - z0) / cell) + 1;
  const dist = new Float32Array(nx * nz).fill(1e9);
  const nearest = new Int32Array(nx * nz).fill(-1);
  const reach = Math.ceil(300 / cell);
  for (let i = 0; i < N; i++) {
    if (skip[i]) continue;
    const cx = Math.round((xs[i] - x0) / cell), cz = Math.round((zs[i] - z0) / cell);
    const r = i % 3 ? 3 : reach; // Every sample near the road (exact feet), every 3rd further out.
    for (let iz = Math.max(0, cz - r); iz <= Math.min(nz - 1, cz + r); iz++) {
      for (let ix = Math.max(0, cx - r); ix <= Math.min(nx - 1, cx + r); ix++) {
        const n = iz * nx + ix;
        const d = Math.hypot(x0 + ix * cell - xs[i], z0 + iz * cell - zs[i]);
        if (d < dist[n]) { dist[n] = d; nearest[n] = i; }
      }
    }
  }
  const drops = def.drops || [];
  const height = new Float32Array(nx * nz);
  const base = new Float32Array(nx * nz); // The road height the ground is shaped around (for colours).
  const cells = Math.ceil(HILL_REACH / ROAD_CELL);
  const edge = halfWidth + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const n = iz * nx + ix;
      const px = x0 + ix * cell, pz = z0 + iz * cell;
      const d = Math.min(dist[n], 300);
      const i = nearest[n];
      // Height of the road right beside the point.
      const along = (px - xs[i]) * Math.sin(hs[i]) - (pz - zs[i]) * Math.cos(hs[i]);
      const foot = ys[i] + clampNumber(along, -1, 1) * gs[i];
      // Blend the heights of all roads within reach, nearer ones counting far more.
      let sw = 0, sy = 0;
      if (d < HILL_REACH) {
        const gx = Math.floor(px / ROAD_CELL), gz = Math.floor(pz / ROAD_CELL);
        for (let a = -cells; a <= cells; a++) {
          for (let b = -cells; b <= cells; b++) {
            for (const j of track.roadHash.get(`${gx + a},${gz + b}`) || []) {
              if (j % 2 || skip[j]) continue;
              const dj = Math.hypot(xs[j] - px, zs[j] - pz);
              if (dj >= HILL_REACH) continue;
              const w = (1 - dj / HILL_REACH) ** 2 / Math.max(dj - edge, 1) ** 2;
              sw += w;
              sy += w * ys[j];
            }
          }
        }
      }
      const blend = sw > 0 ? sy / sw : foot;
      const s = ss[i];
      const drop = drops.some(([a, b]) => s >= a && s <= b);
      const r1 = valueNoise(px, pz, 60, 11);
      const relief = drop ? -(10 + 18 * r1) : -8 + 26 * r1;
      let lift = blend - foot
        + relief * smoothstep(halfWidth + 2, halfWidth + 45, d)
        + Math.max(0, d - 80) * (0.3 + 0.6 * valueNoise(px, pz, 90, 12))
        + (hashCell(ix, iz, 3) - 0.5) * 0.8 * smoothstep(halfWidth + 2, halfWidth + 6, d);
      if (lift > 0) lift *= smoothstep(BAND, BAND + 8, d); // Nothing rises right beside the road.
      base[n] = foot;
      height[n] = foot - SINK + lift;
    }
  }
  track.groundGrid = { x0, z0, nx, nz, cell, dist, height, base, snowLine: maxY + 45 };
}

// The distance from a point to the segment a–b, both [x, z].
function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clampNumber(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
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

// Height of the road surface at distance s along it.
function roadHeight(track, s) {
  const f = clampNumber(s + LEAD_IN, 0, track.N - 1);
  const i = Math.min(track.N - 2, Math.floor(f));
  return track.ys[i] + (track.ys[i + 1] - track.ys[i]) * (f - i);
}

// Where the car body sits: on the road surface, or on the ground once it's past the edge.
// A bridge deck reaches as far as its parapets; there's nothing but the drop beyond them.
function carHeight(track, near, x, z) {
  const y = roadHeight(track, near.s);
  if (!track.hilly || near.offEdge <= 0 || (track.deck[near.i] && Math.abs(near.d) <= track.halfWidth + 0.1)) return y;
  return y + Math.min(0, groundY(track, x, z) + SINK - y) * smoothstep(0, 4, near.offEdge);
}

// Where a point is relative to the road, searching samples near `hint` (the last answer).
// Returns the sample index, distance along the road s, sideways offset d (+ is right),
// the road heading there, and offEdge: how far outside the asphalt (0 on the road).
// The search window (30 m back, 60 m ahead) is what keeps the two levels at a bridge apart.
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
  module.exports = {
    buildTrack, trackNearest, trackIndex, roadDistance, groundY, roadHeight, carHeight, seededRandom, smoothstep, valueNoise, hashCell,
    LEAD_IN, RUN_OUT, SHOULDER, DECK_HALF, DECK_THICK, ARCH_HALF, ARCH_RISE, WALL_THICK,
  };
}
