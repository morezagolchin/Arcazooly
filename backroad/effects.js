// Backroad effects: skid marks on the road, and dust or tyre smoke from the wheels.
// Needs engine/3d, track.js (carHeight), car.js (car.skid, wheelSurfaces) and render.js (addBlob).
// updateEffects() runs with the simulation, so they freeze when it does; drawEffects() draws them.

const MARK_COUNT = 1600; // Skid mark pieces kept; the oldest are reused.
const MARK_STEP = 0.35; // A new piece every this many metres of sliding…
const MARK_HALF = 0.11; // …half this wide…
const MARK_LIFT = 0.065; // …just above the asphalt (0.05) and under the painted lines (0.07).
const PUFF_COUNT = 80;
const PUFF_LIFE = 0.7; // Seconds.
const PUFF_GAP = 0.06; // Seconds between puffs from one wheel.

const marks = { data: new Float32Array(MARK_COUNT * 54), next: 0, changed: new Set(), cleared: false, mesh: null, last: [null, null, null, null] };
const puffs = [];
let puffMeshes = null;
let puffClock = 0;
let puffNo = 0; // Varies the puffs without Math.random, which other things depend on being seeded.

function resetEffects() {
  marks.data.fill(0);
  marks.changed.clear();
  marks.cleared = true; // Rewritten in one go.
  marks.next = 0;
  breakMarks();
  puffs.length = 0;
  puffClock = 0;
  puffNo = 0;
}

// The car was moved: don't join the next mark to the last one.
function breakMarks() {
  marks.last.fill(null);
}

// One piece of mark from a to b ([x, y, z]), as two triangles facing up.
function addMark(a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const len = Math.hypot(dx, dz) || 1;
  const sx = (-dz / len) * MARK_HALF, sz = (dx / len) * MARK_HALF;
  const corners = [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]];
  corners.forEach(([p, side], k) => {
    marks.data.set([p[0] + sx * side, p[1], p[2] + sz * side, 0, 1, 0, 0.09, 0.08, 0.09], marks.next * 54 + k * 9);
  });
  marks.changed.add(marks.next);
  marks.next = (marks.next + 1) % MARK_COUNT;
}

function updateEffects(dt, car, track, near, surface) {
  const speed = Math.hypot(car.u, car.v);
  const emit = (puffClock += dt) >= PUFF_GAP;
  if (emit) puffClock = 0;
  surface.points.forEach(([x, z], i) => {
    const skid = car.skid[i < 2 ? 0 : 1];
    const onGrass = surface.grass[i] >= 0.5;
    const y = carHeight(track, near, x, z);
    if (!onGrass && skid > 0.3 && speed > 3) {
      const here = [x, y + MARK_LIFT, z];
      const last = marks.last[i];
      if (!last) marks.last[i] = here;
      else if (Math.hypot(here[0] - last[0], here[2] - last[2]) >= MARK_STEP) {
        addMark(last, here);
        marks.last[i] = here;
      }
    } else {
      marks.last[i] = null;
    }
    // Dust from any wheel on the grass; smoke from one sliding hard on the road.
    const dust = onGrass && speed > 4;
    if (emit && (dust || (!onGrass && skid > 0.7 && speed > 8))) {
      const n = puffNo++;
      const spread = (k) => hash(n, k, 77) - 0.5;
      if (puffs.length >= PUFF_COUNT) puffs.shift();
      puffs.push({
        x: x + spread(1) * 0.3, y: y + 0.2, z: z + spread(2) * 0.3,
        vx: spread(3) * 1.5, vy: 0.6 + hash(n, 4, 77), vz: spread(5) * 1.5,
        size: (dust ? 0.18 + 0.14 * Math.min(1, speed / 25) : 0.16) * (1 + spread(6) * 0.4),
        dust, age: 0, turn: hash(n, 7, 77) * 6.3,
      });
    }
  });
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.age += dt;
    if (p.age >= PUFF_LIFE) {
      puffs.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  }
}

function drawEffects() {
  if (!marks.mesh) {
    marks.mesh = createStream(MARK_COUNT * 6);
    const blob = (color) => {
      const data = [];
      addBlob(data, [1, 0.7, 1], 0, 0.2, [hex(color)], seededRandom(9));
      // Every face lit as if it looked up, so a puff reads as one soft cloud and not a rock.
      for (let i = 0; i < data.length; i += 9) data.splice(i + 3, 3, 0, 1, 0);
      return upload(data);
    };
    puffMeshes = { dust: blob('#d6c7a3'), smoke: blob('#e8e6e2') };
  }
  if (marks.cleared) writeStream(marks.mesh, 0, marks.data);
  marks.cleared = false;
  for (const i of marks.changed) writeStream(marks.mesh, i * 6, marks.data.subarray(i * 54, (i + 1) * 54));
  marks.changed.clear();
  drawSeeThrough(marks.mesh, place(0, 0, 0), 0.45);
  for (const p of puffs) {
    const t = p.age / PUFF_LIFE;
    drawSeeThrough(puffMeshes[p.dust ? 'dust' : 'smoke'], place(p.x, p.y, p.z, p.turn, 0, 0, p.size * (0.6 + 1.4 * t)), (p.dust ? 0.3 : 0.22) * (1 - t));
  }
}
