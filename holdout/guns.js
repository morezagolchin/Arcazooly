// Holdout: the guns, what they cost and how they upgrade, the grenade, and their low-poly models.

// interval: seconds between shots. spread: how far a shot can stray, in radians.
// kick: how far a shot pushes the view up, in radians. muzzle: where the barrel ends in the model.
// price: to buy at the wall (the pistol is carried from the start). magPrice: one spare mag.
// upgrades: what each of the three upgrades costs. pellets, range: for guns that scatter shot.
const GUNS = [
  { id: 'pistol', name: 'Pistol', price: 0, magPrice: 15, upgrades: [100, 200, 350], mag: 12, damage: 34, interval: 0.22, reload: 1.1, auto: false, spread: 0.012, kick: 0.014, muzzle: [0, 0.03, -0.28] },
  { id: 'rifle', name: 'Rifle', price: 400, magPrice: 40, upgrades: [200, 400, 650], mag: 30, damage: 22, interval: 0.1, reload: 1.8, auto: true, spread: 0.028, kick: 0.008, muzzle: [0, 0.02, -0.68] },
  // The sniper strays widely from the hip; through the scope it shoots dead straight.
  { id: 'sniper', name: 'Sniper', price: 600, magPrice: 60, upgrades: [250, 500, 800], mag: 5, damage: 130, interval: 1.2, reload: 2.4, auto: false, spread: 0.07, scopedSpread: 0, kick: 0.05, muzzle: [0, 0.02, -0.9], scope: true },
  // Eight pellets, each as strong as `damage` close up, fading to a third at `range`, where they stop.
  { id: 'shotgun', name: 'Shotgun', price: 250, magPrice: 30, upgrades: [150, 300, 500], mag: 6, damage: 16, pellets: 8, range: 16, interval: 0.85, reload: 2.2, auto: false, spread: 0.075, kick: 0.05, muzzle: [0, 0.02, -0.7] },
];
const PELLET_FALLOFF = 0.35; // The share of a pellet's damage left at the end of its range.

// Levels run 1 to MAX_LEVEL; each one past the first adds these.
const MAX_LEVEL = 4;
const LEVEL_DAMAGE = 0.22; // More damage…
const LEVEL_MAG = 0.25; // …bigger mags…
const LEVEL_RELOAD = 0.1; // …less reloading…
const LEVEL_SPREAD = 0.12; // …and less stray (all of each, in turn).
const HOLD_TO_UPGRADE = 5; // Seconds holding the button.
const MAX_SPARE_MAGS = 4;

// A gun's numbers at a level.
function gunAt(gun, level) {
  const up = level - 1;
  const less = (per) => 1 - per * up;
  return {
    ...gun,
    damage: gun.damage * (1 + LEVEL_DAMAGE * up),
    mag: Math.round(gun.mag * (1 + LEVEL_MAG * up)),
    reload: gun.reload * less(LEVEL_RELOAD),
    spread: gun.spread * less(LEVEL_SPREAD),
    interval: gun.interval * less(0.04),
  };
}

// The grenade: bought at the wall, thrown with G.
const GRENADE = { price: 300, max: 2, fuse: 1.8, radius: 5, damage: 220, selfDamage: 40 };

// The wall shop: where each stands along the south wall (SHOP_Z, from the map), `x` across. `gun` is an index into GUNS.
const SHOP = [
  { gun: 0, x: -12 },
  { gun: 3, x: -6 },
  { gun: 1, x: 0 },
  { gun: 2, x: 6 },
  { grenade: true, x: 12 },
];
const SHOP_REACH = 2.4; // How close, along the wall and away from it, to use one.

// What the player is standing at: an entry of SHOP, or null.
function shopAt(p) {
  return SHOP.find((s) => Math.abs(p.x - s.x) < SHOP_REACH && SHOP_Z - p.z < SHOP_REACH + 0.6) || null;
}

