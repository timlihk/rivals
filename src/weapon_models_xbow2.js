// NIGHTJAR CROSSBOW, rear half and string (weapon_models_xbow.js builds the bow and calls these):
// two-piece trigger housing with string latch, anti-dry-fire lever, safety sliders and arrow retention
// spring; integrated crank cocker; stippled forend between flared finger flanges; pistol grip, buffer tube
// with castle nut, adjustable stock with cheek riser; the string (serving on the latch, side strands that
// follow it to the cam take-off points).
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, section, side, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, pistolGrip, triggerGroup } from './weapon_parts.js';
import { mount, rbx, screw } from './weapon_hw.js';

const UP = new THREE.Vector3(0, 1, 0);

// Trigger housing halves, latch, levers, retention spring. Returns the top of its sight rail.
function housing(g, M) {
  add(g, side([[0.004, 0.024, 0.004], [0.122, 0.024, 0.006], [0.132, 0.01], [0.132, -0.04, 0.004], [0.004, -0.04, 0.004]], 0.044, 0.003), M.polymer);
  add(g, side([[0.014, 0.016], [0.112, 0.016, 0.004], [0.12, 0.004], [0.12, -0.032, 0.003], [0.014, -0.032, 0.003]], 0.0472, 0.0012), M.polymer);
  add(g, box(0.048, 0.0012, 0.108), M.black, 0, 0.0195, 0.066);
  if (hd()) for (const sx of [-1, 1]) for (const [y, z] of [[0.009, 0.024], [0.009, 0.104], [-0.025, 0.024], [-0.025, 0.104]]) screw(g, M, sx * 0.0236, y, z, sx > 0 ? 'x' : '-x', 0.0021);
  // string latch jaws either side of the groove, anti-dry-fire lever, retention spring over the bolt
  for (const sx of [-1, 1]) add(g, side([[-0.004, 0.006, 0.002], [0.012, 0.008], [0.012, -0.012], [-0.002, -0.012, 0.002]], 0.009, 0.0008), M.park, sx * 0.0085, 0, 0);
  add(g, side([[0.012, 0.012], [0.034, 0.016, 0.002], [0.036, 0.02, 0.002], [0.012, 0.02]], 0.006, 0.0008), M.park, 0, 0.004, 0);
  add(g, rbx(0.012, 0.008, 0.012, 0.002), M.polymer, 0, 0.022, 0.008);
  add(g, rbx(0.0055, 0.0008, 0.05, 0.0003), M.stainless, 0, 0.0055, -0.016, -0.06, 0, 0);
  // ambidextrous safety sliders with serrated thumb pads
  if (hd()) for (const sx of [-1, 1]) {
    add(g, rbx(0.004, 0.006, 0.026, 0.0015), M.black, sx * 0.0225, 0.012, 0.086);
    add(g, finish(rbx(0.004, 0.007, 0.012, 0.0015), FIN.serrate, 'p'), M.anod, sx * 0.0245, 0.012, 0.082);
  }
  return picatinny(g, M, M.anod, 0.024, 0.118, 0.012);
}

// Integrated crank cocker on the right of the buffer tube: drum housing, folded crank arm and knob.
function crank(g, M) {
  mount(g, 0.017, -0.012, 0.165, 0, Math.PI / 2, 0, (s) => {
    add(s, lathe([[0, 0], [0.021, 0], [0.023, 0.003], [0.023, 0.016], [0.02, 0.02], [0, 0.02]], R(32)), M.polymer);
    add(s, lathe([[0, 0.02], [0.008, 0.02], [0.008, 0.026], [0, 0.026]], R(16)), M.park);
    if (hd()) add(s, finish(lathe([[0.0231, 0.004], [0.0236, 0.0045], [0.0236, 0.0145], [0.0231, 0.015]], 40), FIN.ribs, 'z'), M.polymer);
  });
  add(g, rbx(0.006, 0.012, 0.062, 0.003), M.anod, 0.046, -0.012, 0.14);
  add(g, cyl(0.0065, 0.0065, 0.022, R(14), 'x'), M.rubber, 0.056, -0.012, 0.114);
}

// Stippled forend under the rail between two flared finger flanges.
function forend(g, M) {
  const f = side([[-0.3, -0.03], [-0.12, -0.03], [-0.12, -0.072, 0.014], [-0.3, -0.072, 0.014]], 0.044, 0.008, hd() ? 4 : 2);
  add(g, hd() ? finish(f, FIN.stipple, 'p') : f, M.fde);
  const wing = [[-0.044, -0.026, 0.004], [0.044, -0.026, 0.004], [0.036, -0.06, 0.012], [0.02, -0.08, 0.008], [-0.02, -0.08, 0.008], [-0.036, -0.06, 0.012]];
  for (const z of [-0.307, -0.113]) add(g, section(wing, z - 0.0045, z + 0.0045, 0.002, hd() ? 2 : 1), M.fde);
  if (hd()) for (const sx of [-1, 1]) for (const z of [-0.28, -0.14]) screw(g, M, sx * 0.0225, -0.04, z, sx > 0 ? 'x' : '-x', 0.0024);
}

