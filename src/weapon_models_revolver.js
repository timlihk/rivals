// MARSHAL .44 (markings RVL 357 MAG): a 4" stainless N-frame-style double-action revolver. Frame with
// topstrap, recoil shield, cylinder window, raised sideplate with screws (right), cylinder latch and crane
// seam (left); flat-sided full-underlug barrel with crowned muzzle and matted rib, pinned ramp front sight
// with a red insert, adjustable rear sight; fluted cylinder (weapon_revolver_parts.js), serrated hammer
// spur on its pivot, smooth combat trigger in a rounded guard, checkered wood target grip.
import * as THREE from 'three';
import { add, box, compact, finish, lathe, profile, rbox, section, side } from './weapon_geo.js';
import { FIN, hd, R } from './weapon_kit.js';
import { buildCylinder, buildGrip, gripPose } from './weapon_revolver_parts.js';
import { circlePath, faceGeo, gridGeo, normalizeTube, pin, screw } from './weapon_side_parts.js';

const CYL_Y = -0.0135; // cylinder axis below the bore (the top chamber lines up with the barrel)
const CYL_Z = -0.0055; // cylinder centre (front face -0.0265, rear face 0.0155)
const HALF = 0.00975; // half frame width
const SIGHT_Y = 0.0255;
const HAMMER_PIVOT = [-0.008, 0.0395]; // [y, z]

function frameShape() {
  const s = profile([[-0.0315, 0.015, 0.0015], [0.0295, 0.0155, 0.0015], [0.0335, 0.013, 0.004], [0.0405, 0.001, 0.004],
    [0.05, 0.001, 0.005], [0.0585, -0.016, 0.008], [0.0602, -0.036, 0], [0.036, -0.0425, 0.004], [-0.025, -0.0425, 0.003],
    [-0.0315, -0.0385, 0.002]]);
  s.holes.push(profile([[-0.0272, -0.0368, 0.0012], [0.0175, -0.0368, 0.0028], [0.0175, 0.0088, 0.0028], [-0.0272, 0.0088, 0.0012]]));
  return s;
}

// thin raised plate on one side face (sideplate, crane): its bevel reads as the fitted seam, a dark
// underlay just larger than the plate fills the joint line
function sidePlate(g, M, pts, sx) {
  const plate = side(pts, 0.0005, 0.00018, 1);
  add(g, plate, M.stainless, sx * (HALF + 0.00012), 0, 0);
  const grow = pts.map(([z, y, r]) => [z, y, r]);
  const cz = grow.reduce((a, p) => a + p[0], 0) / grow.length, cy = grow.reduce((a, p) => a + p[1], 0) / grow.length;
  const under = side(grow.map(([z, y, r]) => [cz + (z - cz) * 1.012 + Math.sign(z - cz) * 0.0002, cy + (y - cy) * 1.012 + Math.sign(y - cy) * 0.0002, r]), 0.0003, 0, 1);
  add(g, under, M.black, sx * (HALF + 0.00002), 0, 0);
}

function frame(g, M) {
  add(g, side(frameShape(), HALF * 2, 0.0013, hd() ? 2 : 1), M.stainless);
  // right: sideplate behind the cylinder, three screws; left: crane (yoke) seam and the cylinder latch
  const plate = [[0.0192, -0.0405, 0.002], [0.0192, -0.0045, 0.003], [0.033, -0.0012, 0.004], [0.0478, -0.0035, 0.006], [0.0585, -0.0185, 0.006], [0.0625, -0.038, 0.002]];
  if (hd()) {
    sidePlate(g, M, plate, 1);
    sidePlate(g, M, [[-0.0318, -0.0405, 0.0015], [-0.0318, -0.0072, 0.001], [-0.0274, -0.0072, 0.001], [-0.0274, -0.0405, 0.0015]], -1);
    for (const [z, y] of [[0.0232, -0.0335], [0.0248, -0.0085], [0.0505, -0.0095]]) screw(g, M, M.stainless, 1, HALF + 0.0006, y, z, 0.0021, z * 40);
    pin(g, M.stainless, -1, -HALF, -0.0355, -0.0292, 0.0011);
    pin(g, M.stainless, -1, -HALF, HAMMER_PIVOT[0], HAMMER_PIVOT[1], 0.0024);
    pin(g, M.stainless, -1, -HALF, -0.0392, 0.0085, 0.0017);
  }
  // flared contoured recoil shield right behind the cylinder (clears the latch & sideplate screws)
  add(g, lathe([[0.0095, 0.0160], [0.0172, 0.0166], [0.0172, 0.0188], [0.0128, 0.0212], [0.0095, 0.0222]], R(32)), M.stainless, 0, CYL_Y, 0);
  const latch = side([[0.0198, -0.0128, 0.0015], [0.0198, -0.0066, 0.0015], [0.0332, -0.0076, 0.0022], [0.0342, -0.0118, 0.002]], 0.0036, 0.0009, 2);
  latch.rotateX(Math.PI / 2); finish(latch, FIN.serrate, 'p'); latch.rotateX(-Math.PI / 2);
  add(g, latch, M.stainless, -HALF - 0.0016, 0, 0);
  // matted top strap (glare-free) running into the rear sight
  add(g, finish(box(0.0072, 0.0004, 0.028), FIN.serrate, 'p'), M.stainless, 0, 0.0155, -0.0155);
}