const GUN_COLORS = {
  steel: hex('#55535c'),
  dark: hex('#3a3841'),
  grip: hex('#7a5a3e'),
  green: hex('#55704a'),
  glass: hex('#8fc4d6'),
  hand: hex('#d9a47e'),
  sleeve: hex('#4a6178'),
  outline: hex('#f1e7c9'),
};

// A gun seen from behind, pointing towards -z, with the hands holding it. `flat` makes a
// paper-thin silhouette in one colour, without hands, for the wall.
function gunMesh(id, flat = false) {
  const data = [];
  const c = GUN_COLORS;
  const box = (x0, y0, z0, x1, y1, z1, color) => (flat ? addBox(data, -0.012, y0, z0, 0.012, y1, z1, c.outline) : addBox(data, x0, y0, z0, x1, y1, z1, color));
  const hand = (x, y, z) => {
    if (flat) return;
    box(x - 0.045, y - 0.05, z - 0.05, x + 0.045, y + 0.04, z + 0.05, c.hand);
    box(x - 0.055, y - 0.12, z + 0.04, x + 0.055, y - 0.02, z + 0.4, c.sleeve);
  };
  if (id === 'pistol') {
    box(-0.03, 0, -0.28, 0.03, 0.065, 0.04, c.steel);
    box(-0.027, -0.03, -0.22, 0.027, 0, 0.04, c.dark);
    box(-0.028, -0.14, -0.04, 0.028, -0.02, 0.04, c.grip);
    box(-0.006, 0.065, -0.27, 0.006, 0.082, -0.25, c.dark);
    hand(0, -0.09, 0.02);
  } else if (id === 'rifle') {
    box(-0.038, -0.03, -0.36, 0.038, 0.055, 0.14, c.steel);
    box(-0.016, 0.004, -0.68, 0.016, 0.036, -0.36, c.dark);
    box(-0.045, -0.04, -0.52, 0.045, 0.04, -0.34, c.green);
    box(-0.025, -0.19, -0.22, 0.025, -0.03, -0.13, c.dark); // The magazine.
    box(-0.028, -0.15, 0.01, 0.028, -0.03, 0.08, c.dark);
    box(-0.032, -0.07, 0.14, 0.032, 0.04, 0.34, c.green);
    box(-0.008, 0.055, -0.1, 0.008, 0.09, -0.06, c.dark);
    hand(0, -0.09, 0.04);
    hand(-0.02, -0.06, -0.43);
  } else if (id === 'shotgun') {
    box(-0.036, -0.04, -0.2, 0.036, 0.05, 0.14, c.steel); // The receiver.
    box(-0.017, 0.012, -0.7, 0.017, 0.046, -0.2, c.dark); // The barrel…
    box(-0.014, -0.03, -0.66, 0.014, 0.01, -0.2, c.dark); // …and the tube under it.
    box(-0.04, -0.045, -0.5, 0.04, 0.02, -0.3, c.grip); // The pump.
    box(-0.007, 0.046, -0.69, 0.007, 0.062, -0.67, c.steel);
    box(-0.03, -0.1, 0.14, 0.03, 0.04, 0.38, c.grip);
    box(-0.026, -0.15, 0.02, 0.026, -0.04, 0.09, c.grip);
    hand(0, -0.09, 0.05);
    hand(-0.02, -0.06, -0.4);
  } else {
    box(-0.036, -0.04, -0.3, 0.036, 0.045, 0.16, c.green);
    box(-0.015, 0, -0.9, 0.015, 0.032, -0.3, c.steel);
    box(-0.022, -0.006, -0.9, 0.022, 0.038, -0.84, c.dark);
    box(-0.022, -0.11, -0.16, 0.022, -0.04, -0.08, c.dark);
    box(-0.032, -0.1, 0.16, 0.032, 0.035, 0.4, c.grip);
    box(-0.028, -0.15, 0.03, 0.028, -0.04, 0.1, c.grip);
    box(-0.03, 0.08, -0.24, 0.03, 0.14, 0.06, c.dark); // The scope…
    box(-0.036, 0.074, -0.28, 0.036, 0.146, -0.24, c.dark);
    box(-0.024, 0.086, 0.058, 0.024, 0.134, 0.064, c.glass);
    box(-0.008, 0.045, -0.16, 0.008, 0.08, -0.12, c.steel); // …and its mounts.
    box(-0.008, 0.045, -0.02, 0.008, 0.08, 0.02, c.steel);
    hand(0, -0.09, 0.06);
    hand(-0.02, -0.07, -0.24);
  }
  return data;
}

