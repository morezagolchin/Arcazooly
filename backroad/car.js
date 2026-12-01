// Backroad car: arcade-leaning grip physics, collisions and a scripted autopilot.
// Pure functions with no DOM or GL, so node can load this file for tests.
// Axes: x right, z towards the player at heading 0 (the car drives towards -z). u is the speed
// forward, v sideways (right is +), r the yaw rate (+ turns right). Heading grows turning right.

const CAR = {
  a: 1.15, b: 1.35, cgHeight: 0.4, yawInertia: 1.2, gravity: 9.81,
  engine: 7.6, engineTop: 50, roll: 0.25, aero: 0.0006,
  brake: 11, brakeFront: 0.65, driveFront: 1, reverse: 3, reverseTop: 4.2,
  grip: 1.3, rearGrip: 1.1, grassGrip: 0.75, grassDrag: 0.17,
  grassPull: 0.5, // yaw (rad/s²) towards the side that's on the grass
  frontStiff: 14, rearStiff: 18,
  assist: 6, assistMax: 6, // how hard the car is turned to the rate the wheel asks for
  follow: 2, // how fast (per second) sideways sliding turns back into going where the car points
  slipSoft: 0.1, catch: 20, catchMax: 8, // past this much body slip (rad), the nose is swung back
  rearBrake: 0.55, // the most of the rear tyres' grip the foot brake takes, so braking in a bend holds
  handGrip: 0.45, handSlip: 0.55, // with the handbrake: side grip left at the back, and the slip allowed
  steerMax: 0.48, steerSlip: 0.07, steerRate: 3.5, steerReturn: 6,
  radius: 0.9, circleOffset: 1.1, // two collision circles at ±1.1 m along the car
  bounce: 0.2, bushDrag: 2.5,
  slopeGain: 1.5, // gravity along the road, made 1.5× stronger than real so hills are felt
};
const WHEELBASE = CAR.a + CAR.b;
// The cars, each CAR with its own changes; driveFront is the share of the engine at the front
// wheels. Size, wheelbase and steering are the same for all, so they fit the same gaps.
const CARS = [
  { id: 'hatch', name: 'Hatch', drive: 'FWD', color: '#2fae5a', spec: CAR },
  { id: 'sport', name: 'Coupé', drive: 'RWD', color: '#dd3b32', spec: { ...CAR,
    driveFront: 0, engine: 9.2, engineTop: 58, brake: 12, grip: 1.4, rearGrip: 1.08, assist: 5, follow: 1.6 } },
  { id: 'jeep', name: '4×4', drive: 'AWD', color: '#f5c518', spec: { ...CAR,
    driveFront: 0.5, engine: 4.6, engineTop: 39, brake: 10, cgHeight: 0.55, yawInertia: 1.5, grip: 1.13,
    grassGrip: 1.0, grassDrag: 0.15, grassPull: 0.3 } },
];
function newCar(x, z, heading, spec = CAR) { return { x, z, heading, u: 0, v: 0, r: 0, steer: 0, ax: 0, ay: 0, slip: 0, skid: [0, 0], spec }; }
// The wheel angle at full steer: no more than the tyres can use at this speed (the angle of the
// tightest circle they can hold, plus a little for their slip), so a held key means "as hard as
// possible" and never more.
function steerLimit(u, spec = CAR) {
  return Math.min(spec.steerMax, (WHEELBASE * spec.grip * spec.gravity) / Math.max(u * u, 1) + spec.steerSlip);
}

// The four wheels, [right, back] of the car's middle: front left, front right, rear left, rear right.
const WHEELS = [[-0.8, -1.2], [0.8, -1.2], [-0.8, 1.2], [0.8, 1.2]];
const EDGE_BLEND = 0.4; // A wheel goes from asphalt to grass over this much (m) across the edge.

