// Backroad renderer: low-poly flat-shaded WebGL (the same look and shaders as Glider).
// Needs track.js (seededRandom, groundY, trackIndex, DECK_HALF…) and car.js (steerLimit) loaded first.
// initRenderer(canvas) sets up WebGL, useTrack(track) builds (or reuses) a track's world,
// and renderScene(view) draws one frame.

// ── Maths (copied from Glider) ──

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// 4×4 matrices, column by column, the way WebGL reads them.
function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}

function lookAt(eye, target) {
  const z = normalize(sub(eye, target));
  const x = normalize(cross([0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ]);
}

// Moves, turns (yaw about y, then pitch about x, then roll about z) and scales a mesh.
function place(x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = sx, sz = sx) {
  const cy = Math.cos(yaw), sny = Math.sin(yaw);
  const cp = Math.cos(pitch), snp = Math.sin(pitch);
  const cr = Math.cos(roll), snr = Math.sin(roll);
  const ry = [cy, 0, -sny, 0, 0, 1, 0, 0, sny, 0, cy, 0, 0, 0, 0, 1];
  const rx = [1, 0, 0, 0, 0, cp, snp, 0, 0, -snp, cp, 0, 0, 0, 0, 1];
  const rz = [cr, snr, 0, 0, -snr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const m = multiply(multiply(ry, rx), rz);
  for (let i = 0; i < 3; i++) {
    m[i] *= sx;
    m[4 + i] *= sy;
    m[8 + i] *= sz;
  }
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

// A repeatable random number in [0, 1) for each grid point, so the world has no seams.
function hash(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ── Look ──

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PALETTE = {
  grass: hex('#86b46d'),
  grass2: hex('#7aa963'),
  slope: hex('#6c9a5a'),
  slope2: hex('#5f8d51'),
  rock: hex('#9b968c'),
  rock2: hex('#8a857c'),
  snow: hex('#f1f0ec'),
  trunk: hex('#7a5a3e'),
  pine: hex('#3f7a52'),
  pine2: hex('#4b8a5c'),
  stone: hex('#a29d94'),
  stone2: hex('#8d8a84'),
  arch: hex('#7d766b'),
  ashlar: hex('#bcb19d'), // Warm stone for walls and bridges.
  ashlar2: hex('#ada28f'),
  asphalt: hex('#6e6b70'),
  asphalt2: hex('#68656b'),
  edgeLine: hex('#ecebe4'),
  dash: hex('#f9d939'),
  verge: hex('#a59c84'),
  leaf: hex('#7fb35a'),
  leaf2: hex('#8cc063'),
  bush: hex('#4f7f45'),
  bush2: hex('#5a8c4c'),
  post: hex('#7a5a3e'),
  stripeLight: hex('#f3efe6'),
  stripeDark: hex('#333138'),
  cp: hex('#f9d939'),
  cp2: hex('#e8bd1c'),
  chevron: hex('#f9d939'),
  arrow: hex('#5b5960'),
  green: [hex('#2fae5a'), hex('#22874a')], // Each car's paint: lit faces and sides.
  red: [hex('#dd3b32'), hex('#b32a25')],
  yellow: [hex('#ffd21f'), hex('#f0bb10')],
  window: hex('#2f3138'),
  wheel: hex('#26252a'),
  headlight: hex('#fff1c2'),
  tailOff: hex('#8a2a22'),
  tailOn: hex('#ff4a36'),
  black: [0, 0, 0],
};
const SKIES = {
  light: { sky: hex('#d5e3e6'), sun: [0.62, 0.6, 0.55], ambient: [0.5, 0.53, 0.58], fog: [90, 320] },
  dark: { sky: hex('#3b3846'), sun: [0.55, 0.38, 0.3], ambient: [0.36, 0.36, 0.5], fog: [80, 300] },
};
const SUN_DIR = normalize([-0.45, 0.8, 0.4]);
const TILE = 128; // World tiles are 128 m square.
const FOG_END_MARGIN = 91; // Half a tile's diagonal.
const PEAK_SHRINK = 0.8; // How far in the distant peaks are drawn (see renderScene).
// How much of its own colour stonework keeps in shadow, so it stays grey stone and not charcoal.
const STONE_GLOW = { light: 0.55, dark: 0.15 };

// ── Meshes ──

// Triangles as flat lists of position, normal and colour (9 numbers per corner).
// `out` is any direction the face should look towards: its normal is flipped to match,
// so the order of the corners doesn't matter.
function addTri(data, a, b, c, color, out) {
  let n = normalize(cross(sub(b, a), sub(c, a)));
  if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
  for (const p of [a, b, c]) data.push(p[0], p[1], p[2], n[0], n[1], n[2], color[0], color[1], color[2]);
}

// Faces pointing away from a centre point, for solid shapes.
function addSolidTri(data, a, b, c, color, center) {
  const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  addTri(data, a, b, c, color, sub(mid, center));
}

function addQuad(data, a, b, c, d, color, center) {
  addSolidTri(data, a, b, c, color, center);
  addSolidTri(data, a, c, d, color, center);
}

// A flat quad that faces up (or towards `out`).
function addFlat(data, a, b, c, d, color, out) {
  addTri(data, a, b, c, color, out);
  addTri(data, a, c, d, color, out);
}

// An axis-aligned box from corner (x0, y0, z0) to (x1, y1, z1).
function addBox(data, x0, y0, z0, x1, y1, z1, color) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const p = (x, y, z) => [x, y, z];
  const v = [p(x0, y0, z0), p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z0), p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)];
  for (const [a, b, d, e] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]) {
    addQuad(data, v[a], v[b], v[d], v[e], color, c);
  }
}