// flat-sided barrel with a full underlug: one lofted cross-section (matted rib, shoulders, flats running
// down the lug, rounded lug bottom) whose bottom sweeps up into the radiused lug front; chamfered, crowned
// muzzle. Own mesh, so the roll markings land on its flats.
const BRL = { z0: -0.1365, z1: -0.031, top: 0.0135, half: 0.008, yb: -0.029, nose: 0.009 };

function corners(pts, segs) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]], rad = q[2];
    const d1 = Math.hypot(p[0] - q[0], p[1] - q[1]), d2 = Math.hypot(r[0] - q[0], r[1] - q[1]);
    const a = [q[0] + ((p[0] - q[0]) * rad) / d1, q[1] + ((p[1] - q[1]) * rad) / d1], b = [q[0] + ((r[0] - q[0]) * rad) / d2, q[1] + ((r[1] - q[1]) * rad) / d2];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * q[0] + t * t * b[0], u * u * a[1] + 2 * u * t * q[1] + t * t * b[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// closed cross-section, counter-clockwise from the bottom centre; machined underlug step + upper shoulder chamfer
function barrelSection(yb, k) {
  const segs = hd() ? 6 : 2, H = BRL.half, T = BRL.top, cy = (T + yb) / 2;
  const right = corners([
    [0, yb], [H, yb, 0.0045], [H, -0.0085, 0.001], [H - 0.0011, -0.006, 0.0007], [H, -0.0035, 0.0009],
    [H, T - 0.0046, 0.0016], [H - 0.003, T, 0.0012], [0, T],
  ], segs);
  const loop = right.concat(right.slice(1, -1).reverse().map(([x, y]) => [-x, y]));
  return loop.map(([x, y]) => [x * (1 - (1 - k) * 0.008 / H), cy + (y - cy) * (1 - (1 - k) * 0.008 / (T - cy))]);
}

function lugBottom(z) {
  const dz = z - BRL.z0, r = BRL.nose;
  return dz >= r ? BRL.yb : BRL.yb + r - Math.sqrt(Math.max(0, r * r - (r - dz) * (r - dz)));
}

function barrel(M) {
  const b = new THREE.Group(), { z0, z1 } = BRL, zs = [z0, z0 + 0.0007];
  for (let i = 1; i <= (hd() ? 12 : 4); i++) zs.push(z0 + BRL.nose * (1 - Math.cos((i / (hd() ? 12 : 4)) * Math.PI / 2)) + 0.0007);
  zs.push(z1);
  const rows = zs.map((z, i) => barrelSection(lugBottom(z), i === 0 ? 0.92 : 1).map(([x, y]) => [x, y, z]));
  add(b, gridGeo(rows, true, false, null, 0), M.stainless);
  const face = new THREE.Shape(barrelSection(lugBottom(z0), 0.92).map(([x, y]) => new THREE.Vector2(x, y)));
  face.holes.push(circlePath(0, 0, 0.0062));
  add(b, faceGeo(face, z0, true, 16), M.stainless);
  add(b, lathe([[0.0045, -0.118], [0.0045, z0 + 0.0018], [0.0068, z0 + 0.0001]], R(28)), M.stainless); // target crown + bore
  // ventilated top rib (bridges + matted top strap) & underlug ejector-rod locking lug
  add(b, rbox(0.0076, 0.0022, 0.092, 0.0007), M.stainless, 0, BRL.top + 0.0032, -0.077);
  for (const zBr of [-0.116, -0.094, -0.072, -0.048]) add(b, rbox(0.0074, 0.0036, 0.0115, 0.0006), M.stainless, 0, BRL.top + 0.0014, zBr);
  add(b, finish(box(0.0066, 0.0004, 0.088), FIN.serrate, 'p'), M.stainless, 0, BRL.top + 0.0043, -0.076);
  add(b, rbox(0.0076, 0.0052, 0.014, 0.0012), M.stainless, 0, -0.0278, -0.104);
  // pinned ramp front sight seated cleanly on the rib
  add(b, rbox(0.0052, 0.0022, 0.0175, 0.0006), M.stainless, 0, BRL.top + 0.0035, -0.1275);
  add(b, side([[-0.1355, 0.0135], [-0.1205, 0.0135], [-0.1205, SIGHT_Y, 0.0004], [-0.1225, SIGHT_Y, 0.0006], [-0.1355, 0.0162, 0.003]], 0.0031, 0.0005, 1), M.stainless);
  if (hd()) for (const sx of [-1, 1]) pin(b, M.stainless, sx, sx * 0.00155, 0.0185, -0.129, 0.0008);
  return compact(b);
}

function sights(g, M) {
  for (const zSlot of [-0.105, -0.083, -0.060]) add(g, box(0.0068, 0.0028, 0.0115), M.black, 0, BRL.top + 0.0014, zSlot);
  add(g, side([[-0.1283, 0.0196], [-0.1206, 0.0196], [-0.1206, 0.0252, 0.0003], [-0.1226, 0.0252, 0.0003]], 0.0034, 0.0002, 1), M.redShell);
  // adjustable rear sight: spring base in the top strap, serrated notch blade, elevation / windage screws
  add(g, side([[0.0005, 0.015], [0.0285, 0.015], [0.0285, 0.0205, 0.001], [0.0215, 0.0212, 0.001], [0.0045, 0.0178, 0.003], [0.0005, 0.0168, 0.001]], 0.0078, 0.0005, 1), M.park);
  const blade = profile([[-0.0063, 0.0186, 0.0004], [0.0063, 0.0186, 0.0004], [0.0063, 0.0287, 0.0006], [0.0016, 0.0287, 0.0002], [0.0016, SIGHT_Y, 0.0002], [-0.0016, SIGHT_Y, 0.0002], [-0.0016, 0.0287, 0.0002], [-0.0063, 0.0287, 0.0006]]);
  add(g, finish(section(blade, 0.0222, 0.0283, 0.0004), FIN.serrate, 'p'), M.park);
  if (hd()) {
    add(g, lathe([[0.0016, -0.0004], [0.0016, 0.0003], [0.0012, 0.0005], [0, 0.0005]], R(14)).rotateX(-Math.PI / 2), M.park, 0, 0.0179 + 0.0002, 0.008);
    add(g, box(0.0026, 0.0003, 0.0004), M.black, 0, 0.0186, 0.008);
    screw(g, M, M.park, 1, 0.0063, 0.0262, 0.0252, 0.0011, 0);
  }
  add(g, lathe([[0, -0.1279], [0.0045, -0.128]], R(16)), M.black); // bore shadow
}

function triggerGuard(M) {
  const t = new THREE.Group();
  const pts = [[-0.0152, -0.04], [-0.0178, -0.0495], [-0.0128, -0.0605], [0.0, -0.0662], [0.0152, -0.0652], [0.0282, -0.0575], [0.0348, -0.047], [0.0362, -0.0405]];
  const curve = new THREE.CatmullRomCurve3(pts.map(([z, y]) => new THREE.Vector3(0, y, z)));
  const tube = new THREE.TubeGeometry(curve, hd() ? 64 : 20, 0.0025, R(14), false);
  tube.scale(1.38, 1, 1);
  add(t, normalizeTube(tube), M.stainless);
  // smooth, rounded combat trigger
  add(t, side([[0.004, -0.0365], [0.0125, -0.0365], [0.0129, -0.0445, 0.004], [0.0097, -0.0565, 0.006], [0.0074, -0.0615, 0.0025], [0.0034, -0.061, 0.002], [0.0011, -0.0522, 0.009], [0.0019, -0.0452, 0.006]], 0.0085, 0.0023, hd() ? 3 : 1), M.stainless);
  return compact(t);
}

function hammer(M) {
  const h = new THREE.Group();
  add(h, side([[-0.0058, -0.006], [0.0065, -0.0075], [0.0085, 0.006, 0.003], [0.0132, 0.0155, 0.004], [0.022, 0.0205, 0.0025], [0.0226, 0.0245, 0.0016],
    [0.0125, 0.026, 0.006], [0.002, 0.024, 0.003], [-0.0042, 0.019, 0.002], [-0.0058, 0.002]], 0.0072, 0.0011, hd() ? 2 : 1), M.stainless);
  const spur = hd() && side([[0.0095, 0.0235], [0.0222, 0.0228], [0.0227, 0.0248, 0.0012], [0.0125, 0.0262, 0.004], [0.0095, 0.0258]], 0.0084, 0.0007, 1);
  if (spur) add(h, finish(spur, FIN.serrate, 'p'), M.stainless);
  h.position.set(0, HAMMER_PIVOT[0], HAMMER_PIVOT[1]);
  return compact(h);
}

export function buildRevolver(M) {
  const g = new THREE.Group();
  frame(g, M);
  sights(g, M);
  const guard = triggerGuard(M);
  buildGrip(g, M, guard);
  compact(guard);
  g.add(barrel(M), guard);
  const cyl = buildCylinder(M, new THREE.Vector3(0, CYL_Y, CYL_Z));
  const ham = hammer(M);
  g.add(cyl, ham);
  compact(g);
  const r = gripPose(0.28);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.1365), sightY: SIGHT_Y, parts: { cyl, hammer: ham }, port: new THREE.Vector3(0, CYL_Y, 0.0),
    grip: { r: 'handgun', l: 'tube' },
    hands: { r: [...r.at, 0.2, -0.46, 0.34, ...r.axis, 1, 0, 0.25], l: [-0.012, r.at[1] - 0.016, r.at[2] - 0.008, -0.2, -0.46, 0.34, 0, -0.9, 0.42, -1, -0.15, 0.1] },
    hip: [0.1, -0.1, -0.4], adsZ: -0.54, kick: 0.06,
  };
}