// The flash at the barrel's end: a small spiky star.
function flashMesh() {
  const data = [];
  const color = hex('#ffe27a');
  const tips = [[0.09, 0, 0], [0, 0.09, 0], [-0.09, 0, 0], [0, -0.09, 0], [0, 0, -0.16]];
  const core = [[0.025, 0.025, 0], [-0.025, 0.025, 0], [-0.025, -0.025, 0], [0.025, -0.025, 0]];
  tips.forEach((tip) => {
    for (let i = 0; i < 4; i++) addSolidTri(data, tip, core[i], core[(i + 1) % 4], color, [0, 0, 0]);
  });
  return data;
}

// A gun's silhouette for the wall: centred, barrel along x, `length` long.
function wallGunMesh(id, length) {
  return recentre(gunMesh(id, true), length, Math.PI / 2);
}

// A grenade: a green body, a dark cap and a lever. Flat, in one colour, it's the wall's picture.
function grenadeMesh(flat = false) {
  const data = [];
  const c = GUN_COLORS;
  const box = (x0, y0, z0, x1, y1, z1, color) => (flat ? addBox(data, -0.012, y0, z0, 0.012, y1, z1, c.outline) : addBox(data, x0, y0, z0, x1, y1, z1, color));
  box(-0.1, -0.13, -0.1, 0.1, 0.1, 0.1, c.green);
  box(-0.12, -0.07, -0.12, 0.12, 0.04, 0.12, c.green);
  box(-0.05, 0.1, -0.05, 0.05, 0.16, 0.05, c.dark);
  box(-0.02, 0.14, -0.1, 0.02, 0.17, 0.1, c.steel);
  return flat ? recentre(data, 0.5, 0) : data;
}

// Turns a mesh's z axis towards x (by `turn` radians about the vertical), centres it on the
// origin and scales its longest side to `length`. Vertices are 9 floats: position, normal, colour.
function recentre(data, length, turn) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], data[i + k]);
      hi[k] = Math.max(hi[k], data[i + k]);
    }
  }
  const scale = length / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const mid = lo.map((v, k) => (v + hi[k]) / 2);
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const out = data.slice();
  for (let i = 0; i < out.length; i += 9) {
    const x = (data[i] - mid[0]) * scale, y = (data[i + 1] - mid[1]) * scale, z = (data[i + 2] - mid[2]) * scale;
    out[i] = x * cos + z * sin;
    out[i + 1] = y;
    out[i + 2] = -x * sin + z * cos;
    const nx = data[i + 3], nz = data[i + 5];
    out[i + 3] = nx * cos + nz * sin;
    out[i + 5] = -nx * sin + nz * cos;
  }
  return out;
}

// The shop's fixtures, facing north: a dark plaque on the wall and a lighter patch of floor
// in front of each station.
function shopMesh() {
  const data = [];
  for (const { x } of SHOP) {
    addBox(data, x - 1.25, 0.9, SHOP_Z - 0.12, x + 1.25, 2.5, SHOP_Z, hex('#2f2d35'));
    addBox(data, x - 1.15, 1.0, SHOP_Z - 0.16, x + 1.15, 1.1, SHOP_Z - 0.12, hex('#4a4753'));
    addFlat(data, [x - 1.6, 0.02, SHOP_Z - 2.9], [x + 1.6, 0.02, SHOP_Z - 2.9], [x + 1.6, 0.02, SHOP_Z], [x - 1.6, 0.02, SHOP_Z], hex('#8a8068'), [0, 1, 0]);
  }
  return data;
}
