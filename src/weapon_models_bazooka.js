// GOLIATH LAUNCHER: RPG-7 pattern shoulder launcher at real size (950 mm, 40 mm tube, 85 mm warhead).
// Phosphated steel tube with a muzzle ring and a flared venturi / blast cone (open, so the inside of the
// cone reads from behind), split walnut heat guard held by clamp bands, trigger-mechanism housing with
// hammer cover, safety and pins, walnut pistol grip and forward grip, folding iron sights (front post with
// ears, rear leaf with range ladder), optical-sight bracket with a 2.7x sight on the left, sling swivels,
// and the PG-7 style warhead that shows only while loaded (parts.rocket). Muzzle at z = -0.495.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, normalize, rbox, side } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { pistolGrip, swivel, triggerGroup } from './weapon_parts.js';
import { capScrew, spaced } from './weapon_hardware.js';

const SIGHT_Y = 0.0575; // front post tip / rear notch bottom (the sight line)

// Lathe around z over part of the circle (phi0..phi0+len radians).
function latheArc(pts, seg, phi0, len) {
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg, phi0, len);
  g.rotateX(Math.PI / 2);
  return normalize(g, 'z');
}

function tube(g, M) {
  // outer skin muzzle -> venturi rim, then back down the inside of the blast cone to the throat
  add(g, lathe([[0.0206, -0.495], [0.0262, -0.495], [0.0274, -0.4915], [0.0274, -0.468], [0.0262, -0.4645], [0.0249, -0.462],
    [0.0249, 0.255], [0.0262, 0.259], [0.0296, 0.262], [0.0296, 0.292], [0.031, 0.3], [0.0365, 0.33], [0.043, 0.368],
    [0.0488, 0.408], [0.0522, 0.436], [0.0536, 0.44], [0.0536, 0.452], [0.0522, 0.4555], [0.0498, 0.4555], [0.0485, 0.448],
    [0.042, 0.402], [0.034, 0.36], [0.0262, 0.33], [0.0215, 0.312]], R(56)), M.park);
  add(g, lathe([[0.0215, 0.314], [0.0204, 0.3], [0.0204, -0.493]], R(28)), M.black);
  // venturi reinforcing rings and the joint collar
  for (const z of [0.276, 0.4]) {
    const r = z < 0.3 ? 0.0296 : 0.0478 + (z - 0.4) * 0.15;
    add(g, lathe([[r, z - 0.006], [r + 0.0018, z - 0.004], [r + 0.0018, z + 0.004], [r, z + 0.006]], R(48)), M.blued);
  }
  // front sight band and rear band (iron sight bases), muzzle ring knurled
  add(g, finish(lathe([[0.0249, -0.488], [0.0281, -0.486], [0.0281, -0.472], [0.0249, -0.47]], R(48)), FIN.knurl, 'z'), M.blued);
  for (const [z0, z1] of [[-0.245, -0.2], [0.03, 0.08]]) add(g, lathe([[0.0249, z0], [0.0272, z0 + 0.003], [0.0272, z1 - 0.003], [0.0249, z1]], R(48)), M.blued);
}

// Split walnut heat guard (upper / lower halves with seams) and its clamp bands with screw lugs.
function heatGuard(g, M) {
  const prof = [[0.0249, -0.14], [0.0318, -0.137], [0.0352, -0.128], [0.0366, -0.09], [0.0368, 0.0], [0.0366, 0.1], [0.0352, 0.138], [0.0318, 0.147], [0.0249, 0.15]];
  const gap = 0.05;
  add(g, latheArc(prof, R(30), Math.PI / 2 + gap, Math.PI - 2 * gap), M.wood);
  add(g, latheArc(prof, R(30), -Math.PI / 2 + gap, Math.PI - 2 * gap), M.wood);
  for (const z of [-0.128, 0.138]) {
    add(g, lathe([[0.0362, z - 0.0075], [0.0378, z - 0.0065], [0.0378, z + 0.0065], [0.0362, z + 0.0075]], R(48)), M.blued);
    if (hd()) add(g, rbox(0.012, 0.007, 0.012, 0.0015), M.blued, 0.0335, -0.012, z, 0, 0, 0.6);
    capScrew(g, M, 0.0378, -0.016, z, 'x', 1, 0.0018);
  }
}

