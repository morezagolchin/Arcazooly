// arcazooly engine, 3D: low-poly shapes. A mesh is a flat list of triangles: position, normal
// and colour, 9 numbers per corner. Needs math.js.

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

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

// A pine on a six-sided trunk. `turn` spins its needles; colors: { trunk, pine, pine2 }.
function addPine(data, x, y, z, size, turn, colors) {
  const r = 0.22 * size;
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = ((i + 1) / 6) * Math.PI * 2;
    const p0 = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r];
    const p1 = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
    const q0 = [p0[0], y + 0.9 * size, p0[2]];
    const q1 = [p1[0], y + 0.9 * size, p1[2]];
    addSolidTri(data, p0, p1, q0, colors.trunk, [x, y, z]);
    addSolidTri(data, p1, q1, q0, colors.trunk, [x, y, z]);
  }
  // Three stacked cones of needles.
  const greens = [colors.pine, colors.pine2];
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

// A lumpy rock: an icosahedron with its corners pushed in and out, squashed a little.
// `rnd` returns numbers in [0, 1); colors: { stone, stone2 }.
function rockMesh(rnd, colors) {
  const data = [];
  const points = ICO_POINTS.map((p) => {
    const s = 0.78 + rnd() * 0.37;
    return [p[0] * s, p[1] * s * 0.8 + 0.35, p[2] * s];
  });
  for (const [a, b, c] of ICO_FACES) addSolidTri(data, points[a], points[b], points[c], rnd() < 0.5 ? colors.stone : colors.stone2, [0, 0.35, 0]);
  return data;
}
