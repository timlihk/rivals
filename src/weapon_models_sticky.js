// LIMPET CHARGES: a limpet charge held in the right hand (weapon_models_ammo2.js limpetBody) and a radio
// firing device in the left: moulded grip body with rubber side panels, head with a guarded fire button
// under a raised flip cover, armed toggle between guard rails, status LED, threaded antenna base with a
// rubber whip, battery door, lanyard loop.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, normalize, side, sphere } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { gadgetMats, limpetBody, makeChargeLight } from './weapon_models_ammo2.js';
import { mount, rbx, screw } from './weapon_hw.js';

// Gun space here is the space between the hands: right hand at +x, left at -x, both near y = 0.
const CHARGE = [0.12, -0.04, 0.0]; // centre of the held charge's base
const DET = [-0.12, -0.045, -0.02]; // detonator body centre; its top face at DET y + 0.05
const BTN = [-0.12, 0.0215, -0.036]; // fire button rest position (presses down 4 mm)

// Grip body: side profile (z, y) with finger ridges on the front, extruded 36 mm across x.
function body(g, M) {
  const [x, y, z] = DET;
  const p = [[0.015, 0.05, 0.006], [-0.015, 0.05, 0.006], [-0.017, 0.03], [-0.0135, 0.016, 0.006], [-0.017, 0.002, 0.006], [-0.0135, -0.012, 0.006],
    [-0.017, -0.026, 0.006], [-0.0135, -0.04, 0.006], [-0.016, -0.05, 0.004], [0.015, -0.052, 0.006], [0.017, 0.0]];
  add(g, side(p.map(([pz, py, r]) => [z + pz, y + py, r]), 0.036, 0.004, hd() ? 3 : 2), M.odGreen, x, 0, 0);
  for (const sx of [-1, 1]) {
    const pad = side([[z - 0.011, y + 0.026, 0.004], [z + 0.012, y + 0.026, 0.004], [z + 0.012, y - 0.044, 0.004], [z - 0.011, y - 0.044, 0.004]], 0.003, 0.0012, 1);
    add(g, hd() ? finish(pad, FIN.stipple, 'p') : pad, M.rubber, x + sx * 0.018, 0, 0);
  }
  // battery door on the back with two screws, lanyard loop at the base
  add(g, rbx(0.026, 0.05, 0.002, 0.002), M.polymer, x, y - 0.012, z + 0.0165);
  if (hd()) for (const yy of [y + 0.008, y - 0.032]) screw(g, M, x, yy, z + 0.0175, 'z', 0.002);
  const loop = new THREE.TorusGeometry(0.007, 0.0018, 6, R(16));
  add(g, normalize(loop, null, 0), M.park, x, y - 0.058, z + 0.008);
}

// Head: cap, guard ring round the fire button, raised flip cover on its hinge, armed toggle between guard
// rails, status LED, antenna base and rubber whip.
function head(g, M, mm) {
  const [x, , z] = DET;
  add(g, rbx(0.042, 0.014, 0.05, 0.004), M.anod, x, 0.012, z - 0.005);
  add(g, lathe([[0.0098, 0.0185], [0.0138, 0.0185], [0.0138, 0.0245], [0.0128, 0.0255], [0.0098, 0.0255]], R(28)).rotateX(-Math.PI / 2), M.polymer, BTN[0], 0, BTN[2]);
  add(g, cyl(0.0098, 0.0098, 0.0012, R(24), 'y'), M.black, BTN[0], 0.0186, BTN[2]);
  mount(g, BTN[0], 0.0262, BTN[2] + 0.0145, 1.75, 0, 0, (s) => {
    add(s, rbx(0.03, 0.0028, 0.03, 0.0012), mm.hazard, 0, 0.0014, -0.015);
    add(s, rbx(0.012, 0.004, 0.004, 0.0012), mm.hazard, 0, 0.0028, -0.0285);
  });
  add(g, cyl(0.0022, 0.0022, 0.034, R(10), 'x'), M.stainless, BTN[0], 0.0262, BTN[2] + 0.0145);
  // armed toggle on the rear corner between two guard rails, status LED on the front face
  add(g, cyl(0.0036, 0.0036, 0.003, R(12), 'y'), M.stainless, x + 0.012, 0.0205, z + 0.011);
  add(g, cyl(0.0014, 0.0011, 0.012, R(8), 'y'), M.stainless, x + 0.012, 0.026, z + 0.014, 0.45, 0, 0);
  add(g, sphere(0.0022, R(10), R(6)), M.polymer, x + 0.012, 0.0315, z + 0.0165);
  for (const dx of [-0.0062, 0.0062]) add(g, rbx(0.0018, 0.01, 0.012, 0.0006), M.anod, x + 0.012 + dx, 0.024, z + 0.011);
  add(g, box(0.006, 0.004, 0.003), M.glowTeal, x + 0.01, 0.012, z - 0.0305);
  // antenna: knurled base nut, threaded stub, tapered rubber whip with a tip ball
  const ax = x - 0.013, az = z + 0.012;
  add(g, cyl(0.0058, 0.0058, 0.006, hd() ? 6 : R(10), 'y'), M.park, ax, 0.0222, az);
  add(g, cyl(0.0042, 0.0038, 0.012, R(12), 'y'), M.rubber, ax, 0.031, az);
  add(g, cyl(0.0034, 0.0022, 0.07, R(10), 'y'), M.rubber, ax, 0.072, az);
  add(g, sphere(0.0038, R(10), R(8)), M.rubber, ax, 0.108, az);
}

export function buildSticky(M) {
  const mm = gadgetMats(M);
  const g = new THREE.Group();
  body(g, M);
  head(g, M, mm);
  compact(g);
  const button = add(g, lathe([[0, -0.003], [0.0088, -0.003], [0.0088, 0.0015], [0.0078, 0.0028], [0, 0.003]], R(24)).rotateX(-Math.PI / 2), M.redShell, BTN[0], BTN[1], BTN[2]);
  button.userData.keep = true;
  // the held charge: lid and blinker turned towards the eye, gripped by its right-hand rim
  const charge = new THREE.Group();
  const body2 = new THREE.Group();
  const light = limpetBody(M, body2, makeChargeLight());
  compact(body2);
  charge.add(body2);
  charge.position.set(CHARGE[0], CHARGE[1], CHARGE[2]);
  charge.rotation.set(0.5, 0, 0);
  g.add(charge);
  const sightY = 0.1;
  return {
    group: g, muzzle: new THREE.Vector3(CHARGE[0], 0.0, -0.11), sightY, parts: { charge, button, light },
    grip: { r: 'palm', l: 'vgrip' },
    // right hand flat under the charge's base (palm up along the tilted base); left hand round the detonator
    hands: { r: [0.125, -0.072, 0.03, 0.2, -0.42, 0.32, -1, 0, 0, 0, 0.878, 0.479], l: [DET[0], -0.05, DET[2], -0.3, -0.38, 0.3, 0, -1, 0.1, -1, 0, 0.2] },
    hip: [0, -sightY, -0.42], adsZ: -0.42, kick: 0.01,
    reloadPose: [0.0, -0.04, 0.02, 0.0, -0.2], flashCol: [0, 0, 0],
  };
}