// Trigger-mechanism housing under the tube: clamp saddles, steel box with hammer cover, pins, safety.
function triggerHousing(g, M) {
  add(g, side([[-0.075, -0.026], [0.07, -0.026], [0.078, -0.034, 0.003], [0.074, -0.055, 0.004], [-0.06, -0.055, 0.004], [-0.072, -0.044, 0.006]], 0.026, 0.0018), M.blued);
  for (const z of [-0.062, 0.064]) add(g, lathe([[0.0362, z - 0.006], [0.0384, z - 0.005], [0.0384, z + 0.005], [0.0362, z + 0.006]], R(40)), M.park);
  if (hd()) {
    add(g, side([[0.034, -0.03], [0.078, -0.03], [0.086, -0.04, 0.004], [0.08, -0.052, 0.003], [0.034, -0.052]], 0.022, 0.0016), M.park);
    for (const [z, y] of [[-0.045, -0.04], [0.0, -0.046], [0.05, -0.038], [0.07, -0.046]]) {
      for (const sx of [-1, 1]) add(g, cyl(0.0021, 0.0021, 0.0012, R(10), 'x'), M.park, sx * 0.0133, y, z);
    }
    // safety lever (right side) and the hammer-cocking stud
    add(g, side([[0.012, -0.03], [0.034, -0.032, 0.002], [0.036, -0.038, 0.002], [0.014, -0.036]], 0.0022, 0.0006), M.park, 0.0142, 0, 0);
    add(g, cyl(0.0034, 0.0034, 0.004, R(12), 'x'), M.park, 0.0145, -0.033, 0.013);
  }
  triggerGroup(g, M, M.blued, -0.006, -0.054, 0.072);
}

// Forward grip on a tube band: lug, walnut grip with finger grooves and checkering.
function forwardGrip(g, M) {
  add(g, lathe([[0.0249, -0.192], [0.0272, -0.19], [0.0272, -0.15], [0.0249, -0.148]], R(40)), M.blued);
  add(g, side([[-0.188, -0.022], [-0.152, -0.022], [-0.154, -0.036, 0.003], [-0.186, -0.036, 0.003]], 0.02, 0.0015), M.blued);
  const p = [[-0.19, -0.036], [-0.15, -0.036], [-0.146, -0.06, 0.012], [-0.15, -0.075, 0.008], [-0.146, -0.09, 0.008], [-0.15, -0.105, 0.008], [-0.148, -0.118, 0.008], [-0.188, -0.122, 0.01], [-0.192, -0.06, 0.012]];
  add(g, finish(side(p, 0.032, 0.007, hd() ? 3 : 1), FIN.checker, 'p'), M.wood);
  add(g, rbox(0.03, 0.006, 0.04, 0.002), M.blued, 0, -0.123, -0.169);
}

// Folding front post with protective ears; rear leaf with a U notch and range ladder.
function ironSights(g, M) {
  add(g, side([[-0.236, 0.024], [-0.208, 0.024], [-0.214, 0.036, 0.003], [-0.23, 0.036, 0.003]], 0.016, 0.0012), M.blued);
  add(g, side([[-0.226, 0.034], [-0.218, 0.034], [-0.2195, SIGHT_Y - 0.0035], [-0.2245, SIGHT_Y - 0.0035]], 0.0034, 0.0005), M.blued);
  add(g, box(0.0028, 0.004, 0.0032), M.post, 0, SIGHT_Y - 0.002, -0.222);
  if (hd()) for (const sx of [-1, 1]) add(g, side([[-0.232, 0.034], [-0.212, 0.034], [-0.216, SIGHT_Y + 0.002, 0.003], [-0.228, SIGHT_Y + 0.002, 0.003]], 0.0024, 0.0006), M.blued, sx * 0.0085, 0, 0);
  add(g, cyl(0.002, 0.002, 0.02, R(10), 'x'), M.park, 0, 0.034, -0.231);
  // rear leaf: base with hinge, leaf with notch halves and a slider
  add(g, side([[0.036, 0.0255], [0.074, 0.0255], [0.07, 0.034, 0.002], [0.04, 0.034, 0.002]], 0.022, 0.0012), M.blued);
  add(g, side([[0.052, 0.033], [0.058, 0.033], [0.058, SIGHT_Y + 0.004], [0.052, SIGHT_Y + 0.004]], 0.018, 0.0008), M.blued);
  add(g, box(0.008, 0.0012, 0.0062), M.black, 0, SIGHT_Y + 0.0035, 0.055);
  for (const sx of [-1, 1]) add(g, box(0.0048, 0.0045, 0.0064), M.blued, sx * 0.0047, SIGHT_Y + 0.0022, 0.055);
  if (!hd()) return;
  add(g, rbox(0.021, 0.006, 0.009, 0.0015), M.park, 0, 0.044, 0.055);
  for (const y of spaced(5, 0.037, 0.053)) add(g, box(0.0012, 0.0006, 0.0004), M.stainless, 0.0076, y, 0.0518);
}