// What each wheel is on: points are their [x, z], grass how far each is on the grass (0 to 1),
// mean their average, and side the right pair's average minus the left pair's.
function wheelSurfaces(car, track, near) {
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  const rx = Math.cos(near.h), rz = Math.sin(near.h); // Across the road, to the right.
  const points = WHEELS.map(([right, back]) => [car.x + ch * right - sh * back, car.z + sh * right + ch * back]);
  const grass = points.map(([x, z]) => {
    const across = near.d + (x - car.x) * rx + (z - car.z) * rz;
    return Math.max(0, Math.min(1, (Math.abs(across) - track.halfWidth) / EDGE_BLEND + 0.5));
  });
  return { points, grass, mean: (grass[0] + grass[1] + grass[2] + grass[3]) / 4, side: (grass[1] + grass[3] - grass[0] - grass[2]) / 2 };
}
// u forward, v right (m/s), r yaw rate (rad/s, + = turning right). input {gas, brake, steer}; grass 0..1.
// slope: the road's rise per metre in the car's forward direction (+ uphill); 0 on a flat track.
// pull: how much more the right wheels are on the grass than the left (-1 to 1).
// Also sets car.skid, how hard the [front, rear] tyres are sliding (0 to 1).
function stepCar(car, input, grass, dt, slope = 0, pull = 0) {
  const P = car.spec;
  const target = Math.max(-1, Math.min(1, input.steer));
  const rate = target === 0 || Math.sign(target) !== Math.sign(car.steer) ? P.steerReturn : P.steerRate;
  const diff = target - car.steer;
  car.steer += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
  const { u, v, r } = car;
  const delta = car.steer * steerLimit(Math.abs(u), P);
  const g = CAR.gravity, mu = P.grip + (P.grassGrip - P.grip) * grass;
  let drive = 0, brake = 0;
  if (u > 0.5) { drive = input.gas * P.engine * Math.max(0, 1 - (u / P.engineTop) ** 2); brake = input.brake * P.brake; }
  else if (u < -0.5) { drive = -input.brake * P.reverse * Math.max(0, 1 + u / P.reverseTop); brake = -input.gas * P.brake; }
  else drive = input.gas * P.engine - input.brake * P.reverse;
  const nf = Math.max(0.15 * g, (g * P.b - car.ax * P.cgHeight) / WHEELBASE); // weight transfer
  const nr = Math.max(0.15 * g, (g * P.a + car.ax * P.cgHeight) / WHEELBASE);
  const capF = mu * nf, capR = mu * P.rearGrip * nr;
  const clamp = (x, m) => Math.max(-m, Math.min(m, x));
  const fxf = clamp(drive * P.driveFront - brake * P.brakeFront, 0.9 * capF);
  const hand = input.handbrake && Math.abs(u) > 1 ? 1 : 0;
  // The rear keeps grip to spare for the bend: less of it goes to braking, or to drive while turning.
  const rearUse = brake ? P.rearBrake : 0.9 - 0.35 * Math.abs(car.steer) * Math.min(1, Math.abs(u) / 20);
  let fxr = clamp(drive * (1 - P.driveFront) - brake * (1 - P.brakeFront), rearUse * capR);
  if (hand) fxr = -Math.sign(u) * 0.5 * capR; // Locked rear wheels drag, and let the tail step out.
  const latF = Math.sqrt(capF * capF - fxf * fxf), latR = Math.sqrt(capR * capR - fxr * fxr) * (hand ? P.handGrip : 1); // friction circle
  const cd = Math.cos(delta), sd = Math.sin(delta), vyF = v + P.a * r;
  const alphaF = Math.atan2(-u * sd + vyF * cd, Math.max(Math.abs(u * cd + vyF * sd), 0.5));
  const alphaR = Math.atan2(v - P.b * r, Math.max(Math.abs(u), 0.5));
  const fyf = -latF * Math.tanh((P.frontStiff * nf * alphaF) / latF);
  const fyr = -latR * Math.tanh((P.rearStiff * nr * alphaR) / latR);
  const resist = (P.roll + P.aero * u * u + P.grassDrag * grass * Math.abs(u)) * Math.sign(u) * Math.min(1, Math.abs(u) / 0.3);
  const fx = fxf * cd - fyf * sd + fxr - resist;
  const fy = fxf * sd + fyf * cd + fyr;
  let yawAcc = (P.a * (fxf * sd + fyf * cd) - P.b * fyr) / P.yawInertia;
  if (Math.abs(u) > 3) { // Assist: turn at the rate the wheel asks for, as far as the grip allows. Damped, so it settles.
    const most = (mu * g) / Math.abs(u);
    const want = clamp((u * Math.tan(delta)) / WHEELBASE, most);
    yawAcc += clamp(P.assist * (want - r), P.assistMax);
    const beta = Math.atan2(v, Math.abs(u));
    const soft = hand ? P.handSlip : P.slipSoft;
    yawAcc += clamp(P.catch * (beta - clamp(beta, soft)), P.catchMax) * Math.sign(u);
  }
  if (pull) yawAcc += P.grassPull * pull * Math.min(1, Math.abs(u) / 15) * Math.sign(u);
  // Sliding: past the tyres' peak slip, or asking almost all they have to drive or brake.
  // A held key in a bend is ordinary cornering: only the rear really stepping out counts sideways.
  const slide = (alpha, used) => (Math.abs(u) > 3 ? Math.max(0, Math.min(1, Math.max((Math.abs(alpha) - 0.11) / 0.05, (used - 0.84) / 0.06))) : 0);
  // Drive and brake only count when braking hard, or spinning the wheels off the line.
  const used = (fx, cap, most) => (brake || Math.abs(u) < 9 ? Math.abs(fx) / (cap * most) * 0.9 : 0);
  car.skid = [slide(0, used(fxf, capF, 0.9)), hand ? 1 : slide(alphaR, used(fxr, capR, rearUse))];
  let nu = u + (fx + v * r) * dt, nv = v + (fy - u * r) * dt, nr2 = r + yawAcc * dt;
  if (slope) nu -= CAR.gravity * CAR.slopeGain * slope * dt; // Hills: skipped entirely when flat.
  const w = Math.max(0, Math.min(1, (Math.hypot(nu, nv) - 1.5) / 3)); // low speed: blend to a kinematic car
  if (w < 1) { const rk = (nu * Math.tan(delta)) / WHEELBASE; nr2 = w * nr2 + (1 - w) * rk; nv = w * nv + (1 - w) * rk * P.b; }
  if (Math.abs(nu) < 0.05 && !input.gas && !input.brake) nu = 0;
  if (Math.abs(nu) > 3) { // Go where the car points: the slide fades, the speed stays.
    const speed = Math.hypot(nu, nv);
    // Sooner the further past the slip it should have, and gently with the handbrake on.
    const past = Math.max(0, Math.abs(Math.atan2(nv, Math.abs(nu))) - (hand ? P.handSlip : P.slipSoft));
    nv *= Math.exp(-P.follow * (hand ? 0.25 : 1 + 20 * past) * (mu / P.grip) * dt);
    nu = Math.sign(nu) * Math.sqrt(speed * speed - nv * nv);
  }
  car.ax += (fx - car.ax) * Math.min(1, dt * 6);
  car.ay = fy;
  car.u = nu; car.v = nv; car.r = nr2;
  car.heading += nr2 * dt;
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  car.x += (nu * sh + nv * ch) * dt;
  car.z += (-nu * ch + nv * sh) * dt;
  car.slip = Math.atan2(nv, Math.max(Math.abs(nu), 1));
}