// Buffer tube with castle nut and end plate, adjustable stock with cheek riser and latch, butt pad.
function stock(g, M) {
  add(g, lathe([[0, 0.13], [0.0146, 0.13], [0.0146, 0.34], [0.012, 0.342], [0, 0.342]], R(28)), M.anod, 0, -0.004, 0);
  add(g, lathe([[0.0146, 0.128], [0.018, 0.128], [0.018, 0.14], [0.0146, 0.142]], hd() ? 8 : R(12)), M.park, 0, -0.004, 0);
  add(g, side([[0.132, 0.016], [0.142, 0.016], [0.142, -0.026], [0.132, -0.026]], 0.03, 0.001), M.park);
  add(g, side([[0.22, 0.006, 0.006], [0.25, 0.021, 0.02], [0.362, 0.024, 0.006], [0.372, 0.024, 0.004], [0.372, -0.086, 0.004], [0.356, -0.088, 0.01], [0.285, -0.04, 0.02], [0.24, -0.022, 0.01], [0.22, -0.018, 0.006]], 0.042, 0.007, hd() ? 3 : 2), M.fde);
  add(g, side([[0.26, 0.036, 0.01], [0.35, 0.038, 0.01], [0.35, 0.02], [0.26, 0.018]], 0.034, 0.006, 3), M.fde);
  for (const z of [0.272, 0.338]) add(g, cyl(0.003, 0.003, 0.018, R(10), 'y'), M.stainless, 0, 0.024, z);
  add(g, side([[0.232, -0.02], [0.272, -0.026, 0.003], [0.272, -0.031, 0.002], [0.232, -0.026]], 0.012, 0.0015), M.polymer);
  add(g, side([[0.371, 0.023, 0.004], [0.385, 0.022, 0.003], [0.385, -0.085, 0.003], [0.371, -0.086, 0.004]], 0.044, 0.004), M.rubber);
  if (hd()) repeat(7, (i) => add(g, box(0.0445, 0.0018, 0.003), M.black, 0, 0.012 - i * 0.0145, 0.3845));
}

export function xbowRear(g, M) {
  const railTop = housing(g, M);
  pistolGrip(g, M, M.fde, 0.06, -0.04);
  triggerGroup(g, M, M.anod, 0.05, -0.042, 0.074);
  crank(g, M);
  forend(g, M);
  stock(g, M);
  return railTop;
}

// String side strand from a cam take-off point to the moving string serving: re-aimed just before it is
// drawn, so the string stays attached to the cams wherever the string group sits.
function liveStrand(g, mat, cam, string, end) {
  const geo = cyl(0.0019, 0.0019, 1, 6, 'y');
  geo.translate(0, 0.5, 0);
  const m = new THREE.Mesh(geo, mat);
  m.userData.keep = true;
  m.frustumCulled = false;
  const v = new THREE.Vector3();
  m.onBeforeRender = () => {
    v.copy(end).add(string.position).sub(cam);
    const len = Math.max(1e-4, v.length());
    m.position.copy(cam);
    m.quaternion.setFromUnitVectors(UP, v.divideScalar(len));
    m.scale.set(1, len, 1);
    m.updateMatrixWorld();
  };
  g.add(m);
  m.onBeforeRender();
  return m;
}

// The string group (rest = drawn onto the latch at z = 0): centre serving, nocking point, end servings.
// Compacts g (every static part must be added before), then adds the two live side strands.
export function bowString(g, M, camX, camZ) {
  const string = new THREE.Group();
  add(string, cyl(0.0024, 0.0024, 0.034, R(10), 'x'), M.black);
  add(string, cyl(0.0028, 0.0028, 0.01, R(10), 'x'), M.park);
  for (const sx of [-1, 1]) add(string, cyl(0.003, 0.003, 0.003, R(10), 'x'), M.park, sx * 0.0068, 0, 0);
  g.add(compact(string));
  compact(g);
  for (const sx of [-1, 1]) {
    liveStrand(g, M.black, new THREE.Vector3(sx * (camX - 0.024), 0, camZ + 0.0139), string, new THREE.Vector3(sx * 0.017, 0, 0));
  }
  return string;
}
