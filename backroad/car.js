// Backroad car: grip-based physics, collisions and a scripted autopilot.
// Pure functions with no DOM or GL, so node can load this file for tests.
// Axes: x right, z towards the player at heading 0 (the car drives towards -z). u is the speed
// forward, v sideways (right is +), r the yaw rate (+ turns right). Heading grows turning right.

const CAR = {
  a: 1.15, b: 1.35, cgHeight: 0.4, yawInertia: 1.5, gravity: 9.81,
  engine: 7.6, engineTop: 50, roll: 0.25, aero: 0.0006,
  brake: 11, brakeFront: 0.65, driveFront: 0.5, reverse: 3, reverseTop: 4.2,
  grip: 1.0, rearGrip: 1.1, grassGrip: 0.6, grassDrag: 0.29,
  frontStiff: 14, rearStiff: 18, slipSoft: 0.12, assist: 25, assistMax: 8,
  steerMax: 0.55, steerFade: 31, steerRate: 3.5, steerReturn: 6,
  radius: 0.9, circleOffset: 1.1, // two collision circles at ±1.1 m along the car
  bounce: 0.2, bushDrag: 2.5,
};
const WHEELBASE = CAR.a + CAR.b;
function newCar(x, z, heading) { return { x, z, heading, u: 0, v: 0, r: 0, steer: 0, ax: 0, ay: 0, slip: 0 }; }
function steerLimit(u) { return CAR.steerMax / (1 + (u / CAR.steerFade) ** 2); }
// u forward, v right (m/s), r yaw rate (rad/s, + = turning right). input {gas, brake, steer}; grass 0..1.
function stepCar(car, input, grass, dt) {
  const target = Math.max(-1, Math.min(1, input.steer));
  const rate = target === 0 || Math.sign(target) !== Math.sign(car.steer) ? CAR.steerReturn : CAR.steerRate;
  const diff = target - car.steer;
  car.steer += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
  const { u, v, r } = car;
  const delta = car.steer * steerLimit(Math.abs(u));
  const g = CAR.gravity, mu = CAR.grip + (CAR.grassGrip - CAR.grip) * grass;
  let drive = 0, brake = 0;
  if (u > 0.5) { drive = input.gas * CAR.engine * Math.max(0, 1 - (u / CAR.engineTop) ** 2); brake = input.brake * CAR.brake; }
  else if (u < -0.5) { drive = -input.brake * CAR.reverse * Math.max(0, 1 + u / CAR.reverseTop); brake = -input.gas * CAR.brake; }
  else drive = input.gas * CAR.engine - input.brake * CAR.reverse;
  const nf = Math.max(0.15 * g, (g * CAR.b - car.ax * CAR.cgHeight) / WHEELBASE); // weight transfer
  const nr = Math.max(0.15 * g, (g * CAR.a + car.ax * CAR.cgHeight) / WHEELBASE);
  const capF = mu * nf, capR = mu * CAR.rearGrip * nr;
  const clamp = (x, m) => Math.max(-m, Math.min(m, x));
  const fxf = clamp(drive * CAR.driveFront - brake * CAR.brakeFront, 0.9 * capF);
  const fxr = clamp(drive * (1 - CAR.driveFront) - brake * (1 - CAR.brakeFront), 0.9 * capR);
  const latF = Math.sqrt(capF * capF - fxf * fxf), latR = Math.sqrt(capR * capR - fxr * fxr); // friction circle
  const cd = Math.cos(delta), sd = Math.sin(delta), vyF = v + CAR.a * r;
  const alphaF = Math.atan2(-u * sd + vyF * cd, Math.max(Math.abs(u * cd + vyF * sd), 0.5));
  const alphaR = Math.atan2(v - CAR.b * r, Math.max(Math.abs(u), 0.5));
  const fyf = -latF * Math.tanh((CAR.frontStiff * nf * alphaF) / latF);
  const fyr = -latR * Math.tanh((CAR.rearStiff * nr * alphaR) / latR);
  const resist = (CAR.roll + CAR.aero * u * u + CAR.grassDrag * grass * Math.abs(u)) * Math.sign(u) * Math.min(1, Math.abs(u) / 0.3);
  const fx = fxf * cd - fyf * sd + fxr - resist;
  const fy = fxf * sd + fyf * cd + fyr;
  let yawAcc = (CAR.a * (fxf * sd + fyf * cd) - CAR.b * fyr) / CAR.yawInertia;
  if (Math.abs(u) > 3) { // stability assist: past ~7° of body slip, swing the nose back
    const beta = Math.atan2(v, Math.abs(u));
    const extra = beta - Math.max(-CAR.slipSoft, Math.min(CAR.slipSoft, beta));
    yawAcc += Math.max(-CAR.assistMax, Math.min(CAR.assistMax, CAR.assist * extra)) * Math.sign(u);
  }
  let nu = u + (fx + v * r) * dt, nv = v + (fy - u * r) * dt, nr2 = r + yawAcc * dt;
  const w = Math.max(0, Math.min(1, (Math.hypot(nu, nv) - 1.5) / 3)); // low speed: blend to a kinematic car
  if (w < 1) { const rk = (nu * Math.tan(delta)) / WHEELBASE; nr2 = w * nr2 + (1 - w) * rk; nv = w * nv + (1 - w) * rk * CAR.b; }
  if (Math.abs(nu) < 0.05 && !input.gas && !input.brake) nu = 0;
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
          }
        }
      }
    }
  }
  return hit;
}

// Target speeds along the road for the autopilot, cached per grip and braking.
function speedProfile(track, grip, brake) {
  const key = `${grip}/${brake}`;
  track.profiles = track.profiles || {};
  if (track.profiles[key]) return track.profiles[key];
  const v = new Float64Array(track.N);
  for (let i = 0; i < track.N; i++) v[i] = Math.min(60, Math.sqrt((grip * 9.81) / Math.max(Math.abs(track.ks[i]), 1e-4)));
  for (let i = track.N - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * brake * 1));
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
  const steer = Math.max(-1, Math.min(1, delta / steerLimit(Math.abs(car.u))));
  return { gas, brake, steer };
}

if (typeof module !== 'undefined') module.exports = { CAR, WHEELBASE, newCar, steerLimit, stepCar, collideCar, autopilotInput };