// Pushes the car out of trees and rocks, bounces it, and slows it in bushes.
// Returns the size of the speed change (m/s), for the camera shake.
function collideCar(car, track, dt) {
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  const f = [sh, -ch], rt = [ch, sh];
  let hit = 0;
  car.hitKind = '';
  for (const side of [1, -1]) {
    const cx = car.x + f[0] * CAR.circleOffset * side;
    const cz = car.z + f[1] * CAR.circleOffset * side;
    const gx = Math.floor(cx / track.itemCell), gz = Math.floor(cz / track.itemCell);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = track.itemGrid.get(`${gx + a},${gz + b}`);
        if (!list) continue;
        for (const it of list) {
          const dx = cx - it.x, dz = cz - it.z;
          const dist = Math.hypot(dx, dz);
          const reach = CAR.radius + it.radius;
          if (dist >= reach) continue;
          if (!it.solid) { // bush: just drag
            const k = Math.exp(-CAR.bushDrag * dt);
            car.u *= k; car.v *= k;
            hit = Math.max(hit, 0.5);
            if (!car.hitKind) car.hitKind = 'bush';
            continue;
          }
          const n = dist > 1e-6 ? [dx / dist, dz / dist] : [-f[0] * side, -f[1] * side];
          const pen = reach - dist;
          car.x += n[0] * pen; car.z += n[1] * pen;
          let V = [car.u * f[0] + car.v * rt[0], car.u * f[1] + car.v * rt[1]];
          const vn = V[0] * n[0] + V[1] * n[1];
          if (vn < 0) {
            const speed = Math.hypot(V[0], V[1]);
            const impact = Math.max(0, Math.min(1, -vn / Math.max(speed, 1e-6)));
            const before = V;
            const tx = V[0] - vn * n[0], tz = V[1] - vn * n[1];
            const keep = 1 - 0.8 * impact;
            V = [tx * keep - CAR.bounce * vn * n[0], tz * keep - CAR.bounce * vn * n[1]];
            car.r *= 0.3;
            car.u = V[0] * f[0] + V[1] * f[1];
            car.v = V[0] * rt[0] + V[1] * rt[1];
            hit = Math.max(hit, Math.hypot(V[0] - before[0], V[1] - before[1]));
            car.hitKind = 'solid';
          }
        }
      }
    }
  }
  return hit;
}

