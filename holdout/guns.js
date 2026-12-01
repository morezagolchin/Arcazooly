// Holdout: the three guns, their numbers and their low-poly models.

// interval: seconds between shots. spread: how far a shot can stray, in radians.
// kick: how far a shot pushes the view up, in radians. muzzle: where the barrel ends in the model.
const GUNS = [
  { id: 'pistol', name: 'Pistol', mag: 12, damage: 34, interval: 0.22, reload: 1.1, auto: false, spread: 0.012, kick: 0.014, muzzle: [0, 0.03, -0.28] },
  { id: 'rifle', name: 'Rifle', mag: 30, damage: 22, interval: 0.1, reload: 1.8, auto: true, spread: 0.028, kick: 0.008, muzzle: [0, 0.02, -0.68] },
  // The sniper strays widely from the hip; through the scope it shoots dead straight.
  { id: 'sniper', name: 'Sniper', mag: 5, damage: 130, interval: 1.2, reload: 2.4, auto: false, spread: 0.07, scopedSpread: 0, kick: 0.05, muzzle: [0, 0.02, -0.9], scope: true },
];

const GUN_COLORS = {
  steel: hex('#55535c'),
  dark: hex('#3a3841'),
  grip: hex('#7a5a3e'),
  green: hex('#55704a'),
  glass: hex('#8fc4d6'),
  hand: hex('#d9a47e'),
  sleeve: hex('#4a6178'),
};

// A gun seen from behind, pointing towards -z, with the hands holding it.
function gunMesh(id) {
  const data = [];
  const c = GUN_COLORS;
  const box = (x0, y0, z0, x1, y1, z1, color) => addBox(data, x0, y0, z0, x1, y1, z1, color);
  const hand = (x, y, z) => {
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