// A cone with `sides` sides, standing at (x, y, z), without its base.
function addCone(data, x, y, z, radius, height, sides, colors, turn) {
  const apex = [x, y + height, z];
  for (let i = 0; i < sides; i++) {
    const a0 = turn + (i / sides) * Math.PI * 2;
    const a1 = turn + ((i + 1) / sides) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius];
    const p1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
    addSolidTri(data, apex, p0, p1, colors[i % colors.length], [x, y + height * 0.3, z]);
  }
}

// A six-sided post.
function addTrunk(data, x, y, z, radius, height) {
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = ((i + 1) / 6) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius];
    const p1 = [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius];
    const q0 = [p0[0], y + height, p0[2]];
    const q1 = [p1[0], y + height, p1[2]];
    addSolidTri(data, p0, p1, q0, PALETTE.trunk, [x, y, z]);
    addSolidTri(data, p1, q1, q0, PALETTE.trunk, [x, y, z]);
  }
}

function addPine(data, x, y, z, size, turn) {
  addTrunk(data, x, y, z, 0.22 * size, 0.9 * size);
  // Three stacked cones of needles.
  const greens = [PALETTE.pine, PALETTE.pine2];
  addCone(data, x, y + 0.6 * size, z, 1.25 * size, 1.5 * size, 7, greens, turn);
  addCone(data, x, y + 1.4 * size, z, 0.95 * size, 1.3 * size, 7, greens, turn + 0.4);
  addCone(data, x, y + 2.1 * size, z, 0.65 * size, 1.2 * size, 7, greens, turn + 0.8);
}

const ICO_T = (1 + Math.sqrt(5)) / 2;
const ICO_POINTS = [
  [-1, ICO_T, 0], [1, ICO_T, 0], [-1, -ICO_T, 0], [1, -ICO_T, 0],
  [0, -1, ICO_T], [0, 1, ICO_T], [0, -1, -ICO_T], [0, 1, -ICO_T],
  [ICO_T, 0, -1], [ICO_T, 0, 1], [-ICO_T, 0, -1], [-ICO_T, 0, 1],
].map(normalize);
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

// A lumpy blob: an icosahedron with its corners pushed in and out, stretched by `radii`,
// centred at (0, cy, 0).
function addBlob(data, radii, cy, jitter, colors, rnd) {
  const points = ICO_POINTS.map((p) => {
    const s = 1 + (rnd() * 2 - 1) * jitter;
    return [p[0] * radii[0] * s, p[1] * radii[1] * s + cy, p[2] * radii[2] * s];
  });
  ICO_FACES.forEach(([a, b, c]) => addSolidTri(data, points[a], points[b], points[c], colors[Math.floor(rnd() * colors.length)], [0, cy, 0]));
}

function pineMesh(rnd) {
  const data = [];
  addPine(data, 0, 0, 0, 1, rnd() * Math.PI);
  return data;
}

function treeMesh(rnd) {
  const data = [];
  addTrunk(data, 0, 0, 0, 0.25, 1.8);
  addBlob(data, [1.6, 1.3, 1.6], 2.9, 0.14, [PALETTE.leaf, PALETTE.leaf2], rnd);
  return data;
}

function rockMesh(rnd) {
  const data = [];
  const points = ICO_POINTS.map((p) => {
    const s = 0.78 + rnd() * 0.37;
    return [p[0] * s, p[1] * s * 0.8 + 0.35, p[2] * s];
  });
  for (const [a, b, c] of ICO_FACES) addSolidTri(data, points[a], points[b], points[c], rnd() < 0.5 ? PALETTE.stone : PALETTE.stone2, [0, 0.35, 0]);
  return data;
}

function bushMesh(rnd) {
  const data = [];
  addBlob(data, [0.9, 0.7, 0.9], 0.4, 0.12, [PALETTE.bush, PALETTE.bush2], rnd);
  return data;
}

// A road sign: a post with a yellow diamond that faces +z (the way the driver comes from).
function signMesh() {
  const data = [];
  addBox(data, -0.04, 0, -0.04, 0.04, 1.6, 0.04, PALETTE.post);
  const cx = 0, cy = 1.4, r = 0.56, z = 0.06;
  addFlat(data, [cx, cy + r, z], [cx + r, cy, z], [cx, cy - r, z], [cx - r, cy, z], PALETTE.chevron, [0, 0, 1]);
  addFlat(data, [cx, cy + r * 0.62, z + 0.01], [cx + r * 0.62, cy, z + 0.01], [cx, cy - r * 0.62, z + 0.01], [cx - r * 0.62, cy, z + 0.01], PALETTE.stripeLight, [0, 0, 1]);
  return data;
}

// A chevron board with a grey arrow; dir 1 points right (>), -1 points left (<).
function chevronMesh(dir) {
  const data = [];
  addBox(data, -0.04, 0, -0.04, 0.04, 1.0, 0.04, PALETTE.post);
  addBox(data, -0.45, 0.75, 0.02, 0.45, 1.45, 0.06, PALETTE.chevron);
  const z = 0.075, y = 1.1;
  const quad = (x0, y0, x1, y1) => { // A thick line from (x0, y0) to (x1, y1) in board space.
    const t = 0.05;
    addFlat(data, [dir * x0, y + y0 - t, z], [dir * x1, y + y1 - t, z], [dir * x1, y + y1 + t, z], [dir * x0, y + y0 + t, z], PALETTE.arrow, [0, 0, 1]);
  };
  quad(-0.15, 0.24, 0.17, 0);
  quad(0.17, 0, -0.15, -0.24);
  return data;
}

