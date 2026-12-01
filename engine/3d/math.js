// arcazooly engine, 3D: vector and matrix maths, and a repeatable noise.
// Classic script: everything here is a global. Load before the other engine/3d files.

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

// The vertical field of view for a view of this shape: wider on a tall one (a phone held upright),
// so there's still room to see to the sides.
function viewFov(fovY, aspect) {
  if (aspect >= 1) return fovY;
  return Math.max(fovY, Math.min((85 * Math.PI) / 180, 2 * Math.atan(Math.tan(fovY / 2) / aspect)));
}

// How far a view has got from `from` to the narrower aspect (width ÷ height) `full`: 0 at `from`
// or wider, 1 at `full` or narrower. For cameras that change on tall screens.
function tallness(aspect, from, full) {
  return Math.max(0, Math.min(1, (from - aspect) / (from - full)));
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

// A repeatable random number in [0, 1) for each grid point, so a world has no seams.
function hash(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