// Optical-sight bracket (dovetail on the tube's left, clamp arm and lever) and the 2.7x sight: flat-sided
// body, objective with sunshade, rubber eyecup, elevation / windage drums and the reticle-lamp cap.
function opticSight(g, M) {
  add(g, side([[-0.03, 0.006], [0.06, 0.006], [0.06, -0.018, 0.003], [-0.03, -0.018, 0.003]], 0.008, 0.0012), M.blued, -0.0268, 0, 0);
  add(g, side([[-0.018, -0.012], [0.05, -0.012], [0.05, 0.016, 0.004], [0.034, 0.03, 0.004], [-0.004, 0.03, 0.004], [-0.018, 0.016, 0.004]], 0.016, 0.0015), M.park, -0.039, 0, 0);
  const x = -0.062, y = 0.043;
  add(g, side([[-0.035, 0.024], [0.058, 0.024, 0.004], [0.064, 0.031, 0.004], [0.064, 0.055, 0.005], [0.052, 0.063, 0.006], [-0.018, 0.063, 0.006], [-0.035, 0.052, 0.005]], 0.03, 0.003, 2), M.anod, x, 0, 0);
  add(g, lathe([[0.0116, -0.088], [0.0158, -0.087], [0.0158, -0.064], [0.0146, -0.06], [0.0136, -0.05], [0.0136, -0.03]], R(36)), M.anod, x, y, 0);
  add(g, lathe([[0.0116, -0.0882], [0.0116, -0.08]], R(28)), M.black, x, y, 0);
  add(g, lathe([[0.011, 0.062], [0.0122, 0.064], [0.0122, 0.078], [0.0108, 0.08]], R(32)), M.anod, x, y, 0);
  add(g, lathe([[0.0105, 0.078], [0.0132, 0.08], [0.0138, 0.096], [0.0172, 0.108], [0.0172, 0.116], [0.0128, 0.117]], R(32)), M.rubber, x, y, 0);
  const lens = add(g, new THREE.CircleGeometry(0.0116, R(28)), M.scopeLens, x, y, -0.081, 0, Math.PI, 0);
  lens.userData.keep = true;
  add(g, finish(cyl(0.0085, 0.0085, 0.011, R(28), 'y'), FIN.knurl, 'y'), M.anod, x, 0.0685, 0.022);
  add(g, finish(cyl(0.0075, 0.0075, 0.01, R(28), 'x'), FIN.knurl, 'x'), M.anod, x - 0.02, y, 0.022);
  if (!hd()) return;
  add(g, cyl(0.0052, 0.0052, 0.008, R(16), 'y'), M.park, x, 0.067, -0.016);
  add(g, side([[0.04, 0.0], [0.07, -0.002, 0.002], [0.071, -0.007, 0.002], [0.04, -0.006]], 0.004, 0.001), M.park, -0.049, 0, 0);
  for (const z of [-0.025, 0.05]) capScrew(g, M, x - 0.015, 0.03, z, 'x', -1, 0.0017);
  for (const z of [0.0, 0.04]) capScrew(g, M, -0.047, -0.004, z, 'x', -1, 0.0017);
}

// PG-7 style warhead: piezo nose fuze, ogive, 85 mm body, booster cone; tail enters the tube.
function warhead(M) {
  const r = new THREE.Group();
  add(r, lathe([[0, -0.862], [0.0032, -0.861], [0.0052, -0.855], [0.0062, -0.84], [0.0078, -0.836], [0.0078, -0.83]], R(24)), M.park);
  add(r, lathe([[0.0078, -0.83], [0.0125, -0.81], [0.0205, -0.78], [0.0305, -0.74], [0.038, -0.705], [0.0425, -0.678], [0.0425, -0.612],
    [0.0405, -0.602], [0.033, -0.578], [0.0245, -0.553], [0.0215, -0.545], [0.0215, -0.494]], R(48)), M.odGreen);
  add(r, lathe([[0.0428, -0.668], [0.043, -0.664], [0.043, -0.656], [0.0428, -0.652]], R(48)), M.park);
  for (const z of [-0.705, -0.62, -0.55]) {
    const rr = z < -0.7 ? 0.0381 : z < -0.6 ? 0.0428 : 0.0218;
    add(r, lathe([[rr, z - 0.0007], [rr + 0.0002, z], [rr, z + 0.0007]], R(48)), M.black);
  }
  return compact(r);
}

export function buildBazooka(M) {
  const g = new THREE.Group();
  tube(g, M);
  heatGuard(g, M);
  triggerHousing(g, M);
  pistolGrip(g, M, M.wood, 0.02, -0.053);
  forwardGrip(g, M);
  ironSights(g, M);
  opticSight(g, M);
  if (hd()) { swivel(g, M, -0.03, -0.004, -0.3); swivel(g, M, -0.032, -0.008, 0.22); }
  const rocket = warhead(M);
  g.add(rocket);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.495), sightY: SIGHT_Y, parts: { rocket },
    grip: { r: 'pistol', l: 'vgrip' },
    hands: { r: [0, -0.077, 0.048, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3], l: [0, -0.078, -0.169, -0.3, -0.32, 0.0, 0, -1, 0.1, -1, 0, 0.2] },
    hip: [0.12, -0.075, -0.2], adsZ: -0.32, kick: 0.09, flashCol: [3.0, 2.0, 1.0],
  };
}