// Keeps the car out of stone walls, parapets, wing walls and the blocks of a bridge (track.walls).
// All are solid shapes in the world with rounded corners, so the car is only ever pushed back the
// way it came in. Only stonework at the car's own height counts, so a parapet overhead never
// touches the road below. The response is the same as a rock's: a scrape keeps most of the speed.
function collideWalls(car, track, near) {
  let hit = 0;
  const level = track.ys[near.i];
  for (const w of track.walls) {
    if (w.box && level > w.y + 4) continue; // A bridge's blocks stand under its deck.
    for (const side of [1, -1]) {
      const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
      const cx = car.x + sh * CAR.circleOffset * side, cz = car.z - ch * CAR.circleOffset * side;
      const push = w.box ? boxPush(w.box, cx, cz) : linePush(w, cx, cz, level);
      if (!push) continue;
      const [nx, nz, depth] = push; // The way the car is pushed, and how far.
      car.x += nx * depth; car.z += nz * depth;
      const f = [sh, -ch], rt = [ch, sh];
      let V = [car.u * f[0] + car.v * rt[0], car.u * f[1] + car.v * rt[1]];
      const vn = V[0] * nx + V[1] * nz;
      if (vn < 0) {
        const speed = Math.hypot(V[0], V[1]);
        const impact = Math.max(0, Math.min(1, -vn / Math.max(speed, 1e-6)));
        const before = V;
        const tx = V[0] - vn * nx, tz = V[1] - vn * nz;
        const keep = 1 - 0.8 * impact;
        V = [tx * keep - CAR.bounce * vn * nx, tz * keep - CAR.bounce * vn * nz];
        car.r *= 0.3;
        car.u = V[0] * f[0] + V[1] * f[1];
        car.v = V[0] * rt[0] + V[1] * rt[1];
        hit = Math.max(hit, Math.hypot(V[0] - before[0], V[1] - before[1]));
      }
    }
  }
  return hit;
}