// A gate across the road: two posts and a banner. `stripes` alternate light and dark; otherwise yellow.
function gateMesh(halfWidth, kind) {
  const data = [];
  const span = halfWidth + 1;
  addBox(data, -span - 0.15, 0, -0.15, -span + 0.15, 4.2, 0.15, PALETTE.post);
  addBox(data, span - 0.15, 0, -0.15, span + 0.15, 4.2, 0.15, PALETTE.post);
  const n = Math.round(span * 2);
  for (let i = 0; i < n; i++) {
    const x0 = -span + (i * span * 2) / n, x1 = -span + ((i + 1) * span * 2) / n;
    const color = kind === 'cp' ? (i % 2 ? PALETTE.cp2 : PALETTE.cp) : i % 2 ? PALETTE.stripeDark : PALETTE.stripeLight;
    addBox(data, x0, 3.5, -0.075, x1, 4.3, 0.075, color);
  }
  return data;
}

// Each car's shape, nose towards -z, about 3.8 m long. `wheel` is the wheels' radius, width and
// half track; lights are [half spacing, height]; the shadow is the half width.
const CAR_LOOKS = {
  hatch: { paint: 'green', wheel: [0.32, 0.25, 0.78], head: [0.45, 0.5], tail: [0.62, 0.575], shadow: 0.95 },
  sport: { paint: 'red', wheel: [0.32, 0.3, 0.8], head: [0.55, 0.44], tail: [0.55, 0.62], shadow: 0.98 },
  jeep: { paint: 'yellow', wheel: [0.43, 0.32, 0.85], head: [0.5, 0.79], tail: [0.68, 0.8], shadow: 1.03 },
};

// A solid between two cross-sections along the car: each end is [z, halfWidth, bottom, top].
function addHull(data, front, back, side, top, end = side) {
  const ring = ([z, w, y0, y1]) => [[-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z]];
  const [a, b, c, d] = ring(front);
  const [e, f, g, h] = ring(back);
  const centre = [0, (front[2] + front[3] + back[2] + back[3]) / 4, (front[0] + back[0]) / 2];
  addQuad(data, a, b, c, d, end, centre);
  addQuad(data, e, f, g, h, end, centre);
  addQuad(data, a, e, h, d, side, centre);
  addQuad(data, b, f, g, c, side, centre);
  addQuad(data, d, c, g, h, top, centre);
  addQuad(data, a, b, f, e, side, centre);
}

// A cabin: dark glass all round and a painted roof. Each end is [z at the sill, z at the roof].
function addCabin(data, [front0, front1], [back0, back1], sill, roof, w0, w1, color) {
  const centre = [0, (sill + roof) / 2, (front0 + back0) / 2];
  const [C0, C1, C2, C3] = [[-w0, sill, front0], [w0, sill, front0], [w0, sill, back0], [-w0, sill, back0]];
  const [R0, R1, R2, R3] = [[-w1, roof, front1], [w1, roof, front1], [w1, roof, back1], [-w1, roof, back1]];
  addQuad(data, C0, C1, R1, R0, PALETTE.window, centre);
  addQuad(data, C3, C2, R2, R3, PALETTE.window, centre);
  addQuad(data, C0, C3, R3, R0, PALETTE.window, centre);
  addQuad(data, C1, C2, R2, R1, PALETTE.window, centre);
  addQuad(data, R0, R1, R2, R3, color, centre);
}

