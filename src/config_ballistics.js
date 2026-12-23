// Arcade tuning in world units and seconds. The calibre selects a cover budget.
// drag and pen are compatibility values for the legacy AI cover heuristic and maths API.
const round = (calibre, muzzleVel, dragRate, gravity, drag, pen) =>
  Object.freeze({ calibre, muzzleVel, dragRate, gravity, drag, pen });

const carbine = round('5.56', 880, 0.36, 9.8, 0.0009, 3);
const pellet = round('12-gauge pellet', 400, 0.9, 12, 0.006, 0.35);
export const ROUNDS = Object.freeze({
  ar: carbine, m4a1: carbine,
  ak12: round('5.45', 880, 0.36, 9.8, 0.0009, 3),
  qbz191: round('5.8', 880, 0.36, 9.8, 0.0009, 3),
  mp7: round('smg', 540, 0.45, 4, 0.001, 1),
  revolver: round('pistol', 400, 0.45, 3, 0.0016, 1.1),
  shotgun: pellet, benelli: pellet,
  sniper: round('.338', 900, 0.28, 10.4, 0.0005, 6.5),
  m82: round('.50 BMG', 720, 0.24, 16, 0.0005, 7),
  qbu203: round('7.62', 860, 0.3, 11, 0.0007, 4.5),
  minigun: round('7.62', 850, 0.38, 9.8, 0.001, 2.4),
});

export const SHOT = Object.freeze({
  waterRange: 1, waterMinSpeed: 0.05, // game metres to exhaust launch speed, cutoff as a launch-speed fraction
  maxStepTime: 1 / 30, maxPens: 2, whizDist: 1.5,
  passHear: 10, // m: a round passing the local player within this is sent to the sound (crack; whizDist still sets the flinch)
  exitSkin: 0.001, sheetWidth: 0.35, deflectionScale: 0.16, networkAimRange: 200,
  debugSegments: 256, debugMarks: 6,
});

// A far point quantizes the launch direction accurately even for point-blank hits.
const cm = v => Math.round(v * 100) / 100;
export function roundAimPoint(o, d) {
  const r = SHOT.networkAimRange;
  return [cm(o.x + d.x * r), cm(o.y + d.y * r), cm(o.z + d.z * r)];
}