// How a car circle at (x, z) must move to clear a wall's middle line: [nx, nz, depth], or null.
function linePush(wall, x, z, level) {
  const reach = CAR.radius + wall.T / 2;
  const pts = wall.pts;
  let best = reach, bx = 0, bz = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az, ay] = pts[k];
    if (Math.abs(ay - level) > 4) continue;
    if (Math.abs(ax - x) > 20 || Math.abs(az - z) > 20) continue; // Segments are shorter than this.
    const dx = pts[k + 1][0] - ax, dz = pts[k + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const ex = x - ax - dx * t, ez = z - az - dz * t;
    const dist = Math.hypot(ex, ez);
    if (dist < best) { best = dist; bx = ex; bz = ez; }
  }
  return best < reach && best > 1e-6 ? [bx / best, bz / best, reach - best] : null;
}

// The same for a solid block: { x, z, h, halfLength (along heading h), halfWidth }.
function boxPush(box, x, z) {
  const fx = Math.sin(box.h), fz = -Math.cos(box.h);
  const a = (x - box.x) * fx + (z - box.z) * fz; // Along the block…
  const l = (x - box.x) * -fz + (z - box.z) * fx; // …and across it.
  const ea = a - Math.max(-box.halfLength, Math.min(box.halfLength, a));
  const el = l - Math.max(-box.halfWidth, Math.min(box.halfWidth, l));
  let dist = Math.hypot(ea, el), na, nl;
  if (dist >= CAR.radius) return null;
  if (dist > 1e-6) { na = ea / dist; nl = el / dist; } else { // Centre inside: out by the nearest face.
    const toEnd = box.halfLength - Math.abs(a), toSide = box.halfWidth - Math.abs(l);
    na = toEnd < toSide ? Math.sign(a) || 1 : 0;
    nl = toEnd < toSide ? 0 : Math.sign(l) || 1;
    dist = -Math.min(toEnd, toSide);
  }
  return [na * fx - nl * fz, na * fz + nl * fx, CAR.radius - dist];
}

// Target speeds along the road for the autopilot, cached per grip and braking.
function speedProfile(track, grip, brake) {
  const key = `${grip}/${brake}`;
  track.profiles = track.profiles || {};
  if (track.profiles[key]) return track.profiles[key];
  const v = new Float64Array(track.N);
  for (let i = 0; i < track.N; i++) v[i] = Math.min(60, Math.sqrt((grip * 9.81) / Math.max(Math.abs(track.ks[i]), 1e-4)));
  for (let i = track.N - 2; i >= 0; i--) {
    // Downhill, gravity eats into the braking (and uphill it helps).
    const decel = track.hilly ? Math.max(1, brake + CAR.gravity * CAR.slopeGain * (track.ys[i + 1] - track.ys[i])) : brake;
    v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * decel * 1));
  }
  track.profiles[key] = v;
  return v;
}

// Drives the centre line: speed from the profile, steering by pure pursuit.
function autopilotInput(car, near, track, opts = { grip: 0.7, brake: 5 }) {
  const v = speedProfile(track, opts.grip, opts.brake);
  const speed = Math.hypot(car.u, car.v);
  const i = near.i;
  const vt = v[Math.min(track.N - 1, i + 2 + Math.round(0.25 * speed))];
  const e = vt - speed;
  const gas = Math.max(0, Math.min(1, 1.5 * e));
  const brake = Math.max(0, Math.min(1, -1.5 * e));
  const j = Math.min(track.N - 1, i + Math.round(4 + 0.3 * speed));
  const dx = track.xs[j] - car.x, dz = track.zs[j] - car.z;
  const lx = dx * Math.cos(car.heading) + dz * Math.sin(car.heading);
  const ly = dx * Math.sin(car.heading) - dz * Math.cos(car.heading);
  const kappa = (2 * lx) / (lx * lx + ly * ly || 1);
  const delta = Math.atan(kappa * WHEELBASE) + 0.003 * kappa * speed * speed;
  const steer = Math.max(-1, Math.min(1, delta / steerLimit(Math.abs(car.u), car.spec)));
  return { gas, brake, steer };
}

if (typeof module !== 'undefined') module.exports = { CAR, CARS, WHEELBASE, WHEELS, newCar, steerLimit, wheelSurfaces, stepCar, collideCar, collideWalls, autopilotInput };