const CAR_BODIES = {
  // A small hatchback.
  hatch(body, [light, dark]) {
    const w = 0.85;
    const centre = [0, 0.7, 0];
    const V = (x, y, z) => [x, y, z];
    const [B0, B1, B2, B3] = [V(-w, 0.3, -1.9), V(w, 0.3, -1.9), V(w, 0.3, 1.9), V(-w, 0.3, 1.9)];
    const [F0, F1] = [V(-w, 0.62, -1.9), V(w, 0.62, -1.9)];
    const [T0, T1, T2, T3] = [V(-w, 0.85, -1.4), V(w, 0.85, -1.4), V(w, 0.85, 1.9), V(-w, 0.85, 1.9)];
    const side = (a, b, c, d, e, color) => { // A five-corner side, as a fan.
      addSolidTri(body, a, b, c, color, centre);
      addSolidTri(body, a, c, d, color, centre);
      addSolidTri(body, a, d, e, color, centre);
    };
    side(B0, F0, T0, T3, B3, dark);
    side(B1, F1, T1, T2, B2, dark);
    addQuad(body, B0, B1, F1, F0, dark, centre);
    addQuad(body, F0, F1, T1, T0, light, centre);
    addQuad(body, T0, T1, T2, T3, light, centre);
    addQuad(body, B3, B2, T2, T3, dark, centre);
    addCabin(body, [-0.4, 0], [1.6, 1.5], 0.85, 1.4, 0.8, 0.68, light);
  },
  // A low sports coupé: a long wedge of a nose, a small cabin set back, and a rear wing.
  sport(body, [light, dark]) {
    addHull(body, [-1.95, 0.76, 0.28, 0.52], [-0.5, 0.88, 0.25, 0.76], dark, light);
    addHull(body, [-0.5, 0.88, 0.25, 0.76], [1.85, 0.88, 0.28, 0.8], dark, light);
    addCabin(body, [-0.35, 0.35], [1.45, 0.95], 0.77, 1.16, 0.74, 0.6, light);
    for (const x of [-0.62, 0.62]) addBox(body, x - 0.05, 0.78, 1.6, x + 0.05, 1.04, 1.74, PALETTE.wheel);
    addBox(body, -0.92, 1.02, 1.55, 0.92, 1.1, 1.88, dark);
    addBox(body, -0.84, 0.52, 1.84, 0.84, 0.72, 1.86, PALETTE.wheel); // A dark panel for the tail lights.
    addBox(body, -0.12, 0.775, -1.0, 0.12, 0.79, -0.55, PALETTE.wheel); // A bonnet vent.
  },
  // A boxy off-roader: high floor, upright cabin, roof rack, black arches and a spare on the back.
  jeep(body, [light, dark]) {
    addHull(body, [-1.8, 0.7, 0.55, 1.02], [-0.65, 0.76, 0.5, 1.1], dark, light);
    addHull(body, [-0.65, 0.85, 0.5, 1.1], [1.7, 0.85, 0.5, 1.1], dark, light);
    addCabin(body, [-0.65, -0.45], [1.68, 1.66], 1.1, 1.72, 0.82, 0.76, light);
    for (const z of [0.55, 1.6]) addBox(body, -0.83, 1.1, z - 0.06, 0.83, 1.7, z + 0.06, dark); // Pillars.
    for (const x of [-0.62, 0.62]) addBox(body, x - 0.04, 1.72, -0.35, x + 0.04, 1.82, 1.55, PALETTE.wheel);
    for (const z of [-0.2, 0.6, 1.4]) addBox(body, -0.66, 1.8, z - 0.04, 0.66, 1.86, z + 0.04, PALETTE.wheel);
    for (const sx of [-1, 1]) {
      for (const z of [-1.2, 1.2]) addBox(body, sx * 0.7, 0.9, z - 0.55, sx * 1.04, 1.0, z + 0.55, PALETTE.wheel);
    }
    addBox(body, -0.9, 0.45, -1.92, 0.9, 0.65, -1.72, PALETTE.wheel); // Bumpers.
    addBox(body, -0.9, 0.45, 1.68, 0.9, 0.65, 1.86, PALETTE.wheel);
    for (let i = 0; i < 8; i++) { // The spare wheel.
      const ring = (k, z, r) => [Math.cos((k / 8) * Math.PI * 2) * r, 1.05 + Math.sin((k / 8) * Math.PI * 2) * r, z];
      addQuad(body, ring(i, 1.7, 0.4), ring(i + 1, 1.7, 0.4), ring(i + 1, 1.94, 0.4), ring(i, 1.94, 0.4), PALETTE.wheel, [0, 1.05, 1.82]);
      addSolidTri(body, [0, 1.05, 1.94], ring(i, 1.94, 0.4), ring(i + 1, 1.94, 0.4), PALETTE.wheel, [0, 1.05, 1.82]);
      addSolidTri(body, [0, 1.05, 1.95], ring(i, 1.95, 0.16), ring(i + 1, 1.95, 0.16), PALETTE.stone, [0, 1.05, 1.82]);
    }
  },
};

// One car's meshes: the body, lights, a wheel and the shadow.
function carMeshes(id) {
  const look = CAR_LOOKS[id];
  const body = [], head = [], tailOff = [], tailOn = [], wheel = [], shadow = [];
  CAR_BODIES[id](body, PALETTE[look.paint]);
  // Lights. The sports car's nose and the off-roader's tail aren't at the hatch's 1.9 m.
  const nose = id === 'sport' ? -1.95 : id === 'jeep' ? -1.8 : -1.9;
  const tail = id === 'sport' ? 1.85 : id === 'jeep' ? 1.7 : 1.9;
  for (const sx of [-1, 1]) {
    const [hx, hy] = look.head, [tx, ty] = look.tail;
    const h = id === 'sport' ? 0.05 : 0.08;
    addBox(head, sx * hx - 0.15, hy - h, nose - 0.04, sx * hx + 0.15, hy + h, nose + 0.02, PALETTE.headlight);
    const halfW = id === 'sport' ? 0.24 : id === 'jeep' ? 0.1 : 0.15;
    addBox(tailOff, sx * tx - halfW, ty - 0.075, tail - 0.02, sx * tx + halfW, ty + 0.075, tail + 0.04, PALETTE.tailOff);
    addBox(tailOn, sx * tx - halfW, ty - 0.075, tail - 0.02, sx * tx + halfW, ty + 0.075, tail + 0.04, PALETTE.tailOn);
  }
  // A wheel: an eight-sided prism about the x axis.
  const [radius, width] = look.wheel;
  const x = width / 2;
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
    const ring = (a, at, r = radius) => [at, Math.sin(a) * r, Math.cos(a) * r];
    addQuad(wheel, ring(a0, -x), ring(a1, -x), ring(a1, x), ring(a0, x), PALETTE.wheel, [0, 0, 0]);
    for (const s of [-1, 1]) {
      addSolidTri(wheel, [s * x, 0, 0], ring(a0, s * x), ring(a1, s * x), PALETTE.wheel, [0, 0, 0]);
      addSolidTri(wheel, [s * (x + 0.01), 0, 0], ring(a0, s * (x + 0.01), radius * 0.5), ring(a1, s * (x + 0.01), radius * 0.5), PALETTE.stone, [0, 0, 0]);
    }
  }
  const w = look.shadow;
  addFlat(shadow, [-w, 0, -2], [w, 0, -2], [w, 0, 2], [-w, 0, 2], PALETTE.black, [0, 1, 0]);
  return { body, head, tailOff, tailOn, wheel, shadow };
}

// Copies `src` into `dst`, moved and turned by matrix `m` (normals by its 3×3 part).
function bake(dst, src, m) {
  for (let i = 0; i < src.length; i += 9) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    const nx = src[i + 3], ny = src[i + 4], nz = src[i + 5];
    const ax = m[0] * nx + m[4] * ny + m[8] * nz;
    const ay = m[1] * nx + m[5] * ny + m[9] * nz;
    const az = m[2] * nx + m[6] * ny + m[10] * nz;
    const l = Math.hypot(ax, ay, az) || 1;
    dst.push(
      m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
      ax / l, ay / l, az / l, src[i + 6], src[i + 7], src[i + 8],
    );
  }
}

