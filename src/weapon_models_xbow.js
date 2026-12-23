// NIGHTJAR CROSSBOW: modern compound hunting crossbow. Skeletonised aluminium rail with a deep flight
// groove; machined riser with limb pockets and a skeleton foot stirrup; split composite limbs with
// eccentric cams on stainless axles; string and crossed cables over a cable slide; string stops. The rear
// half (trigger housing, cocker, forend, stock, string) is in weapon_models_xbow2.js.
import * as THREE from 'three';
import { add, box, cyl, lathe, normalize, section, side, repeat } from './weapon_geo.js';
import { R, hd } from './weapon_kit.js';
import { redDot } from './weapon_parts.js';
import { buildArrow } from './weapon_models_ammo.js';
import { camOutline } from './weapon_hw_math.js';
import { filletShape, flat, hexBolt, mount, rbx, screw, shapeOf, strand, circlePts } from './weapon_hw.js';
import { bowString, xbowRear } from './weapon_models_xbow2.js';

const CAM_X = 0.17, CAM_Z = -0.335, STRING_TRAVEL = 0.28;
const ROOT = [0.044, -0.416]; // limb root (x, z) inside the pocket; the tip axle is at (CAM_X, CAM_Z)
const LIMB_Y = 0.0215; // split limbs above / below the cam plane

// Rail: skeleton body (through windows at hd) under a top cap with the flight groove.
function rail(g, M) {
  const holes = [];
  for (let i = 0; i < 4; i++) {
    const z = -0.36 + i * 0.075;
    holes.push([[z - 0.026, -0.0265, 0.003], [z + 0.026, -0.0265, 0.003], [z + 0.026, -0.0205, 0.003], [z - 0.026, -0.0205, 0.003]]);
  }
  const body = filletShape([[-0.44, -0.016], [0.01, -0.016], [0.01, -0.034, 0.003], [-0.42, -0.034, 0.008], [-0.44, -0.026, 0.004]], hd() ? holes : []);
  add(g, side(body, 0.022, 0.0012), M.anod);
  if (!hd()) for (const sx of [-1, 1]) repeat(4, (i) => add(g, box(0.001, 0.006, 0.052), M.black, sx * 0.011, -0.0235, -0.36 + i * 0.075));
  const cap = [[-0.015, -0.017], [0.015, -0.017], [0.015, -0.0042, 0.0015], [0.0028, -0.0042], [0.0024, -0.0152], [-0.0024, -0.0152], [-0.0028, -0.0042], [-0.015, -0.0042, 0.0015]];
  add(g, section(cap, -0.449, 0.006, 0.0008), M.anod);
  add(g, box(0.0046, 0.0004, 0.45), M.black, 0, -0.0149, -0.222);
  if (hd()) for (const sx of [-1, 1]) repeat(14, (i) => add(g, box(0.0009, 0.0024, 0.0014), M.black, sx * 0.0151, -0.0105, -0.42 + i * 0.03));
}

// Riser: skeleton bridge across the rail, limb pockets with pivot bolts, string stops, cable rod.
function riser(g, M) {
  const tri = (sx) => [[sx * 0.026, 0.016, 0.003], [sx * 0.046, 0.019, 0.004], [sx * 0.044, -0.014, 0.004], [sx * 0.026, -0.006, 0.003]];
  const out = [[-0.03, 0.03, 0.006], [0.03, 0.03, 0.006], [0.058, 0.026, 0.01], [0.066, 0.0, 0.01], [0.058, -0.026, 0.01], [0.02, -0.044, 0.01], [-0.02, -0.044, 0.01], [-0.058, -0.026, 0.01], [-0.066, 0.0, 0.01], [-0.058, 0.026, 0.01]];
  add(g, section(filletShape(out, [tri(1), tri(-1)]), -0.448, -0.398, 0.003, hd() ? 2 : 1), M.anod);
  for (const sx of [-1, 1]) {
    const a = Math.atan2(CAM_Z - ROOT[1], CAM_X - ROOT[0]);
    add(g, rbx(0.05, 0.062, 0.04, 0.008), M.polymer, sx * 0.062, 0, -0.405, 0, sx > 0 ? -a : Math.PI + a, 0);
    hexBolt(g, M, sx * 0.064, 0.03, -0.404, 'y', 0.0045);
    hexBolt(g, M, sx * 0.064, -0.03, -0.404, '-y', 0.0045);
    // string stop: rod forward of the released string with a rubber damper
    add(g, cyl(0.004, 0.004, 0.05, R(12), 'z'), M.stainless, sx * 0.04, 0.0, -0.372);
    add(g, lathe([[0, -0.352], [0.0075, -0.352], [0.0085, -0.348], [0.0085, -0.334], [0.0065, -0.33], [0, -0.33]], R(18)), M.rubber, sx * 0.04, 0, 0);
  }
  // cable rod and slide above the rail
  add(g, cyl(0.0032, 0.0032, 0.13, R(12), 'z'), M.stainless, 0.018, 0.036, -0.37);
  add(g, rbx(0.012, 0.016, 0.022, 0.003), M.polymer, 0.018, 0.036, -0.326);
  add(g, rbx(0.014, 0.012, 0.012, 0.003), M.anod, 0.018, 0.031, -0.432);
  if (hd()) for (const [x, y] of [[-0.05, 0.022], [0.05, 0.022], [-0.04, -0.03], [0.04, -0.03]]) screw(g, M, x, y, -0.448, '-z', 0.0026);
}