// ── Ground ──

// `lift` is how far the triangle stands above the height the ground was shaped around.
function groundColor(a, b, c, n, seed, lift, snowLine) {
  const y = (a[1] + b[1] + c[1]) / 3;
  const twin = seed < 0.5;
  if (y > snowLine && n[1] > 0.55) return PALETTE.snow;
  if (n[1] < 0.74) return twin ? PALETTE.rock : PALETTE.rock2;
  if (lift < 0.6) return twin ? PALETTE.grass : PALETTE.grass2;
  return twin ? PALETTE.slope : PALETTE.slope2;
}

// ── WebGL ──

const VERTEX_SHADER = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform vec3 uEye;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform vec3 uAmbient;
  uniform vec2 uFog;
  uniform float uGlow;
  varying vec3 vColor;
  varying float vFog;
  void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vec3 n = normalize((uModel * vec4(aNormal, 0.0)).xyz);
    vec3 light = uAmbient * (0.8 + 0.2 * n.y) + uSun * max(dot(n, uSunDir), 0.0);
    vColor = mix(aColor * light, aColor, uGlow);
    vFog = smoothstep(uFog.x, uFog.y, distance(world.xyz, uEye));
    gl_Position = uViewProj * world;
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  uniform vec3 uSky;
  uniform float uAlpha;
  varying vec3 vColor;
  varying float vFog;
  void main() {
    gl_FragColor = vec4(mix(vColor, uSky, vFog), uAlpha);
  }