// One split limb (upper or lower) from its pocket to the cam axle; tapered, rounded tip with a fork hole.
function limb(g, M, sx, sy) {
  const dx = CAM_X - ROOT[0], dz = CAM_Z - ROOT[1], L = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const pts = [[-0.02, -0.0165, 0.004], [L * 0.55, -0.0142, 0.03], [L + 0.004, -0.0112, 0.006], [L + 0.016, 0, 0.008], [L + 0.004, 0.0112, 0.006], [L * 0.55, 0.0142, 0.03], [-0.02, 0.0165, 0.004]];
  const geo = flat(pts, -0.0034, 0.0034, 0.0012, hd() ? 2 : 1);
  add(g, geo, M.polymer, sx * ROOT[0], sy * LIMB_Y, ROOT[1], 0, sx > 0 ? -a : Math.PI + a, 0);
}

// Cam on its axle (y): string track + cable module, lightening holes, axle with E-clips.
function cam(g, M, sx) {
  const x = sx * CAM_X;
  const lob = (pts) => pts.map(([u, v]) => [u * sx, v]);
  const holes = [circlePts(0.006 * sx, -0.012, 0.0055, R(12)), circlePts(-0.009 * sx, 0.004, 0.0045, R(12)), circlePts(0.012 * sx, 0.01, 0.004, R(10))];
  const s1 = shapeOf(lob(camOutline(0.026, 0.005, 0.004, 2.2, R(48))), hd() ? holes : []);
  add(g, section(s1, -0.0042, 0.0042, 0.0008).rotateX(-Math.PI / 2), M.anod, x, 0.002, CAM_Z);
  add(g, section(shapeOf(lob(camOutline(0.019, 0.006, 0.006, -1.4, R(36)))), -0.0035, 0.0035, 0.0008).rotateX(-Math.PI / 2), M.park, x, -0.0095, CAM_Z);
  add(g, cyl(0.0042, 0.0042, 2 * LIMB_Y + 0.016, R(12), 'y'), M.stainless, x, 0, CAM_Z);
  for (const sy of [-1, 1]) add(g, cyl(0.0058, 0.0058, 0.0015, R(14), 'y'), M.park, x, sy * (LIMB_Y + 0.0045), CAM_Z);
  // string wrapped round the front of the string track, from the take-off point on the inner side
  const wrap = new THREE.TorusGeometry(0.0277, 0.0019, 6, R(24), Math.PI * 0.95);
  wrap.rotateX(Math.PI / 2);
  add(g, normalize(wrap, null, 0), M.black, x, 0, CAM_Z, 0, sx > 0 ? -Math.PI * 0.833 : Math.PI * 0.778, 0);
}

// Skeleton foot stirrup bolted under the riser front, rubber tread on the front bar.
function stirrup(g, M) {
  mount(g, 0, -0.044, -0.44, -0.22, 0, 0, (s) => {
    const out = [[-0.05, 0.004, 0.006], [0.05, 0.004, 0.006], [0.062, -0.06, 0.03], [0.045, -0.108, 0.02], [-0.045, -0.108, 0.02], [-0.062, -0.06, 0.03]];
    const hole = [[-0.036, -0.012, 0.004], [0.036, -0.012, 0.004], [0.049, -0.06, 0.022], [0.035, -0.096, 0.012], [-0.035, -0.096, 0.012], [-0.049, -0.06, 0.022]];
    add(s, flat(out, -0.004, 0.004, 0.0015, hd() ? 2 : 1, [hole]), M.anod);
    add(s, rbx(0.08, 0.012, 0.014, 0.004), M.rubber, 0, -0.002, -0.102);
    if (hd()) repeat(6, (i) => add(s, box(0.0016, 0.0125, 0.0145), M.black, -0.03 + i * 0.012, -0.002, -0.102));
  });
  add(g, side([[-0.452, -0.03], [-0.436, -0.03], [-0.436, -0.05, 0.004], [-0.452, -0.05, 0.004]], 0.05, 0.002), M.anod);
  for (const sx of [-1, 1]) hexBolt(g, M, sx * 0.016, -0.0505, -0.444, '-y', 0.003);
}

// Cables: each runs from its cam's cable module over the slide to the opposite limb tip.
function cables(g, M) {
  for (const sx of [-1, 1]) {
    const slide = [0.018 + sx * 0.0035, 0.036, -0.326];
    strand(g, M.black, [sx * (CAM_X - 0.01), -0.0095, CAM_Z - 0.016], slide, 0.0016);
    strand(g, M.black, slide, [-sx * (CAM_X - 0.006), sx > 0 ? LIMB_Y - 0.006 : -LIMB_Y + 0.006, CAM_Z + 0.004], 0.0016);
  }
}

export function buildCrossbow(M) {
  const g = new THREE.Group();
  rail(g, M);
  riser(g, M);
  for (const sx of [-1, 1]) { limb(g, M, sx, 1); limb(g, M, sx, -1); cam(g, M, sx); }
  stirrup(g, M);
  cables(g, M);
  const railTop = xbowRear(g, M);
  const sightY = redDot(g, M, railTop, 0.064, 0.062);
  const arrow = buildArrow(M);
  arrow.position.set(0, 0, -0.5);
  g.add(arrow);
  const string = bowString(g, M, CAM_X, CAM_Z);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.45), sightY, parts: { arrow, string }, stringTravel: STRING_TRAVEL,
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.056, 0.098, 0.17, -0.34, 0.42, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.052, -0.21, -0.32, -0.38, 0.04, 0, 0, 1, -0.25, -1, 0] },
    hip: [0.12, -0.11, -0.27], hipRot: [0, 0.03, 0], adsZ: -0.29, kick: 0.03,
    reloadPose: [-0.04, 0.04, -0.04, 0.25, 0.3], flashCol: [0, 0, 0],
  };
}