`;

let gl = null;
let program = null;
let attribs = {};
let uniforms = {};
let carParts = null; // Each car's meshes by id, shared by every track.
let world = null; // The current track's { tiles: [{ mesh, x, z }], peaks }.
const worlds = new Map(); // Built worlds by track id, so switching back is instant.

function setupGL() {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  for (const name of ['aPos', 'aNormal', 'aColor']) {
    attribs[name] = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attribs[name]);
  }
  for (const name of ['uViewProj', 'uModel', 'uEye', 'uSunDir', 'uSun', 'uAmbient', 'uFog', 'uGlow', 'uSky', 'uAlpha']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform3fv(uniforms.uSunDir, SUN_DIR);
}

function upload(data) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { buffer, count: data.length / 9 };
}

function drawMesh(mesh, model, { glow = 0, alpha = 1 } = {}) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  gl.vertexAttribPointer(attribs.aPos, 3, gl.FLOAT, false, 36, 0);
  gl.vertexAttribPointer(attribs.aNormal, 3, gl.FLOAT, false, 36, 12);
  gl.vertexAttribPointer(attribs.aColor, 3, gl.FLOAT, false, 36, 24);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniform1f(uniforms.uGlow, glow);
  gl.uniform1f(uniforms.uAlpha, alpha);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
}

// ── Stonework ──

// A point beside the road: sample i, `lat` metres to the right, at height y.
function roadPoint(track, i, lat, y) {
  return [track.xs[i] + Math.cos(track.hs[i]) * lat, y, track.zs[i] + Math.sin(track.hs[i]) * lat];
}

// Stone walls and parapets, in 2 m blocks that follow the road. (Abutments are the bridge itself.)
function buildWalls(track, tileFor) {
  const { ys, hs } = track;
  for (const w of track.walls) {
    if (w.kind === 'abutment') continue; // Drawn by buildBridges.
    if (w.kind === 'wing') {
      buildWing(track, w, tileFor);
      continue;
    }
    const top = w.kind === 'parapet' ? 0.7 : 0.8;
    for (let s = w.from; s < w.to - 0.01; s += 2) {
      const i = trackIndex(track, s), j = trackIndex(track, Math.min(w.to, s + 2));
      if (i === j) continue;
      const data = tileFor(track.xs[i], track.zs[i]);
      // Inner and outer bottom and top corners at both ends.
      const end = (k) => [w.W, w.W + w.T].flatMap((lat) => [roadPoint(track, k, w.sign * lat, ys[k] - 0.3), roadPoint(track, k, w.sign * lat, ys[k] + top)]);
      const [a0, a1, a2, a3] = end(i);
      const [b0, b1, b2, b3] = end(j);
      const color = hash(i, w.sign, 31) < 0.5 ? PALETTE.ashlar : PALETTE.ashlar2;
      const right = [w.sign * Math.cos(hs[i]), 0, w.sign * Math.sin(hs[i])]; // Away from the road.
      addFlat(data, a1, a3, b3, b1, PALETTE.ashlar, [0, 1, 0]);
      addFlat(data, a0, a1, b1, b0, color, [-right[0], 0, -right[2]]);
      addFlat(data, a2, a3, b3, b2, color, right);
      const forward = [Math.sin(hs[i]), 0, -Math.cos(hs[i])];
      if (s === w.from) addFlat(data, a0, a1, a3, a2, color, [-forward[0], 0, -forward[2]]);
      if (s + 2 >= w.to - 0.01) addFlat(data, b0, b1, b3, b2, color, forward);
    }
  }
}

// A wall across the end of a parapet, standing on the ground wherever that has fallen to.
function buildWing(track, w, tileFor) {
  const { xs, zs, ys, hs } = track;
  const i = trackIndex(track, w.from);
  const forward = [Math.sin(hs[i]), 0, -Math.cos(hs[i])];
  const out = [w.sign * Math.cos(hs[i]), 0, w.sign * Math.sin(hs[i])];
  const top = ys[i] + 0.7;
  const end = track.halfWidth + SHOULDER + 1;
  // A corner `lat` metres out, on the near (-1) or far (1) face.
  const corner = (lat, face, y) => {
    const p = roadPoint(track, i, w.sign * lat, y);
    return [p[0] + forward[0] * face * (w.T / 2), y, p[2] + forward[2] * face * (w.T / 2)];
  };
  const foot = (lat) => Math.min(ys[i], groundY(track, xs[i] + out[0] * lat, zs[i] + out[2] * lat)) - 0.5;
  for (let lat = w.W; lat < end - 0.01; lat += 2) {
    const next = Math.min(end, lat + 2);
    const data = tileFor(xs[i], zs[i]);
    const color = hash(Math.round(lat), w.sign, 33) < 0.5 ? PALETTE.ashlar : PALETTE.ashlar2;
    for (const face of [-1, 1]) {
      addFlat(data, corner(lat, face, foot(lat)), corner(lat, face, top), corner(next, face, top), corner(next, face, foot(next)),
        color, [forward[0] * face, 0, forward[2] * face]);
    }
    addFlat(data, corner(lat, -1, top), corner(lat, 1, top), corner(next, 1, top), corner(next, -1, top), PALETTE.ashlar, [0, 1, 0]);
    if (next === end) addFlat(data, corner(end, -1, foot(end)), corner(end, 1, foot(end)), corner(end, 1, top), corner(end, -1, top), color, out);
  }
}

// A stone body under each bridge deck, with a half-ellipse arch over the road below.
function buildBridges(track, tileFor) {
  const { ys, hs, halfWidth } = track;
  const side = halfWidth + 0.6;
  for (const b of track.bridges) {
    const crown = b.deckY - DECK_THICK;
    const foot = b.lowY - 2;
    const data = tileFor(b.x, b.z);
    const arch = (a) => crown - ARCH_RISE + ARCH_RISE * Math.sqrt(Math.max(0, 1 - (a / ARCH_HALF) ** 2));
    for (let a = -DECK_HALF; a < DECK_HALF; a += 2) { // a: metres along the deck from the crossing.
      const i = b.i + a, j = b.i + a + 2;
      const open = Math.abs(a + 1) < ARCH_HALF;
      const y0 = open ? arch(a) : foot, y1 = open ? arch(a + 2) : foot;
      for (const sign of [-1, 1]) {
        const out = [sign * Math.cos(hs[i]), 0, sign * Math.sin(hs[i])];
        addFlat(data, roadPoint(track, i, sign * side, y0), roadPoint(track, i, sign * side, ys[i] + 0.03),
          roadPoint(track, j, sign * side, ys[j] + 0.03), roadPoint(track, j, sign * side, y1), PALETTE.ashlar, out);
      }
      if (open) {
        addFlat(data, roadPoint(track, i, -side, y0), roadPoint(track, i, side, y0),
          roadPoint(track, j, side, y1), roadPoint(track, j, -side, y1), PALETTE.arch, [0, -1, 0]);
      }
    }
    // The faces of the two piers, looking into the opening.
    for (const sign of [-1, 1]) {
      const i = b.i + sign * ARCH_HALF;
      const into = [-sign * Math.sin(hs[i]), 0, sign * Math.cos(hs[i])];
      addFlat(data, roadPoint(track, i, -side, foot), roadPoint(track, i, side, foot),
        roadPoint(track, i, side, crown - ARCH_RISE), roadPoint(track, i, -side, crown - ARCH_RISE), PALETTE.ashlar2, into);
    }
  }
}

// A ring of distant snow-capped peaks. It travels with the camera, so it never gets closer.
function buildPeaks(track) {
  const data = [];
  let low = Infinity;
  for (const y of track.ys) low = Math.min(low, y);
  const base = low - 30;
  for (let k = 0; k < 24; k++) {
    const angle = ((k + hash(k, 2, 41) * 0.6) / 24) * Math.PI * 2;
    const x = Math.cos(angle) * 330, z = Math.sin(angle) * 330;
    const height = 90 + 70 * hash(k, 0, 41), radius = 70 + 35 * hash(k, 1, 41);
    const turn = hash(k, 3, 41) * Math.PI;
    addCone(data, x, base, z, radius, height, 6, [PALETTE.rock, PALETTE.rock2], turn);
    // The snow cap: the top 35 %, a hair wider so it sits over the rock.
    addCone(data, x, base + height * 0.65, z, radius * 0.36, height * 0.355, 6, [PALETTE.snow], turn);
  }
  return upload(data);
}

// ── World ──

// Builds everything that never moves, baked in world space into 128 m tiles.
function buildWorld(track) {
  const tileData = new Map();
  const tileFor = (x, z) => {
    const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    const key = `${cx},${cz}`;
    if (!tileData.has(key)) tileData.set(key, { data: [], cx, cz });
    return tileData.get(key).data;
  };
  const { xs, ys, zs, hs, ks, gs, ss, N, halfWidth: hw } = track;
  const up = [0, 1, 0];

  // Terrain: each 10 m cell is split along one diagonal or the other.
  const g = track.groundGrid;
  // A fourth number: the road height the ground there is shaped around (0 on flat tracks).
  const node = (ix, iz) => [g.x0 + ix * g.cell, g.height[iz * g.nx + ix], g.z0 + iz * g.cell, g.base ? g.base[iz * g.nx + ix] : 0];
  for (let iz = 0; iz < g.nz - 1; iz++) {
    for (let ix = 0; ix < g.nx - 1; ix++) {
      const p00 = node(ix, iz), p10 = node(ix + 1, iz), p01 = node(ix, iz + 1), p11 = node(ix + 1, iz + 1);
      const tris = hash(ix, iz, 4) < 0.5 ? [[p00, p10, p11], [p00, p11, p01]] : [[p00, p10, p01], [p10, p11, p01]];
      const data = tileFor(p00[0], p00[2]);
      tris.forEach(([a, b, c], k) => {
        let n = normalize(cross(sub(b, a), sub(c, a)));
        if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
        const lift = (a[1] + b[1] + c[1]) / 3 - (a[3] + b[3] + c[3]) / 3;
        addTri(data, a, b, c, groundColor(a, b, c, n, hash(ix, iz, 5 + k), lift, g.snowLine), up);
      });
      // A few pines on the far hills, for scale. They have no collision.
      const d = g.dist[iz * g.nx + ix];
      if (d > 40 && d < 180 && hash(ix, iz, 6) < 0.05) {
        const px = p00[0] + (hash(ix, iz, 7) - 0.5) * 6, pz = p00[2] + (hash(ix, iz, 8) - 0.5) * 6;
        addPine(tileFor(px, pz), px, groundY(track, px, pz) - 0.25, pz, 1.4 + hash(ix, iz, 9) * 1.2, hash(ix, iz, 10) * Math.PI);
      }
    }
  }

  // Road: strips between samples, `y` metres above the road's height.
  const band = (i0, i1, latA, latB, y, color) => {
    const a = roadPoint(track, i0, latA, ys[i0] + y), b = roadPoint(track, i0, latB, ys[i0] + y);
    const c = roadPoint(track, i1, latB, ys[i1] + y), d = roadPoint(track, i1, latA, ys[i1] + y);
    addFlat(tileFor(a[0], a[2]), a, b, c, d, color, up);
  };
  for (let i = 0; i + 2 < N; i += 2) {
    const j = i + 2;
    const tight = ks[i] !== 0 && 1 / Math.abs(ks[i]) < 40;
    band(i, j, -hw - 0.6, -hw, 0.03, PALETTE.verge);
    band(i, j, hw, hw + 0.6, 0.03, PALETTE.verge);
    band(i, j, -hw, hw, 0.05, hash(i, 0, 21) < 0.5 ? PALETTE.asphalt : PALETTE.asphalt2);
    band(i, j, -hw + 0.25, -hw + 0.45, 0.07, PALETTE.edgeLine);
    band(i, j, hw - 0.45, hw - 0.25, 0.07, PALETTE.edgeLine);
    if (tight) band(i, j, -0.09, 0.09, 0.07, PALETTE.dash);
  }
  // Centre dashes: 3 m on, 5 m off, on the straighter parts (bends tighter than 40 m get a solid line above).
  for (let i = 0; i + 1 < N; i++) {
    const tight = ks[i] !== 0 && 1 / Math.abs(ks[i]) < 40;
    if (!tight && (((ss[i] % 8) + 8) % 8) < 3) band(i, i + 1, -0.09, 0.09, 0.07, PALETTE.dash);
  }

  // Gates: banner posts, and a chequered strip across the road at the start and finish.
  const gateMeshes = { start: gateMesh(hw, 'start'), cp: gateMesh(hw, 'cp'), finish: gateMesh(hw, 'start') };
  for (const gate of track.gates) {
    const i = Math.max(0, Math.min(N - 1, Math.round(gate.s + 60)));
    bake(tileFor(xs[i], zs[i]), gateMeshes[gate.kind], place(xs[i], ys[i], zs[i], -hs[i]));
    if (gate.kind === 'cp') continue;
    const f = [Math.sin(hs[i]), -Math.cos(hs[i])], r = [Math.cos(hs[i]), Math.sin(hs[i])];
    for (let q = 0; q < 8; q++) {
      const l0 = -hw + (q * 2 * hw) / 8, l1 = -hw + ((q + 1) * 2 * hw) / 8;
      const corner = (lat, depth) => [xs[i] + r[0] * lat + f[0] * depth, ys[i] + 0.075 + depth * gs[i], zs[i] + r[1] * lat + f[1] * depth];
      const color = q % 2 ? PALETTE.stripeDark : PALETTE.stripeLight;
      addFlat(tileFor(xs[i], zs[i]), corner(l0, -0.6), corner(l1, -0.6), corner(l1, 0.6), corner(l0, 0.6), color, up);
    }
  }

  // Stonework goes in its own meshes, because it's lit a little differently.
  const stoneData = new Map();
  const stoneFor = (x, z) => {
    const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    const key = `${cx},${cz}`;
    if (!stoneData.has(key)) stoneData.set(key, { data: [], cx, cz });
    return stoneData.get(key).data;
  };
  buildWalls(track, stoneFor);
  buildBridges(track, stoneFor);

  // Scenery: three seeded variants of each model, baked at each item's spot.
  const rnd = seededRandom(track.def.seed + 4242);
  const models = {
    pine: [pineMesh(rnd), pineMesh(rnd), pineMesh(rnd)],
    tree: [treeMesh(rnd), treeMesh(rnd), treeMesh(rnd)],
    rock: [rockMesh(rnd), rockMesh(rnd), rockMesh(rnd)],
    bush: [bushMesh(rnd), bushMesh(rnd), bushMesh(rnd)],
    sign: [signMesh()],
    chevron: [chevronMesh(1), chevronMesh(-1)],
  };
  for (const it of track.items) {
    const list = models[it.type];
    const mesh = it.type === 'chevron' ? list[it.dir > 0 ? 0 : 1] : list[it.variant % list.length];
    bake(tileFor(it.x, it.z), mesh, place(it.x, it.y, it.z, it.yaw, 0, 0, it.scale));
  }

  const tiles = [];
  for (const [map, stone] of [[tileData, false], [stoneData, true]]) {
    for (const { data, cx, cz } of map.values()) {
      tiles.push({ mesh: upload(data), x: (cx + 0.5) * TILE, z: (cz + 0.5) * TILE, stone });
    }
  }
  return tiles;
}

// Sets up WebGL and the car. Returns false when the browser has no WebGL.
function initRenderer(canvas) {
  gl = canvas.getContext('webgl', { antialias: true });
  if (!gl) return false;
  try {
    setupGL();
    carParts = {};
    for (const id of Object.keys(CAR_LOOKS)) {
      const parts = carMeshes(id);
      carParts[id] = {};
      for (const name of Object.keys(parts)) carParts[id][name] = upload(parts[name]);
    }
  } catch (error) {
    console.error(error);
    gl = null;
    return false;
  }
  return true;
}

// Makes a track the one that's drawn, building its world the first time.
function useTrack(track) {
  if (!gl) return;
  if (!worlds.has(track.def.id)) {
    worlds.set(track.def.id, { tiles: buildWorld(track), peaks: track.hilly ? buildPeaks(track) : null });
  }
  world = worlds.get(track.def.id);
}

// ── Drawing ──

// view: { carId, car: {x, z, heading, steer, u, v}, carY, slope, camYaw, camSlope, rollVis, pitchVis, shake, clock, braking, dark }
// carY is the road height under the car; slope and camSlope are rise per metre ahead of the car and camera.
function renderScene(view) {
  if (!gl || !world) return;
  const sky = view.dark ? SKIES.dark : SKIES.light;
  const canvas = gl.canvas;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(sky.sky[0], sky.sky[1], sky.sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // The chase camera trails behind and above, pulling back and widening with speed.
  const c = view.car;
  const speed = Math.hypot(c.u, c.v);
  const k = Math.max(0, Math.min(1, speed / 44));
  const fx = Math.sin(view.camYaw), fz = -Math.cos(view.camYaw);
  const sh = view.shake;
  const y = view.carY;
  const eye = [
    c.x - fx * (6.2 + 2 * k) + sh * Math.sin(view.clock * 61),
    y + 2.4 + 0.6 * k - (6.2 + 2 * k) * view.camSlope + sh * Math.sin(view.clock * 47 + 1),
    c.z - fz * (6.2 + 2 * k),
  ];
  const target = [c.x + fx * 6, y + 0.9 + 6 * view.camSlope, c.z + fz * 6];
  const fovY = ((55 + 15 * k) * Math.PI) / 180;
  const aspect = canvas.width / canvas.height;
  const camera = lookAt(eye, target);
  const proj = perspective(fovY, aspect, 0.5, 360);
  gl.uniform3fv(uniforms.uEye, eye);
  gl.uniform3fv(uniforms.uSun, sky.sun);
  gl.uniform3fv(uniforms.uAmbient, sky.ambient);
  gl.uniform3fv(uniforms.uSky, sky.sky);

  gl.uniformMatrix4fv(uniforms.uViewProj, false, multiply(proj, camera));
  gl.uniform2fv(uniforms.uFog, sky.fog);

  const still = place(0, 0, 0);
  const cullRange = sky.fog[1] + FOG_END_MARGIN;
  const look = normalize(sub(target, eye));
  for (const tile of world.tiles) {
    const d = [tile.x - eye[0], 0, tile.z - eye[2]];
    if (Math.hypot(d[0], d[2]) > cullRange || dot(d, look) < -FOG_END_MARGIN) continue;
    drawMesh(tile.mesh, still, { glow: tile.stone ? STONE_GLOW[view.dark ? 'dark' : 'light'] : 0 });
  }

  // Distant peaks, drawn with thin haze. Shrinking them towards the eye looks the same but
  // puts them in front of the far ground that's already faded into the sky, which would
  // otherwise cut ragged holes out of them. Nearer ground still hides them.
  if (world.peaks) {
    const near = PEAK_SHRINK;
    gl.uniform2f(uniforms.uFog, 100 * near, 650 * near);
    drawMesh(world.peaks, place(eye[0], eye[1] * (1 - near), eye[2], 0, 0, 0, near));
    gl.uniform2fv(uniforms.uFog, sky.fog);
  }

  // The car follows the road's pitch; its body also rolls and dips, the wheels only turn.
  const parts = carParts[view.carId];
  const [radius, , halfTrack] = CAR_LOOKS[view.carId].wheel;
  const yaw = -c.heading;
  const roadPitch = Math.atan(view.slope);
  const body = place(c.x, y, c.z, yaw, roadPitch + view.pitchVis, view.rollVis);
  drawMesh(parts.body, body);
  drawMesh(parts.head, body, { glow: view.dark ? 1 : 0.3 });
  if (view.braking) drawMesh(parts.tailOn, body, { glow: 1 });
  else drawMesh(parts.tailOff, body, { glow: view.dark ? 1 : 0.3 });
  const front = -c.steer * steerLimit(Math.abs(c.u));
  const chassis = place(c.x, y, c.z, yaw, roadPitch);
  for (const [sx, lz] of [[-1, -1.2], [1, -1.2], [-1, 1.2], [1, 1.2]]) {
    drawMesh(parts.wheel, multiply(chassis, place(sx * halfTrack, radius, lz, lz < 0 ? front : 0)));
  }
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  drawMesh(parts.shadow, place(c.x, y + 0.09, c.z, yaw, roadPitch), { alpha: 0.22 });
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}
